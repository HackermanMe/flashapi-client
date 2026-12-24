import type { EntityTypes, EventCallback, FlashClientConfig, Unsubscribe } from './types.js';
import { Approvals } from './approvals.js';
import { HttpClient } from './http.js';
import { EntityResource } from './resource.js';
import { WebSocketManager } from './websocket.js';

type ResourceOf<E> = E extends EntityTypes
  ? EntityResource<E['record'], E['create'], E['update'], E['filters']>
  : never;

/** `FlashClient<Entities>`, with what `flashapi-types` wrote, knows every entity of the server. */
export class FlashClient<E extends object = {}> {
  private readonly http: HttpClient;
  /** What AI agents asked to do and a person must confirm. */
  readonly approvals: Approvals;
  private wsManager: WebSocketManager | null = null;
  private readonly config: FlashClientConfig;

  constructor(config: FlashClientConfig) {
    this.config = config;
    this.http = new HttpClient(config);
    this.approvals = new Approvals(this.http);
  }

  entity<K extends keyof E & string>(name: K): ResourceOf<E[K]>;
  entity<T>(name: [keyof E] extends [never] ? string : never): EntityResource<T>;
  entity(name: string): unknown {
    return new EntityResource(this.http, name);
  }

  subscribe<T = unknown>(topic: string, callback: EventCallback<T>): Unsubscribe {
    if (!this.wsManager) {
      const auth = this.config.auth;
      const token = auth?.type === 'bearer' ? auth.token : undefined;
      this.wsManager = new WebSocketManager({
        baseUrl: this.config.baseUrl,
        auth: token ? { token } : undefined,
        WebSocketConstructor: this.config.webSocketConstructor,
        debug: this.config.debug,
        logger: this.config.logger,
      });
    }
    return this.wsManager.subscribe<T>(topic, callback);
  }

  dispose(): void {
    this.wsManager?.dispose();
    this.wsManager = null;
  }
}
