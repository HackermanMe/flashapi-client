import { useMemo } from 'react';
import { type ExportFormat, TableController } from '../table-controller.js';
import type { SortDirection, TableConfig } from '../types.js';
import type { Filters } from '../../types.js';
import { useController } from './adapter.js';

/** The state of a table, for one you draw yourself. */
export function useFlashTable<T = any>(config: TableConfig<T>) {
  const table = useController(() => new TableController<T>(config), config);
  const actions = useMemo(() => ({
    setPage: (page: number) => table.setPage(page),
    setPageSize: (size: number) => table.setPageSize(size),
    setSearch: (search: string) => table.setSearch(search),
    setSort: (key: string, direction?: SortDirection) => table.setSort(key, direction),
    setFilters: (filters: Filters) => table.setFilters(filters),
    setFilter: (key: string, operator: string, value: string | number | boolean | undefined) => table.setFilter(key, operator, value),
    setDeleted: (deleted: boolean) => table.setDeleted(deleted),
    refresh: () => table.refresh(),
    deleteRow: (row: T) => table.deleteRow(row),
    restoreRow: (row: T) => table.restoreRow(row),
    selectRow: (row: T) => table.selectRow(row),
    selectAll: () => table.selectAll(),
    clearSelection: () => table.clearSelection(),
    bulkDelete: () => table.bulkDelete(),
    exportData: (format: ExportFormat = 'csv') => table.exportData(format),
    downloadExport: (format: ExportFormat = 'csv', filename?: string) => table.downloadExport(format, filename),
  }), [table]);
  return { ...table.getState(), columns: table.columns, ...actions };
}
