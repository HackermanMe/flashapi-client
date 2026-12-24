import { computed, type ComputedRef, type Ref } from 'vue';
import type { FlashClient } from '../../client.js';
import type { ListOptions, ListResponse } from '../../types.js';
import { EntityController, type EntityState, type UseEntityOptions } from '../entity-controller.js';
import { useController } from './adapter.js';

export type { UseEntityOptions } from '../entity-controller.js';

export interface UseEntityReturn<T> {
  data: Readonly<Ref<T[]>>;
  meta: Readonly<Ref<ListResponse<T>['meta'] | null>>;
  selectedItem: Readonly<Ref<T | null>>;
  isLoading: Readonly<Ref<boolean>>;
  isRefreshing: Readonly<Ref<boolean>>;
  isMutating: Readonly<Ref<boolean>>;
  error: Readonly<Ref<Error | null>>;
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
  /** The real-time connection is open. */
  isConnected: Readonly<Ref<boolean>>;
  isEmpty: ComputedRef<boolean>;
  hasData: ComputedRef<boolean>;
}

/**
 * Vue composable for FlashAPI entity with real-time updates and optimistic mutations.
 *
 * @example
 * ```vue
 * <script setup>
 * import { useFlashEntity } from '@flashapi/client/vue';
 *
 * const { data, isLoading, list } = useFlashEntity(client, 'products', { realtime: true, optimistic: true });
 *
 * onMounted(() => list());
 * </script>
 *
 * <template>
 *   <div v-if="isLoading">Loading...</div>
 *   <div v-for="item in data" :key="item.id">{{ item.name }}</div>
 * </template>
 * ```
 */
export function useFlashEntity<T extends Record<string, any>>(
  client: FlashClient<any>,
  entityName: string,
  options: UseEntityOptions = {},
): UseEntityReturn<T> {
  const { controller, refs } = useController<EntityState<T>, unknown, EntityController<T>>(
    () => new EntityController<T>(client, entityName, options), undefined);
  const { list, get, create, updateItem, remove, refresh, setFilters, setSort, setSearch, setPage } = controller;
  return {
    ...refs,
    list, get, create, update: updateItem, remove, refresh, setFilters, setSort, setSearch, setPage,
    isEmpty: computed(() => refs.data.value.length === 0),
    hasData: computed(() => refs.data.value.length > 0),
  };
}
