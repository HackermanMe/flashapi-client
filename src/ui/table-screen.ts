import { type ExportFormat, TableController } from './table-controller.js';
import type { ColumnDef, RelationState, TableAction, TableConfig, TableState } from './types.js';
import { isDescribed, keyOf, labelOf, resourceOf } from './values.js';

export type Panel<T> = { kind: 'form'; row: T | null } | { kind: 'history'; row: T } | { kind: 'import' };

export interface Question {
  title: string;
  text?: string;
  confirm: string;
  answer: (yes: boolean) => void;
}

export interface ScreenState<T = any> extends TableState<T> {
  panel: Panel<T> | null;
  question: Question | null;
  filtering: boolean;
  /** The records to choose from in the filter of a relation. */
  choices: Record<string, RelationState>;
  exporting: boolean;
  /** The figures are shown. */
  figures: boolean;
  /** Grows when the records may have changed. */
  revision: number;
  /** The menu that is open: `export`, or the key of a row. */
  menu: string | null;
  /** What was just done, for a moment. */
  notice: string | null;
}

/** `<FlashTable>`: a table, and what opens over it. */
export class TableScreen<T = any> extends TableController<T, ScreenState<T>> {
  private opener: HTMLElement | null = null;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  private forgetMenu: (() => void) | null = null;
  private choiceTimer: ReturnType<typeof setTimeout> | null = null;
  /** The form of the panel says whether something typed would be lost. */
  unsaved: () => boolean = () => false;

  constructor(config: TableConfig<T>) {
    super(config, { panel: null, question: null, filtering: false, choices: {}, exporting: false, notice: null, figures: false, revision: 0, menu: null });
  }

  override unmount(): void {
    super.unmount();
    this.closeMenu();
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
  }

  override fetch(silent = false): Promise<void> {
    if (silent) this.update({ revision: this.state.revision + 1 }); // after a write, of ours or of someone else
    return super.fetch(silent);
  }

  /** Opens the menu of a button, or closes it. A click elsewhere, or what moves the button away, closes it too. */
  toggleMenu(key: string, trigger: HTMLElement): void {
    const open = this.state.menu !== key;
    this.closeMenu();
    if (!open) return;
    const outside = (event: Event) => {
      if (!event.composedPath().includes(trigger.parentElement!)) this.closeMenu();
    };
    const events = ['pointerdown', 'focusin', 'scroll', 'resize'];
    for (const name of events) addEventListener(name, outside, true);
    this.forgetMenu = () => { for (const name of events) removeEventListener(name, outside, true); };
    this.update({ menu: key });
  }

  closeMenu(): void {
    this.forgetMenu?.();
    this.forgetMenu = null;
    if (this.state.menu !== null) this.update({ menu: null });
  }

  toggleFigures(): void {
    this.update({ figures: !this.state.figures });
  }

  /** Whether the forms are ours: they need the description of the server. */
  private get writesHere(): boolean {
    return isDescribed(this.config.columns);
  }

  get creates(): (() => void) | null {
    if (!this.can('create')) return null;
    return this.config.onCreate ?? (this.writesHere ? () => this.open({ kind: 'form', row: null }) : null);
  }

  /** Those of FlashAPI have a key that starts with `_`. */
  get actions(): TableAction<T>[] {
    const { texts, config } = this;
    if (this.state.deleted) {
      return [{ key: '_restore', label: texts.restore, onClick: (row) => void this.restore(row) }];
    }
    const actions: TableAction<T>[] = [];
    const edit = config.onEdit ?? (this.writesHere ? (row: T) => this.open({ kind: 'form', row }) : null);
    if (edit && this.can('update')) actions.push({ key: '_edit', label: texts.edit, onClick: edit });
    if (this.can('history')) {
      actions.push({ key: '_history', label: texts.history, onClick: (row) => this.open({ kind: 'history', row }) });
    }
    if (this.can('delete')) {
      actions.push({ key: '_delete', label: texts.delete, variant: 'danger', onClick: (row) => void this.remove(row) });
    }
    return [...actions, ...(config.actions ?? [])];
  }

  /** Whether deleted records can be found again, when the server says so. */
  private get afterDelete(): string | undefined {
    const operations = this.state.description?.operations;
    return operations && (operations.includes('restore') ? this.texts.confirmDeleteTrash : this.texts.confirmDeleteForever);
  }

  open(panel: Panel<T>): void {
    this.remember();
    this.update({ panel });
  }

  async close(): Promise<void> {
    const { texts } = this;
    if (this.unsaved() && !(await this.ask({ title: texts.discard, confirm: texts.discardConfirm }))) return;
    this.dismiss();
  }

  private dismiss(): void {
    this.unsaved = () => false;
    this.update({ panel: null });
    this.giveFocusBack();
  }

  saved(message: string): void {
    this.dismiss();
    this.tell(message);
    void this.fetch(true);
  }

  tell(notice: string): void {
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.update({ notice });
    this.noticeTimer = setTimeout(() => this.update({ notice: null }), 4000);
  }

  private ask(question: Omit<Question, 'answer'>): Promise<boolean> {
    const top = !this.state.panel;
    if (top) this.remember();
    return new Promise((resolve) => this.update({
      question: {
        ...question,
        answer: (yes) => {
          this.update({ question: null });
          if (top) this.giveFocusBack();
          resolve(yes);
        },
      },
    }));
  }

  private remember(): void {
    this.opener = (globalThis.document?.activeElement as HTMLElement | null) ?? null;
  }

  private giveFocusBack(): void {
    const { opener } = this;
    setTimeout(() => { if (opener?.isConnected) opener.focus(); });
  }

  private async remove(row: T): Promise<void> {
    const { texts, config } = this;
    if (config.onDelete) {
      if ((await config.onDelete(row)) === false) return;
    } else if (!config.confirmDelete && !(await this.ask({
      title: texts.confirmDelete, text: this.afterDelete, confirm: texts.delete,
    }))) return;
    if (await this.deleteRow(row)) this.tell(texts.deleted);
  }

  async removeSelected(): Promise<void> {
    const { texts, config } = this;
    if (!config.confirmBulkDelete && !(await this.ask({
      title: texts.confirmBulkDelete(this.state.selectedRows.length),
      text: this.afterDelete, confirm: texts.delete,
    }))) return;
    if (await this.bulkDelete()) this.tell(texts.deleted);
  }

  private async restore(row: T): Promise<void> {
    if (await this.restoreRow(row)) this.tell(this.texts.restored);
  }

  toggleFilters(): void {
    this.update({ filtering: !this.state.filtering });
    for (const column of this.columns) {
      if (column.filterable && column.relation && !this.state.choices[column.key]) void this.findChoices(column, '');
    }
  }

  searchChoices(column: ColumnDef, search: string): void {
    if (this.choiceTimer) clearTimeout(this.choiceTimer);
    this.update({ choices: { ...this.state.choices, [column.key]: { ...this.state.choices[column.key]!, search } } });
    this.choiceTimer = setTimeout(() => this.findChoices(column, search), 300);
  }

  private async findChoices({ key, relation }: ColumnDef, search: string): Promise<void> {
    try {
      const { data, meta } = await resourceOf(this.config.client, relation!.path)
        .list({ page: 0, size: 100, search: search || undefined });
      const before = this.state.choices[key];
      if (before && before.search !== search) return; // something else was typed since
      const options = data.map((row) => ({ value: keyOf(row, relation!.key), label: labelOf(row, undefined, relation!.key) }));
      this.update({ choices: { ...this.state.choices, [key]: { options, more: before?.more || meta.totalPages > 1, search } } });
    } catch (error: any) {
      this.update({ error: error?.message ?? String(error) });
    }
  }

  async exportFile(format: ExportFormat): Promise<void> {
    this.update({ exporting: true, error: null });
    try {
      await this.downloadExport(format);
    } catch (error: any) {
      this.update({ error: error?.message ?? String(error) });
    } finally {
      this.update({ exporting: false });
    }
  }
}
