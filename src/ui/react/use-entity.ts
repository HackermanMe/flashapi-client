import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { FlashClient } from '../../client.js';
import type { ListOptions } from '../../types.js';
import { EntityController, type EntityState, type UseEntityOptions } from '../entity-controller.js';

export type { UseEntityOptions } from '../entity-controller.js';

export interface UseEntityResult<T> extends EntityState<T> {
  list: (options?: Partial<ListOptions>) => Promise<void>;
  get: (id: string | number) => Promise<void>;
  create: (body: Partial<T>) => Promise<T | null>;
  update: (id: string | number, body: Partial<T>) => Promise<T | null>;
  remove: (id: string | number) => Promise<boolean>;
  refresh: () => Promise<void>;
  setFilters: (filters: ListOptions['filters']) => void;
  setSort: (sort: string) => void;
  setSearch: (search: string) => void;
  setPage: (page: number) => void;
}

/**
 * React hook for FlashAPI entity with real-time updates and optimistic mutations.
 *
 * @example
 * ```tsx
 * const products = useFlashEntity(client, 'products', { realtime: true, optimistic: true });
 *
 * // List with auto-refresh on events
 * useEffect(() => { products.list(); }, []);
 *
 * // Optimistic create
 * await products.create({ name: 'New', price: 99 });
 * ```
 */
export function useFlashEntity<T extends Record<string, any>>(
  client: FlashClient<any>,
  entityName: string,
  options: UseEntityOptions = {},
): UseEntityResult<T> {
  const { realtime, optimistic, pollInterval, keyField } = options;
  const entity = useMemo(() => new EntityController<T>(client, entityName, options),
    [client, entityName, realtime, optimistic, pollInterval, keyField]);
  const state = useSyncExternalStore(entity.subscribe, entity.getState, entity.getState);
  useEffect(() => {
    entity.mount();
    return () => entity.unmount();
  }, [entity]);

  const { list, get, create, updateItem, remove, refresh, setFilters, setSort, setSearch, setPage } = entity;
  return { ...state, list, get, create, update: updateItem, remove, refresh, setFilters, setSort, setSearch, setPage };
}
