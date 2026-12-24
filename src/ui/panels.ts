import type { FlashClient } from '../client.js';
import type { AuditEntry, EntityDescription, ImportReport, PendingApproval } from '../types.js';
import { messagesOf, type Messages, type TextOptions } from './messages.js';
import { Store } from './store.js';
import { saveFile } from './table-controller.js';
import { resourceOf } from './values.js';

export interface PanelConfig extends TextOptions {
  client: FlashClient<any>;
}

/** What the import, the history, the approval and the admin panel share. */
export abstract class PanelController<C extends PanelConfig, S extends object> extends Store<S, C> {
  protected attempt = 0;

  constructor(config: C, state: S) {
    super(state, config);
  }

  get texts(): Messages {
    return messagesOf(this.config);
  }

  /** What makes it start again when it changes. */
  protected abstract identity(config: C): unknown;

  protected override changed(config: C, before: C): void {
    if (this.identity(config) !== this.identity(before) || config.client !== before.client) this.restart();
  }

  protected restart(): void {
    this.mount();
  }

  override unmount(): void {
    this.attempt++;
  }

  /** Runs the last thing asked, and forgets the answers of the ones before. */
  protected async run<R>(action: () => Promise<R>, done: (result: R) => void, failed: (message: string) => void): Promise<void> {
    const attempt = ++this.attempt;
    try {
      const result = await action();
      if (attempt === this.attempt) done(result);
    } catch (error: any) {
      if (attempt === this.attempt) failed(error?.message ?? String(error));
    }
  }
}

// ─── Import ─────────────────────────────────────────────────────────────────

export interface ImportConfig extends PanelConfig {
  entity: string;
  onImported?: (report: ImportReport) => void;
}

export interface ImportState {
  file: File | null;
  /** `checked`: the file was read and nothing is written yet. */
  step: 'choose' | 'checking' | 'checked' | 'importing' | 'done';
  report: ImportReport | null;
  /** Import the valid rows even if others are not. */
  partial: boolean;
  error: string | null;
}

export class ImportController extends PanelController<ImportConfig, ImportState> {
  constructor(config: ImportConfig) {
    super(config, { file: null, step: 'choose', report: null, partial: false, error: null });
  }

  protected identity(config: ImportConfig): unknown {
    return config.entity;
  }

  protected override restart(): void {
    this.reset();
  }

  // StrictMode of React leaves and comes back at once: a file chosen in between must not be forgotten
  override unmount(): void {}

  /** Rows the server would refuse. */
  get refused(): number {
    return new Set(this.state.report?.errors.map((error) => error.row)).size;
  }

  get valid(): number {
    return (this.state.report?.total ?? 0) - this.refused;
  }

  reset(): void {
    this.attempt++;
    this.update({ file: null, step: 'choose', report: null, partial: false, error: null });
  }

  /** Has the server read the file, without writing anything. */
  async check(file: File): Promise<void> {
    this.update({ file, step: 'checking', report: null, partial: false, error: null });
    await this.run(() => resourceOf(this.config.client, this.config.entity).import(file, { dryRun: true }),
      (report) => this.update({ step: 'checked', report }),
      (error) => this.update({ step: 'choose', error }));
  }

  setPartial(partial: boolean): void {
    this.update({ partial });
  }

  async confirm(): Promise<void> {
    const { file, partial, step } = this.state;
    if (!file || step !== 'checked') return;
    this.update({ step: 'importing', error: null });
    await this.run(
      () => resourceOf(this.config.client, this.config.entity).import(file, { mode: partial ? 'partial' : 'all' }),
      (report) => {
        // the table changed since the check: nothing was written, show what is wrong now
        if (report.imported === 0 && report.errors.length > 0) return this.update({ step: 'checked', report });
        this.update({ step: 'done', report });
        this.config.onImported?.(report);
      },
      (error) => this.update({ step: 'checked', error }));
  }

  async template(format: 'csv' | 'xlsx'): Promise<void> {
    await this.run(() => resourceOf(this.config.client, this.config.entity).importTemplate(format),
      (file) => saveFile(file, `${this.config.entity}-template.${format}`),
      (error) => this.update({ error }));
  }
}

// ─── History ────────────────────────────────────────────────────────────────

export interface HistoryConfig extends PanelConfig {
  entity: string;
  id: string | number;
}

/** One write, with every field it changed. */
export interface HistoryItem {
  action: string;
  at: string;
  by: string;
  /** The AI agent that did it, when one did. */
  agent: string | null;
  changes: { field: string; from: unknown; to: unknown }[];
}

export interface HistoryState {
  items: HistoryItem[];
  loading: boolean;
  error: string | null;
}

/** Spring sends an entry per field, the Python servers an entry per write: here, always one per write. */
export function groupHistory(entries: AuditEntry[]): HistoryItem[] {
  const items: HistoryItem[] = [];
  for (const entry of entries) {
    const changes = entry.field
      ? [{ field: entry.field, from: entry.oldValue, to: entry.newValue }]
      : Object.entries(entry.changes ?? {}).map(([field, change]) => ({ field, from: change?.from, to: change?.to }));
    const last = items[items.length - 1];
    const same = last && entry.field && last.action === entry.action && last.by === entry.performedBy
      && Math.abs(Date.parse(last.at) - Date.parse(entry.timestamp)) < 1000
      && !last.changes.some((change) => change.field === entry.field);
    if (same) last.changes.push(...changes);
    else items.push({
      action: entry.action, at: entry.timestamp, by: entry.performedBy, agent: entry.via?.replace(/^mcp:\s*/, '') || null, changes,
    });
  }
  return items;
}

export class HistoryController extends PanelController<HistoryConfig, HistoryState> {
  constructor(config: HistoryConfig) {
    super(config, { items: [], loading: true, error: null });
  }

  protected identity(config: HistoryConfig): unknown {
    return `${config.entity}/${config.id}`;
  }

  override mount(): void {
    this.update({ loading: true, error: null });
    void this.run(() => resourceOf(this.config.client, this.config.entity).history(this.config.id),
      ({ data }) => this.update({ items: groupHistory(data), loading: false }),
      (error) => this.update({ error, loading: false }));
  }
}

// ─── Approval of what an AI agent asks ──────────────────────────────────────

export interface ApprovalConfig extends PanelConfig {
  /** Default: the `token` of the address of the page. */
  token?: string;
  onApproved?: (result: Record<string, unknown>) => void;
}

export interface ApprovalState {
  asked: PendingApproval | null;
  step: 'loading' | 'asking' | 'approving' | 'done' | 'failed';
  error: string | null;
}

export class ApprovalController extends PanelController<ApprovalConfig, ApprovalState> {
  constructor(config: ApprovalConfig) {
    super(config, { asked: null, step: 'loading', error: null });
  }

  protected identity(config: ApprovalConfig): unknown {
    return config.token;
  }

  private get token(): string | null {
    return this.config.token ?? new URLSearchParams(globalThis.location?.search).get('token');
  }

  override mount(): void {
    const { token } = this;
    if (!token) return this.update({ asked: null, step: 'failed', error: this.texts.approvalNoToken });
    this.update({ asked: null, step: 'loading', error: null });
    void this.run(() => this.config.client.approvals.get(token),
      (asked) => this.update({ asked, step: 'asking' }),
      (error) => this.update({ step: 'failed', error }));
  }

  async approve(): Promise<void> {
    const { token } = this;
    if (!token || this.state.step !== 'asking') return;
    this.update({ step: 'approving', error: null });
    await this.run(() => this.config.client.approvals.approve(token),
      (result) => {
        this.update({ step: 'done' });
        this.config.onApproved?.(result);
      },
      (error) => this.update({ step: 'asking', error }));
  }
}

// ─── Admin panel ────────────────────────────────────────────────────────────

export interface AdminConfig extends PanelConfig {
  /** The entities to show, in that order. Default: all those the user may list. */
  entities?: string[];
  /** The one shown first, or shown now when it changes: yours to read from the address of the page. */
  entity?: string;
  onEntityChange?: (entity: string) => void;
}

export interface AdminState {
  entities: EntityDescription[];
  current: string | null;
  loading: boolean;
  error: string | null;
}

export class AdminController extends PanelController<AdminConfig, AdminState> {
  constructor(config: AdminConfig) {
    super(config, { entities: [], current: config.entity ?? null, loading: true, error: null });
  }

  protected identity(config: AdminConfig): unknown {
    return config.entities?.join();
  }

  protected override changed(config: AdminConfig, before: AdminConfig): void {
    if (config.entity !== undefined && config.entity !== before.entity) this.update({ current: config.entity });
    super.changed(config, before);
  }

  override mount(): void {
    this.update({ loading: true, error: null });
    // asked again each time it opens: someone else may have signed in
    void this.run(() => this.config.client.describe({ fresh: true }),
      (all) => {
        if (!all) return this.update({ loading: false, error: this.texts.notDescribed });
        const listed = all.filter((entity) => entity.operations.includes('list'));
        const entities = this.config.entities
          ? this.config.entities.flatMap((path) => listed.filter((entity) => entity.path === path)) : listed;
        const current = entities.some((entity) => entity.path === this.state.current)
          ? this.state.current : entities[0]?.path ?? null;
        this.update({ entities, current, loading: false });
      },
      (error) => this.update({ loading: false, error }));
  }

  show(entity: string): void {
    if (entity === this.state.current) return;
    this.update({ current: entity });
    this.config.onEntityChange?.(entity);
  }
}
