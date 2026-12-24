import type { FlashClient } from '../client.js';
import type { EntityResource } from '../resource.js';
import type { FlashEvent, ListMeta, ListOptions } from '../types.js';
import { Store } from './store.js';
import { isAbort, keyOf, resourceOf } from './values.js';

export interface UseEntityOptions {
  /**
   * Enable real-time updates via WebSocket.
   * When true, the list and the selected item follow the writes of everyone.
   */
  realtime?: boolean;

  /**
   * Enable optimistic updates.
   * When true, mutations instantly update local state before server confirms.
   */
  optimistic?: boolean;

  /**
   * Initial list options (page, size, filters, sort, search).
   */
  initialOptions?: Partial<ListOptions>;

  /**
   * Poll interval in milliseconds (alternative to WebSocket).
   * Set to enable polling instead of WebSocket.
   */
  pollInterval?: number;

  /** Name of the key of the records. Default: `id`, or `tracking_id`. */
  keyField?: string;
}

export interface EntityState<T> {
  data: T[];
  meta: ListMeta | null;
  selectedItem: T | null;
  isLoading: boolean;
  isRefreshing: boolean;
  isMutating: boolean;
  error: Error | null;
  isConnected: boolean;
}

/** The state of one entity on screen: what `useFlashEntity` gives to React and Vue. */
export class EntityController<T extends Record<string, any>> extends Store<EntityState<T>> {
  private readonly resource: EntityResource<T>;
  private listOptions: Partial<ListOptions>;
  private asked = 0;
  private timers: { search?: ReturnType<typeof setTimeout>; event?: ReturnType<typeof setTimeout>; poll?: ReturnType<typeof setInterval> } = {};
  private stopListening: (() => void)[] = [];

  constructor(private readonly client: FlashClient<any>, entity: string, private readonly options: UseEntityOptions = {}) {
    super({
      data: [], meta: null, selectedItem: null, isLoading: false, isRefreshing: false, isMutating: false, error: null,
      isConnected: false,
    }, undefined);
    this.resource = resourceOf<T>(client, entity);
    this.listOptions = options.initialOptions ?? {};
  }

  override mount(): void {
    const { realtime, pollInterval } = this.options;
    if (realtime) {
      this.stopListening = [
        this.resource.subscribe((event) => this.hear(event)),
        this.client.onConnection((isConnected) => {
          // what happened while the connection was down is not sent again
          if (isConnected && !this.state.isConnected) this.refreshSoon();
          this.update({ isConnected });
        }),
      ];
    } else if (pollInterval) {
      this.timers.poll = setInterval(() => this.refresh(), pollInterval);
    }
  }

  override unmount(): void {
    for (const stop of this.stopListening) stop();
    this.stopListening = [];
    clearTimeout(this.timers.search);
    clearTimeout(this.timers.event);
    clearInterval(this.timers.poll);
    this.asked++; // an answer still on its way is for nobody
  }

  // ─── Reading ──────────────────────────────────────────────────────────────

  readonly list = async (options?: Partial<ListOptions>): Promise<void> => {
    this.listOptions = { ...this.listOptions, ...options };
    await this.read('isLoading');
  };

  readonly refresh = async (): Promise<void> => {
    await this.read('isRefreshing');
  };

  private async read(flag: 'isLoading' | 'isRefreshing'): Promise<void> {
    const asked = ++this.asked;
    this.update({ [flag]: true, ...(flag === 'isLoading' && { error: null }) } as Partial<EntityState<T>>);
    try {
      const { data, meta } = await this.resource.list(this.listOptions);
      if (asked === this.asked) this.update({ data, meta });
    } catch (error) {
      if (asked === this.asked && flag === 'isLoading' && !isAbort(error)) this.update({ error: error as Error });
    } finally {
      if (asked === this.asked) this.update({ isLoading: false, isRefreshing: false });
    }
  }

  readonly get = async (id: string | number): Promise<void> => {
    this.update({ isLoading: true, error: null });
    try {
      this.update({ selectedItem: (await this.resource.get(id)).data });
    } catch (error) {
      this.update({ error: error as Error });
    } finally {
      this.update({ isLoading: false });
    }
  };

  private relist(options: Partial<ListOptions>): void {
    this.listOptions = { ...this.listOptions, ...options };
    if (this.state.meta) void this.read('isLoading');
  }

  readonly setFilters = (filters: ListOptions['filters']): void => this.relist({ filters, page: 0 });
  readonly setSort = (sort: string): void => this.relist({ sort, page: 0 });
  readonly setPage = (page: number): void => this.relist({ page });
  readonly setSearch = (search: string): void => {
    clearTimeout(this.timers.search);
    this.timers.search = setTimeout(() => this.relist({ search, page: 0 }), 300);
  };

  // ─── Writing ──────────────────────────────────────────────────────────────

  // the key in an address or in an event is a text, the one of a record may be a number
  private readonly is = (id: unknown) => (item: T | null): boolean =>
    item !== null && String(keyOf(item, this.options.keyField)) === String(id);

  private replace(id: unknown, change: (item: T) => T): void {
    const same = this.is(id);
    const { data, selectedItem } = this.state;
    this.update({
      data: data.map((item) => same(item) ? change(item) : item),
      selectedItem: same(selectedItem) ? change(selectedItem!) : selectedItem,
    });
  }

  private forget(id: unknown): void {
    const same = this.is(id);
    const { data, selectedItem } = this.state;
    this.update({ data: data.filter((item) => !same(item)), selectedItem: same(selectedItem) ? null : selectedItem });
  }

  private async write<R>(before: () => void, action: () => Promise<R>, undo: () => void, failed: R): Promise<R> {
    this.update({ isMutating: true, error: null });
    try {
      if (this.options.optimistic) before();
      return await action();
    } catch (error) {
      this.update({ error: error as Error });
      if (this.options.optimistic) undo();
      return failed;
    } finally {
      this.update({ isMutating: false });
    }
  }

  readonly create = (body: Partial<T>): Promise<T | null> => {
    const waiting = { ...body, id: `temp-${Date.now()}` } as unknown as T;
    const settle = (item?: T) => {
      const others = this.state.data.filter((one) => one !== waiting && !(item && this.is(keyOf(item, this.options.keyField))(one)));
      this.update({ data: item ? [item, ...others] : others });
    };
    return this.write<T | null>(
      () => this.update({ data: [waiting, ...this.state.data] }),
      async () => {
        const { data } = await this.resource.create(body);
        settle(data);
        return data;
      },
      () => settle(), null,
    );
  };

  readonly updateItem = (id: string | number, body: Partial<T>): Promise<T | null> => this.write<T | null>(
    () => this.replace(id, (item) => ({ ...item, ...body })),
    async () => {
      const { data } = await this.resource.update(id, body);
      this.replace(id, () => data);
      return data;
    },
    () => void this.refresh(), null,
  );

  readonly remove = (id: string | number): Promise<boolean> => this.write(
    () => this.forget(id),
    async () => {
      await this.resource.delete(id);
      this.forget(id);
      return true;
    },
    () => void this.refresh(), false,
  );

  // ─── Real time ────────────────────────────────────────────────────────────

  private hear(event: FlashEvent<T>): void {
    const id = keyOf(event.data, this.options.keyField);
    if (event.type === 'ENTITY_DELETED') this.forget(id);
    else if (event.type === 'ENTITY_UPDATED') this.replace(id, (item) => ({ ...item, ...event.data }));
    // whether it is on this page, and where, is for the server to say
    this.refreshSoon();
  }

  private refreshSoon(): void {
    if (!this.state.meta) return;
    clearTimeout(this.timers.event);
    this.timers.event = setTimeout(() => this.refresh(), 300);
  }
}
