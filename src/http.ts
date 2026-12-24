import type { AuthConfig, FlashClientConfig, HttpResponse, RateLimitInfo, RequestConfig } from './types.js';
import { HttpError, NetworkError, RateLimitError, TimeoutError } from './errors.js';
import { computeDelay, getRetryConfig, isRetryable, sleep } from './retry.js';

function normalizeBaseUrl(url: string): string {
  if (!url || typeof url !== 'string') {
    throw new Error('baseUrl is required and must be a non-empty string');
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('baseUrl must use http or https protocol');
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch (e) {
    if (e instanceof Error && e.message.includes('baseUrl must use')) throw e;
    throw new Error(`Invalid baseUrl: ${url}`);
  }
}

async function applyAuth(headers: Headers, auth?: AuthConfig): Promise<Headers> {
  if (!auth) return headers;
  switch (auth.type) {
    case 'bearer': {
      const token = typeof auth.token === 'function' ? await auth.token() : auth.token;
      if (token) headers.set('Authorization', `Bearer ${token}`);
      return headers;
    }
    case 'header':
      headers.set(auth.name, auth.value);
      return headers;
    case 'custom':
      return auth.interceptor(headers);
  }
}

function parseRateLimit(headers: Headers): RateLimitInfo | null {
  const limit = headers.get('X-RateLimit-Limit');
  const remaining = headers.get('X-RateLimit-Remaining');
  const reset = headers.get('X-RateLimit-Reset');

  if (limit === null || remaining === null || reset === null) return null;

  return {
    limit: parseInt(limit, 10),
    remaining: parseInt(remaining, 10),
    reset: parseInt(reset, 10),
  };
}

function getRetryAfter(headers: Headers): number | null {
  const value = headers.get('Retry-After');
  if (!value) return null;
  const seconds = parseInt(value, 10);
  return isNaN(seconds) ? null : seconds;
}

export class HttpClient {
  private readonly baseUrl: string;
  private readonly auth?: AuthConfig;
  private readonly onUnauthorized?: () => boolean | Promise<boolean>;
  private renewing: Promise<boolean> | null = null;
  private readonly defaultTimeout: number;
  private readonly retries: number;
  private readonly debug: boolean;
  private readonly trailingSlash: boolean;
  private readonly logger: (message: string, context?: Record<string, unknown>) => void;

  constructor(config: FlashClientConfig) {
    this.baseUrl = normalizeBaseUrl(config.baseUrl);
    this.auth = config.auth;
    this.onUnauthorized = config.onUnauthorized;
    this.defaultTimeout = config.timeout ?? 30000;
    this.retries = config.retries ?? 3;
    this.debug = config.debug ?? false;
    this.trailingSlash = config.trailingSlash ?? false;
    this.logger = config.logger ?? console.debug;
  }

  private log(message: string, context?: Record<string, unknown>): void {
    if (this.debug) {
      this.logger(`[flashapi] ${message}`, context);
    }
  }

  async request<T>(config: RequestConfig): Promise<HttpResponse<T>> {
    const url = config.location ? this.resolveLocation(config.location, config.params) : this.buildUrl(config.path, config.params);
    const timeout = config.timeout ?? this.defaultTimeout;
    const retryConfig = getRetryConfig(this.retries);

    // A create the server may already have done must not be sent again, unless it can recognise it
    const canRepeat = config.method !== 'POST' || config.idempotencyKey !== undefined;

    let lastError: Error | undefined;
    let renewed = false;

    for (let attempt = 0; attempt <= retryConfig.maxRetries; attempt++) {
      const controller = new AbortController();
      const signal = config.signal;

      if (signal?.aborted) {
        throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      }

      signal?.addEventListener('abort', () => controller.abort(signal.reason), { once: true });

      const timer = setTimeout(() => controller.abort(new TimeoutError(timeout)), timeout);

      try {
        this.log(`${config.method} ${config.path}`, { attempt });

        // a form sets its own content type, with the boundary
        const isForm = typeof FormData !== 'undefined' && config.body instanceof FormData;
        const headers = new Headers(isForm ? {} : { 'Content-Type': 'application/json' });

        // Add Idempotency-Key header if provided (prevents duplicate operations)
        if (config.idempotencyKey) {
          headers.set('Idempotency-Key', config.idempotencyKey);
        }

        const authedHeaders = await applyAuth(headers, this.auth);

        const response = await fetch(url, {
          method: config.method,
          headers: authedHeaders,
          body: config.body === undefined ? undefined : isForm ? (config.body as FormData) : JSON.stringify(config.body),
          signal: controller.signal,
        });

        clearTimeout(timer);

        const rateLimit = parseRateLimit(response.headers);

        // the server did nothing: even a POST can be sent again
        if (response.status === 401 && this.onUnauthorized && !renewed) {
          renewed = true;
          if (await this.renew(this.onUnauthorized)) {
            attempt--;
            continue;
          }
        }

        if (response.status === 429) {
          const retryAfter = getRetryAfter(response.headers);
          const body = await response.json().catch(() => null);

          if (attempt < retryConfig.maxRetries) {
            const delay = computeDelay(attempt, retryConfig, retryAfter);
            this.log(`Rate limited, retrying in ${Math.round(delay)}ms`);
            await sleep(delay, signal);
            continue;
          }

          throw new RateLimitError(
            response.statusText,
            body,
            rateLimit ?? { limit: 0, remaining: 0, reset: 0 },
            retryAfter,
          );
        }

        if (response.status === 204) {
          return { data: undefined as T, status: 204, headers: response.headers, rateLimit };
        }

        if (!response.ok && !config.okStatuses?.includes(response.status)) {
          const body = await response.json().catch(() => null);

          if (isRetryable(response.status) && canRepeat && attempt < retryConfig.maxRetries) {
            const delay = computeDelay(attempt, retryConfig);
            this.log(`HTTP ${response.status}, retrying in ${Math.round(delay)}ms`);
            await sleep(delay, signal);
            lastError = new HttpError(response.status, response.statusText, body);
            continue;
          }

          throw new HttpError(response.status, response.statusText, body);
        }

        if (config.responseType === 'blob') {
          const blob = await response.blob();
          return { data: blob as T, status: response.status, headers: response.headers, rateLimit };
        }

        const data = await response.json() as T;
        return { data, status: response.status, headers: response.headers, rateLimit };

      } catch (error) {
        clearTimeout(timer);

        if (error instanceof TimeoutError || error instanceof HttpError || error instanceof RateLimitError) {
          throw error;
        }

        if (error instanceof DOMException && error.name === 'AbortError') {
          if (config.signal?.aborted) throw error;
          throw new TimeoutError(timeout);
        }

        if (canRepeat && attempt < retryConfig.maxRetries) {
          const delay = computeDelay(attempt, retryConfig);
          this.log(`Network error, retrying in ${Math.round(delay)}ms`);
          await sleep(delay, config.signal);
          lastError = new NetworkError(error);
          continue;
        }

        throw new NetworkError(error);
      }
    }

    throw lastError ?? new NetworkError(new Error('Max retries exceeded'));
  }

  private renew(onUnauthorized: () => boolean | Promise<boolean>): Promise<boolean> {
    this.renewing ??= (async () => onUnauthorized())().catch(() => false).finally(() => { this.renewing = null; });
    return this.renewing;
  }

  private resolveLocation(location: string, params?: Record<string, string>): string {
    const base = new URL(this.baseUrl);
    const url = new URL(location, base);
    if (url.origin !== base.origin) {
      throw new Error(`Refusing to follow ${url.origin}: it is not ${base.origin}`);
    }
    for (const [key, value] of Object.entries(params ?? {})) url.searchParams.set(key, value);
    return url.toString();
  }

  private buildUrl(path: string, params?: Record<string, string>): string {
    const encodedPath = path.split('/').map(segment => encodeURIComponent(segment)).join('/');
    const url = new URL(`${this.baseUrl}/${encodedPath}${this.trailingSlash ? '/' : ''}`);

    if (params) {
      for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, value);
      }
    }

    return url.toString();
  }
}
