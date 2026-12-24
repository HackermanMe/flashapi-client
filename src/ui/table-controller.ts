import type { EntityResource } from '../resource.js';
import type { EntityOperation, ExportOptions, Filters } from '../types.js';
import type { ColumnDef, SortDirection, TableConfig, TableState } from './types.js';
import { messagesOf, type Messages } from './messages.js';
import { Store } from './store.js';
import { columnsOf, isAbort, isDescribed, keyOf, resourceOf } from './values.js';

export type TableListener<T> = (state: TableState<T>) => void;
export type ExportFormat = ExportOptions['format'];

const FLAGS = {
  create: 'creatable', update: 'editable', delete: 'deletable', restore: 'restorable', history: 'auditable',
  export: 'exportable', import: 'importable', bulk: 'bulkActions', realtime: 'realtime',
  stats: 'figures',
} as const;

export class TableController<T = any, S extends TableState<T> = TableState<T>> extends Store<S, TableConfig<T>> {
  protected resource: EntityResource<T>;
  private running: AbortController | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private eventTimer: ReturnType<typeof setTimeout> | null = null;
  private stopListening: (() => void) | null = null;

  constructor(config: TableConfig<T>, more: Partial<S> = {}) {
    super({
      data: [],
      loading: true,
      error: null,
      page: 0,
      pageSize: config.pageSize ?? 20,
      totalElements: 0,
      totalPages: 0,
      search: '',
      sort: config.defaultSort ?? null,
      filters: config.filters ?? {},
      selectedRows: [],
      description: null,
      deleted: false,
      saving: false,
      connected: false,
      ...more,
    } as unknown as S, config);
    this.resource = resourceOf<T>(config.client, config.entity);
  }

  /** The texts, in the language of the users. */
  get texts(): Messages {
    return messagesOf(this.config);
  }

  protected override changed(config: TableConfig<T>, before: TableConfig<T>): void {
    if (config.entity !== before.entity || config.client !== before.client) {
      this.resource = resourceOf<T>(config.client, config.entity);
      this.silence();
      this.update({
        data: [], page: 0, totalElements: 0, totalPages: 0, search: '', sort: config.defaultSort ?? null,
        filters: config.filters ?? {}, selectedRows: [], description: null, deleted: false,
      } as unknown as Partial<S>);
      this.mount();
      return;
    }
    if (isDescribed(config.columns) && !isDescribed(before.columns)) void this.fetch(true);
    if (JSON.stringify(config.filters) !== JSON.stringify(before.filters)) this.setFilters(config.filters ?? {});
  }

  override mount(): void {
    void this.fetch();
  }

  override unmount(): void {
    this.running?.abort();
    this.silence();
    if (this.searchTimer) clearTimeout(this.searchTimer);
  }

  destroy(): void {
    this.unmount();
  }

  /** Whether to offer an operation: what you asked for and, when the server describes the entity, what it allows. */
  can(operation: EntityOperation): boolean {
    const asked = operation in FLAGS ? this.config[FLAGS[operation as keyof typeof FLAGS]] : true;
    if (asked === false) return false;
    if (this.state.description) return this.state.description.operations.includes(operation);
    return !isDescribed(this.config.columns) && asked === true;
  }

  keyOf(row: T): string | number {
    return keyOf(row, this.config.keyField ?? this.state.description?.key);
  }

  // ─── Reading ──────────────────────────────────────────────────────────────

  async fetch(silent = false): Promise<void> {
    this.running?.abort();
    const running = this.running = new AbortController();
    if (!silent) this.update({ loading: true, error: null } as Partial<S>);

    try {
      if (isDescribed(this.config.columns) && !this.state.description) {
        await this.describe();
        if (running.signal.aborted) return;
      }
      this.listen();
      const { page, pageSize, search, deleted } = this.state;
      const result = await this.resource.list({
        page,
        size: pageSize,
        search: search || undefined,
        sort: this.sortParam(),
        filters: this.filtersParam(),
        expand: this.expandParam(),
        ...(deleted && { deleted }),
      }, running.signal);
      if (running.signal.aborted) return;

      // the last rows of the last page are gone: show the page before
      if (result.data.length === 0 && page > 0) {
        this.update({ page: Math.max(0, Math.min(page - 1, result.meta.totalPages - 1)) } as Partial<S>);
        return this.fetch(silent);
      }
      const kept = new Set(this.state.selectedRows.map((row) => this.keyOf(row)));
      this.update({
        data: result.data,
        totalElements: result.meta.totalElements,
        totalPages: result.meta.totalPages,
        loading: false,
        selectedRows: result.data.filter((row) => kept.has(this.keyOf(row))),
      } as unknown as Partial<S>);
    } catch (error: any) {
      if (isAbort(error) || running.signal.aborted) return;
      this.update({ loading: false, error: error?.message || this.texts.loadFailed } as Partial<S>);
    }
  }

  private async describe(): Promise<void> {
    const all = await this.config.client.describe();
    if (!all) throw new Error(this.texts.notDescribed);
    const description = all.find((entity) => entity.path === this.config.entity);
    if (!description?.operations.includes('list')) throw new Error(this.texts.notAllowed);
    this.update({ description } as Partial<S>);
  }

  /** The columns to show: yours, or those the server describes. Not in the state: a `render` must be the last one given. */
  get columns(): ColumnDef<T>[] {
    const { config: { columns }, state: { description } } = this;
    if (!isDescribed(columns)) return columns as ColumnDef<T>[];
    return description ? columnsOf(description, this.config, columns) as ColumnDef<T>[] : [];
  }

  private sortParam(): string | undefined {
    const { sort } = this.state;
    return sort ? `${sort.key},${sort.direction}` : undefined;
  }

  private filtersParam(): Filters | undefined {
    return Object.keys(this.state.filters).length > 0 ? this.state.filters : undefined;
  }

  private expandParam(): string | string[] | undefined {
    const relations = this.columns.flatMap((column) => column.relation?.expand ?? []);
    return relations.length === 0 ? this.config.expand : [...new Set([this.config.expand ?? [], relations].flat())];
  }

  setPage(page: number): void {
    if (page < 0 || page >= this.state.totalPages) return;
    this.update({ page, selectedRows: [] } as unknown as Partial<S>);
    void this.fetch();
  }

  setPageSize(size: number): void {
    this.restart({ pageSize: size } as Partial<S>);
  }

  setSearch(search: string): void {
    this.update({ search, page: 0, selectedRows: [] } as unknown as Partial<S>);
    this.fetchSoon();
  }

  setSort(key: string, direction?: SortDirection): void {
    const current = this.state.sort;
    if (current?.key === key && !direction) {
      direction = current.direction === 'asc' ? 'desc' : 'asc';
    }
    this.restart({ sort: { key, direction: direction ?? 'asc' } } as Partial<S>);
  }

  setFilters(filters: Filters): void {
    this.restart({ filters } as Partial<S>);
  }

  /** One condition: an empty value removes it. `soon` waits for the end of the typing. */
  setFilter(key: string, operator: string, value: string | number | boolean | undefined, soon = false): void {
    const { [key]: field, ...others } = this.state.filters as Record<string, Record<string, unknown>>;
    const { [operator]: _, ...conditions } = field ?? {};
    if (value !== undefined && value !== '') conditions[operator] = value;
    const filters = Object.keys(conditions).length > 0 ? { ...others, [key]: conditions } : others;
    if (!soon) return this.setFilters(filters as Filters);
    this.update({ filters, page: 0, selectedRows: [] } as unknown as Partial<S>);
    this.fetchSoon();
  }

  /** Shows the deleted records, or the others. */
  setDeleted(deleted: boolean): void {
    this.restart({ deleted } as Partial<S>);
  }

  refresh(): void {
    void this.fetch();
  }

  private restart(partial: Partial<S>): void {
    this.update({ ...partial, page: 0, selectedRows: [] } as unknown as Partial<S>);
    void this.fetch();
  }

  private fetchSoon(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.fetch(), this.config.searchDebounceMs ?? 300);
  }

  // ─── Real time ────────────────────────────────────────────────────────────

  private listen(): void {
    if (this.stopListening || !this.can('realtime')) return;
    try {
      // page, sort, filters and rights are the business of the server: ask again rather than guess
      const events = this.resource.subscribe(() => this.fetchAfterEvent());
      let missed = false;
      const connection = this.config.client.onConnection((connected) => {
        if (connected && missed) this.fetchAfterEvent();
        missed ||= !connected && this.state.connected;
        this.update({ connected } as Partial<S>);
      });
      this.stopListening = () => { events(); connection(); };
    } catch {
      this.stopListening = () => {}; // no WebSocket here: the table still works
    }
  }

  private fetchAfterEvent(): void {
    this.eventTimer ??= setTimeout(() => {
      this.eventTimer = null;
      void this.fetch(true);
    }, 300);
  }

  private silence(): void {
    this.stopListening?.();
    this.stopListening = null;
    if (this.eventTimer) clearTimeout(this.eventTimer);
    this.eventTimer = null;
  }

  // ─── Selection ────────────────────────────────────────────────────────────

  isSelected(row: T): boolean {
    const key = this.keyOf(row);
    return this.state.selectedRows.some((selected) => this.keyOf(selected) === key);
  }

  selectRow(row: T): void {
    const key = this.keyOf(row);
    this.update({
      selectedRows: this.isSelected(row)
        ? this.state.selectedRows.filter((selected) => this.keyOf(selected) !== key)
        : [...this.state.selectedRows, row],
    } as unknown as Partial<S>);
  }

  selectAll(): void {
    const all = this.state.selectedRows.length === this.state.data.length;
    this.update({ selectedRows: all ? [] : [...this.state.data] } as unknown as Partial<S>);
  }

  clearSelection(): void {
    this.update({ selectedRows: [] } as unknown as Partial<S>);
  }

  // ─── Writing ──────────────────────────────────────────────────────────────

  async deleteRow(row: T): Promise<boolean> {
    const key = this.keyOf(row);
    if (key === undefined) return false;
    if (this.config.confirmDelete && !(await this.config.confirmDelete(row))) return false;
    return this.write(() => this.resource.delete(key));
  }

  async restoreRow(row: T): Promise<boolean> {
    return this.write(() => this.resource.restore(this.keyOf(row)));
  }

  /** False when one of them could not be deleted: `error` says how many, and why. */
  async bulkDelete(): Promise<boolean> {
    const keys = this.state.selectedRows.map((row) => this.keyOf(row)).filter((key) => key !== undefined);
    if (keys.length === 0) return false;
    if (this.config.confirmBulkDelete && !(await this.config.confirmBulkDelete(keys.length))) return false;
    return this.write(async () => {
      const result = await this.resource.bulkDelete(keys);
      const failed = result?.meta?.failed ?? 0;
      if (failed === 0) return;
      await this.fetch(true); // the others are gone
      throw new Error([this.texts.bulkFailed(failed, keys.length), result.errors?.[0]?.message].filter(Boolean).join(' '));
    });
  }

  private async write(action: () => Promise<unknown>): Promise<boolean> {
    this.update({ saving: true, error: null } as Partial<S>);
    try {
      await action();
      this.update({ saving: false } as Partial<S>);
      await this.fetch(true);
      return true;
    } catch (error: any) {
      this.update({ saving: false, error: error?.message || String(error) } as Partial<S>);
      return false;
    }
  }

  // ─── Export ───────────────────────────────────────────────────────────────

  async exportData(format: ExportFormat = 'csv'): Promise<Blob> {
    return this.resource.export({
      format, filters: this.filtersParam(), sort: this.sortParam(), search: this.state.search || undefined,
    });
  }

  async downloadExport(format: ExportFormat = 'csv', filename?: string): Promise<void> {
    saveFile(await this.exportData(format), filename ?? `${this.config.entity}.${format}`);
  }
}

export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link); // some browsers ignore a click outside the page
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000); // the download starts after the click
}
