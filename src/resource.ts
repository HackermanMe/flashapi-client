import type {
  AuditResponse,
  BulkResponse,
  EventCallback,
  ExportOptions,
  GetOptions,
  ImportOptions,
  ImportReport,
  ItemResponse,
  ListOptions,
  ListResponse,
  StatsOptions,
  StatsResponse,
  Unsubscribe,
  WriteOptions,
} from './types.js';
import type { HttpClient } from './http.js';
import { FlashError } from './errors.js';
import { serializeFilters } from './filters.js';
import { sleep } from './retry.js';

const ENTITY_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_-]*$/;

/**
 * The operations of one entity. `T` is a record; `C` and `U` are what a create and an update accept, `F` the
 * fields to filter on: `flashapi-types` writes them, by hand `T` is enough.
 */
export class EntityResource<T, C = Partial<T>, U = Partial<T>, F extends string = string> {
  private readonly http: HttpClient;
  private readonly entity: string;
  private readonly listen?: (topic: string, callback: EventCallback<any>) => Unsubscribe;

  constructor(
    http: HttpClient,
    entity: string,
    listen?: (topic: string, callback: EventCallback<any>) => Unsubscribe,
  ) {
    if (!entity || !ENTITY_NAME_PATTERN.test(entity)) {
      throw new Error(
        `Invalid entity name "${entity}". Must start with a letter and contain only letters, digits, hyphens, or underscores.`
      );
    }
    this.http = http;
    this.entity = entity;
    this.listen = listen;
  }

  /** Every record of the list, asked page by page: `for await (const product of products.iterate())`. */
  async *iterate(options: Omit<ListOptions<F>, 'page'> = {}, signal?: AbortSignal): AsyncGenerator<T, void, undefined> {
    for (let page = 0; ; page++) {
      const { data, meta } = await this.list({ size: 100, ...options, page }, signal);
      yield* data;
      if (data.length === 0 || page + 1 >= meta.totalPages) return;
    }
  }

  /**
   * Hears about each write of the entity. `data` is the record, or `{ id }` after a delete.
   * With a server before spring-flashapi 6 or python-flashapi 0.7, use `client.subscribe('/topic/product', ...)`,
   * the name of the class in lowercase.
   */
  subscribe(callback: EventCallback<T>): Unsubscribe {
    if (!this.listen) throw new Error('Get the entity from a FlashClient to listen to it');
    return this.listen(`/topic/${this.entity}`, callback);
  }

  async list(options: ListOptions<F> = {}, signal?: AbortSignal): Promise<ListResponse<T>> {
    const params = this.buildListParams(options);
    const response = await this.http.request<ListResponse<T>>({
      method: 'GET',
      path: this.entity,
      params,
      idempotencyKey: options.idempotencyKey,
      signal,
    });
    return response.data;
  }

  /** How many records, and their sums, averages, smallest and largest values, per group. */
  async stats(options: StatsOptions<F> = {}, signal?: AbortSignal): Promise<StatsResponse> {
    const { groupBy, metrics, ...list } = options;
    const params = this.buildListParams(list as ListOptions<F>);
    if (groupBy) params['groupBy'] = groupBy;
    if (metrics?.length) params['metrics'] = String(metrics); // several are joined by commas
    const response = await this.http.request<StatsResponse>({ method: 'GET', path: `${this.entity}/stats`, params, signal });
    return response.data;
  }

  async get(id: string | number, options: GetOptions = {}, signal?: AbortSignal): Promise<ItemResponse<T>> {
    const params: Record<string, string> = {};
    if (options.expand) {
      params['expand'] = Array.isArray(options.expand) ? options.expand.join(',') : options.expand;
    }
    if (options.fields) {
      params['fields'] = Array.isArray(options.fields) ? options.fields.join(',') : options.fields;
    }
    const response = await this.http.request<ItemResponse<T>>({
      method: 'GET',
      path: `${this.entity}/${id}`,
      params: Object.keys(params).length > 0 ? params : undefined,
      signal,
    });
    return response.data;
  }

  async create(body: C, options: WriteOptions = {}, signal?: AbortSignal): Promise<ItemResponse<T>> {
    const response = await this.http.request<ItemResponse<T>>({
      method: 'POST',
      path: this.entity,
      body,
      idempotencyKey: options.idempotencyKey,
      signal,
    });
    return response.data;
  }

  async update(id: string | number, body: U, options: WriteOptions = {}, signal?: AbortSignal): Promise<ItemResponse<T>> {
    const response = await this.http.request<ItemResponse<T>>({
      method: 'PUT',
      path: `${this.entity}/${id}`,
      body,
      idempotencyKey: options.idempotencyKey,
      signal,
    });
    return response.data;
  }

  async delete(id: string | number, options: WriteOptions = {}, signal?: AbortSignal): Promise<void> {
    await this.http.request<void>({
      method: 'DELETE',
      path: `${this.entity}/${id}`,
      idempotencyKey: options.idempotencyKey,
      signal,
    });
  }

  async restore(id: string | number, options: WriteOptions = {}, signal?: AbortSignal): Promise<void> {
    await this.http.request<void>({
      method: 'POST',
      path: `${this.entity}/${id}/restore`,
      idempotencyKey: options.idempotencyKey,
      signal,
    });
  }

  async bulkCreate(items: C[], options: WriteOptions = {}, signal?: AbortSignal): Promise<BulkResponse<T>> {
    const response = await this.http.request<BulkResponse<T>>({
      method: 'POST',
      path: `${this.entity}/bulk`,
      body: items,
      idempotencyKey: options.idempotencyKey,
      signal,
    });
    return response.data;
  }

  async bulkUpdate(items: (U & { id: string | number })[], options: WriteOptions = {}, signal?: AbortSignal): Promise<BulkResponse<T>> {
    const response = await this.http.request<BulkResponse<T>>({
      method: 'PUT',
      path: `${this.entity}/bulk`,
      body: items,
      idempotencyKey: options.idempotencyKey,
      signal,
    });
    return response.data;
  }

  async bulkDelete(ids: (string | number)[], options: WriteOptions = {}, signal?: AbortSignal): Promise<BulkResponse<T>> {
    const response = await this.http.request<BulkResponse<T>>({
      method: 'DELETE',
      path: `${this.entity}/bulk`,
      body: ids,
      idempotencyKey: options.idempotencyKey,
      signal,
    });
    return response.data;
  }

  async export(options: ExportOptions<F>, signal?: AbortSignal): Promise<Blob> {
    const params: Record<string, string> = { format: options.format };
    if (options.filters) {
      Object.assign(params, serializeFilters(options.filters));
    }
    if (options.sort) {
      params['sort'] = options.sort;
    }
    if (options.search) {
      params['search'] = options.search;
    }
    if (options.fields) {
      params['fields'] = Array.isArray(options.fields) ? options.fields.join(',') : options.fields;
    }
    const response = await this.http.request<Blob>({
      method: 'GET',
      path: `${this.entity}/export`,
      params,
      responseType: 'blob',
      signal,
    });
    const job = response.status === 202 ? response.headers.get('Location') : null;
    return job ? this.waitForExport(job, options, signal) : response.data;
  }

  /** Spring sends a large export to the background: wait for the job, then take its file. */
  private async waitForExport(location: string, options: ExportOptions<F>, signal?: AbortSignal): Promise<Blob> {
    const interval = options.pollInterval ?? 1000;
    const deadline = Date.now() + (options.maxWait ?? 300000);
    for (;;) {
      const response = await this.http.request<{ status?: string; data?: { status?: string } }>({
        method: 'GET', path: '', location, signal,
      });
      const status = (response.data.data ?? response.data).status;
      if (status === 'DONE') {
        const file = await this.http.request<Blob>({
          method: 'GET', path: '', location: `${location.replace(/\/+$/, '')}/file`, responseType: 'blob', signal,
        });
        return file.data;
      }
      if (status === 'FAILED') throw new FlashError('The export failed on the server');
      if (Date.now() >= deadline) throw new FlashError('The export did not finish in time');
      await sleep(interval, signal);
    }
  }

  async import(file: Blob, options: ImportOptions = {}, signal?: AbortSignal): Promise<ImportReport> {
    const form = new FormData();
    const name = options.fileName ?? (file as File).name;
    if (name) form.append('file', file, name);
    else form.append('file', file);
    const params: Record<string, string> = {};
    if (options.dryRun) params['dryRun'] = 'true';
    if (options.mode) params['mode'] = options.mode;
    const response = await this.http.request<ImportReport>({
      method: 'POST',
      path: `${this.entity}/import`,
      params: Object.keys(params).length > 0 ? params : undefined,
      body: form,
      idempotencyKey: options.idempotencyKey,
      okStatuses: [422], // nothing was written: the report says why
      signal,
    });
    return response.data;
  }

  async importTemplate(format: 'csv' | 'xlsx' = 'csv', signal?: AbortSignal): Promise<Blob> {
    const response = await this.http.request<Blob>({
      method: 'GET',
      path: `${this.entity}/import/template`,
      params: { format },
      responseType: 'blob',
      signal,
    });
    return response.data;
  }

  async history(id: string | number, signal?: AbortSignal): Promise<AuditResponse> {
    const response = await this.http.request<AuditResponse>({
      method: 'GET',
      path: `${this.entity}/${id}/history`,
      signal,
    });
    return response.data;
  }

  private buildListParams(options: ListOptions<F>): Record<string, string> {
    const params: Record<string, string> = {};

    if (options.page !== undefined) params['page'] = String(options.page);
    if (options.size !== undefined) params['size'] = String(options.size);
    if (options.sort) params['sort'] = options.sort;
    if (options.search) params['search'] = options.search;
    if (options.deleted) params['deleted'] = 'true';
    if (options.expand) {
      params['expand'] = Array.isArray(options.expand) ? options.expand.join(',') : options.expand;
    }
    if (options.fields) {
      params['fields'] = Array.isArray(options.fields) ? options.fields.join(',') : options.fields;
    }
    if (options.filters) {
      Object.assign(params, serializeFilters(options.filters));
    }

    return params;
  }
}
