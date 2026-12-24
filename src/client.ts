import type { EntityDescription, EntityTypes, EventCallback, FlashClientConfig, Unsubscribe } from './types.js';
import { Approvals } from './approvals.js';
import { HttpError } from './errors.js';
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
  private described: Promise<EntityDescription[] | null> | null = null;
  private readonly config: FlashClientConfig;

  constructor(config: FlashClientConfig) {
    this.config = config;
    this.http = new HttpClient(config);
    this.approvals = new Approvals(this.http);
  }

  entity<K extends keyof E & string>(name: K): ResourceOf<E[K]>;
  entity<T>(name: [keyof E] extends [never] ? string : never): EntityResource<T>;
  entity(name: string): unknown {
    return new EntityResource(this.http, name, (topic, callback) => this.subscribe(topic, callback));
  }

  /**
   * What the signed-in user may do, entity by entity: an interface can build itself from it. Null when the server
   * does not say (before spring-flashapi 6 and python-flashapi 0.6). The answer is kept: ask with `fresh` after a
   * sign-in or a sign-out.
   */
  describe(options: { fresh?: boolean } = {}): Promise<EntityDescription[] | null> {
    if (options.fresh) this.described = null;
    if (!this.described) {
      const asked = this.http.request<{ data: EntityDescription[] }>({ method: 'GET', path: 'describe' })
        .then((response) => response.data.data, (error) => {
          if (error instanceof HttpError && error.status === 404) return null;
          if (this.described === asked) this.described = null; // ask again next time
          throw error;
        });
      this.described = asked;
    }
    return this.described;
  }

  /** Listens to a topic: `/topic/entities`, or `/topic/products`. `entity('products').subscribe()` says the same. */
  subscribe<T = unknown>(topic: string, callback: EventCallback<T>): Unsubscribe {
    return this.sockets().subscribe<T>(topic, callback);
  }

  /** Tells whether the real-time connection is open, at once and each time that changes. */
  onConnection(watcher: (connected: boolean) => void): Unsubscribe {
    return this.sockets().watch(watcher);
  }

  private sockets(): WebSocketManager {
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
    return this.wsManager;
  }

  dispose(): void {
    this.wsManager?.dispose();
    this.wsManager = null;
  }
}
