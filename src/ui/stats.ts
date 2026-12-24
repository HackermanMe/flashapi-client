import type { EntityDescription, FieldDescription, Filters, StatsMetric, StatsRow } from '../types.js';
import { PanelController, type PanelConfig } from './panels.js';
import type { Messages, TextOptions } from './messages.js';
import { DELETION, dateOf, isAbort, keyOf, labelFor, labelOf, resourceOf } from './values.js';

export interface StatsConfig extends PanelConfig {
  entity: string;
  /** The field that makes the groups, `status` or `createdAt:month`. Given, it is not for the user to choose. */
  groupBy?: string;
  /** `count` or `sum:price`, `avg:price`, `min:price`, `max:price`. Given, it is not for the user to choose. */
  metric?: string;
  filters?: Filters;
  search?: string;
  deleted?: boolean;
  /** The most groups to show. Default: the 12 largest, or the 60 last dates. */
  size?: number;
  /** Reads the figures again when it changes. */
  revision?: number;
}

/** One group, ready to be drawn. */
export interface Figure {
  key: string;
  label: string;
  value: number | null;
}

export interface StatsState {
  description: EntityDescription | null;
  groupBy: string;
  metric: string;
  figures: Figure[];
  /** The records in all. */
  total: number;
  truncated: boolean;
  loading: boolean;
  error: string | null;
}

export interface Choice {
  value: string;
  label: string;
}

const PERIODS = ['month', 'day', 'year'] as const;
type Period = (typeof PERIODS)[number];

const isDate = (field: FieldDescription) => field.format === 'date' || field.format === 'date-time';
const isNumber = (field: FieldDescription) => field.type === 'number' || field.type === 'integer';

/** What makes groups worth looking at comes first: the choices, the relations, yes or no, the dates, then the texts. */
export function groupsOf(entity: EntityDescription, texts: TextOptions, messages: Messages): Choice[] {
  const rank = (field: FieldDescription) => field.enum ? 0 : field.relation ? 1 : field.type === 'boolean' ? 2 : isDate(field) ? 3 : 4;
  return entity.fields
    .filter((field) => field.name !== entity.key && !DELETION.test(field.name) && (field.read || field.relation) && !field.multiline
      && (rank(field) < 4 || (field.type === 'string' && field.read && !field.format)))
    .sort((a, b) => rank(a) - rank(b))
    .flatMap((field) => {
      const label = labelFor(texts, entity.path, field.name);
      return rank(field) === 3
        ? PERIODS.map((period) => ({ value: `${field.name}:${period}`, label: messages.periodOf(label, period) }))
        : [{ value: field.name, label }];
    });
}

export function metricsOf(entity: EntityDescription, texts: TextOptions, messages: Messages): Choice[] {
  const numbers = entity.fields.filter((field) => field.read && isNumber(field) && !field.relation && !field.enum && field.name !== entity.key);
  return [{ value: 'count', label: messages.count }, ...numbers.flatMap((field) => (['sum', 'avg', 'min', 'max'] as const).map((name) => ({
    value: `${name}:${field.name}`, label: messages.metricNames[name]!(labelFor(texts, entity.path, field.name)),
  })))];
}

const two = (value: number) => String(value).padStart(2, '0');
const MOST_PERIODS = 200;

/** The answer has no row for a period without records: a chart without them would hide the gaps. */
export function withGaps(rows: StatsRow[], period: Period): StatsRow[] {
  const dated = rows.filter((row) => row.group !== null && row.group !== undefined);
  if (dated.length < 2) return rows;
  const known = new Map(dated.map((row) => [String(row.group), row]));
  const [year, month = 1, day = 1] = String(dated[0]!.group).split('-').map(Number) as [number, number?, number?];
  const last = String(dated[dated.length - 1]!.group);
  const filled: StatsRow[] = [];
  for (let i = 0; i < MOST_PERIODS; i++) {
    const at = new Date(Date.UTC(year + (period === 'year' ? i : 0), month - 1 + (period === 'month' ? i : 0), day + (period === 'day' ? i : 0)));
    const group = [String(at.getUTCFullYear()).padStart(4, '0'), two(at.getUTCMonth() + 1), two(at.getUTCDate())]
      .slice(0, { year: 1, month: 2, day: 3 }[period]).join('-');
    filled.push(known.get(group) ?? { group, count: 0 });
    if (group === last) return [...filled, ...rows.filter((row) => row.group === null)];
  }
  return rows; // too far apart to draw them all
}

/** `<FlashStats>`: how many records, or what their numbers add up to, per group. */
export class StatsController extends PanelController<StatsConfig, StatsState> {
  private running: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(config: StatsConfig) {
    super(config, {
      description: null, groupBy: config.groupBy ?? '', metric: config.metric ?? 'count', figures: [], total: 0, truncated: false,
      loading: true, error: null,
    });
  }

  protected identity({ entity, groupBy, metric, filters, search, deleted, size, revision }: StatsConfig): unknown {
    return JSON.stringify([entity, groupBy, metric, filters, search, deleted, size, revision]);
  }

  protected override restart(): void {
    const { groupBy, metric } = this.config;
    this.update({ groupBy: groupBy ?? this.state.groupBy, metric: metric ?? this.state.metric });
    // the search changes with every letter
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.mount(), 300);
  }

  override mount(): void {
    void this.read();
  }

  override unmount(): void {
    this.running?.abort();
    if (this.timer) clearTimeout(this.timer);
  }

  /** Drawn as columns, in the order of time. */
  get period(): Period | null {
    return PERIODS.find((period) => this.state.groupBy.endsWith(`:${period}`)) ?? null;
  }

  get groups(): Choice[] {
    return this.state.description ? groupsOf(this.state.description, this.config, this.texts) : [];
  }

  get metrics(): Choice[] {
    return this.state.description ? metricsOf(this.state.description, this.config, this.texts) : [];
  }

  choose(choice: { groupBy?: string; metric?: string }): void {
    this.update(choice);
    this.mount();
  }

  private async read(): Promise<void> {
    this.running?.abort();
    const running = this.running = new AbortController();
    const { client, entity, filters, search, deleted, size } = this.config;
    this.update({ loading: true, error: null });
    try {
      const description = (await client.describe())?.find((one) => one.path === entity) ?? null;
      if (running.signal.aborted) return;
      if (!description && !this.config.groupBy) throw new Error(this.texts.notDescribed);
      // another entity may not have the field that was chosen for the one before
      const has = (choices: Choice[], value: string) => choices.some((choice) => choice.value === value);
      if (description !== this.state.description) {
        this.update({ description });
        const { groupBy, metric } = this.state;
        if (!this.config.groupBy && !has(this.groups, groupBy)) this.update({ groupBy: this.groups[0]?.value ?? '' });
        if (!this.config.metric && !has(this.metrics, metric)) this.update({ metric: 'count' });
      }
      const { groupBy, metric } = this.state;
      const { period } = this;
      const { data, meta } = await resourceOf(client, entity).stats({
        groupBy: groupBy || undefined, metrics: metric === 'count' ? undefined : metric as StatsMetric, size: size ?? (period ? 60 : 12),
        sort: period || metric === 'count' ? undefined : `${metric},desc`,
        filters, search: search || undefined, ...(deleted && { deleted }),
      }, running.signal);
      const rows = period ? withGaps(data, period) : data;
      const names = await this.names(description, rows);
      if (running.signal.aborted) return;
      const [name, field] = metric.split(':') as [string, string?];
      this.update({
        loading: false, total: meta.total, truncated: meta.truncated,
        figures: rows.map((row) => ({
          key: String(row.group),
          label: this.labelOf(row.group, names, description),
          value: field ? (row as any)[name]?.[field] ?? null : row.count,
        })),
      });
    } catch (error: any) {
      if (isAbort(error) || running.signal.aborted) return;
      this.update({ loading: false, figures: [], error: error?.message ?? String(error) });
    }
  }

  /** The groups of a relation are keys: people know the names. */
  private async names(description: EntityDescription | null, rows: StatsRow[]): Promise<Map<string, string>> {
    const relation = description?.fields.find((field) => field.name === this.state.groupBy)?.relation;
    const keys = rows.map((row) => row.group).filter((key): key is string | number => key !== null && key !== undefined);
    if (!relation || keys.length === 0) return new Map();
    try {
      const { data } = await resourceOf(this.config.client, relation.path)
        .list({ size: 100, filters: { [relation.key]: { in: keys } } as Filters });
      return new Map(data.map((row) => [String(keyOf(row, relation.key)), labelOf(row, undefined, relation.key)]));
    } catch {
      return new Map(); // the user may not read them: the keys are still right
    }
  }

  private labelOf(group: StatsRow['group'], names: Map<string, string>, description: EntityDescription | null): string {
    const { texts, period, config: { lang } } = this;
    if (group === undefined) return texts.all;
    if (group === null || group === '') return texts.noValue;
    if (typeof group === 'boolean' || description?.fields.some((field) => field.name === this.state.groupBy && field.type === 'boolean')) {
      return group === true || group === 'true' || group === 1 ? texts.yes : texts.no;
    }
    if (!period) return names.get(String(group)) ?? String(group);
    if (period === 'year') return String(group);
    const date = dateOf(period === 'month' ? `${group}-01` : group);
    if (isNaN(date.getTime())) return String(group);
    return date.toLocaleDateString(lang, { year: 'numeric', month: 'short', ...(period === 'day' && { day: 'numeric' }) });
  }
}
