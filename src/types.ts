// ─── Auth ───────────────────────────────────────────────────────────────────

/** A token, or a function that gives the current one: it is asked again for each request and each connection. */
export type TokenSource = string | (() => string | null | undefined | Promise<string | null | undefined>);

export type AuthConfig =
  | { type: 'bearer'; token: TokenSource }
  | { type: 'header'; name: string; value: string }
  | { type: 'custom'; interceptor: (headers: Headers) => Headers | Promise<Headers> };

// ─── Client Config ──────────────────────────────────────────────────────────

export interface FlashClientConfig {
  baseUrl: string;
  auth?: AuthConfig;
  /**
   * Called on a 401, to renew the token: answer true and the request is sent again, once. Requests refused at the
   * same time share one call. Use `fetch` in it, not this client.
   */
  onUnauthorized?: () => boolean | Promise<boolean>;
  timeout?: number;
  retries?: number;
  debug?: boolean;
  /** End every URL with a slash (`/api/products/`). Django needs it, Spring, FastAPI and Flask do not. Default: false. */
  trailingSlash?: boolean;
  logger?: (message: string, context?: Record<string, unknown>) => void;
  webSocketConstructor?: new (url: string) => WebSocket;
}

// ─── List/Query Options ─────────────────────────────────────────────────────

export type FilterOperator = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' |
  'contains' | 'startswith' | 'endswith' | 'isnull' | 'in';

export type FilterValue = string | number | boolean | null | (string | number)[];

export type FieldFilters = Partial<Record<FilterOperator, FilterValue>>;

/** With the names of the fields, a typo does not compile. A dot reaches a relation: `category.id` (Spring). */
export type Filters<F extends string = string> = string extends F
  ? Record<string, FieldFilters>
  : { [K in F | `${string}.${string}`]?: FieldFilters };

export interface ListOptions<F extends string = string> {
  page?: number;
  size?: number;
  sort?: string;
  search?: string;
  filters?: Filters<F>;
  expand?: string | string[];
  deleted?: boolean;
  fields?: string | string[];  // Field selection: ?fields=id,name,price
  idempotencyKey?: string;     // Idempotency-Key header (UUID)
}

export interface GetOptions {
  expand?: string | string[];
  fields?: string | string[];  // Field selection
}

export interface ExportOptions<F extends string = string> {
  format: 'csv' | 'xlsx' | 'pdf';
  filters?: Filters<F>;
  sort?: string;
  /** The search of the list: the file then holds what it shows. */
  search?: string;
  /** Columns to export, in that order. */
  fields?: string | string[];
  /** A large export may run in the background (Spring): milliseconds between two looks at it. Default 1000. */
  pollInterval?: number;
  /** ...and how long to wait for it, in milliseconds. Default 300000. */
  maxWait?: number;
}

export type StatsFunction = 'sum' | 'avg' | 'min' | 'max';

/** `sum:price`, `avg:price` */
export type StatsMetric<F extends string = string> = `${StatsFunction}:${F}`;

/** What to count: the records `list` would find with the same filters and the same search. */
export interface StatsOptions<F extends string = string> {
  /** A field, or a date cut with `:day`, `:month` or `:year`. Without it, one row covers everything. */
  groupBy?: F | `${F}:${'day' | 'month' | 'year'}`;
  /** Besides the count, which is always there. */
  metrics?: StatsMetric<F> | StatsMetric<F>[];
  /** `count`, `group` or a metric, then `,asc` or `,desc`. Default: the largest groups first, dates in order. */
  sort?: string;
  /** The most groups to receive. Default 100, at most 1000. */
  size?: number;
  /** Written so that a resource with generated types is still accepted where a plain one is. */
  filters?: { [K in keyof Filters<F>]?: FieldFilters };
  search?: string;
  deleted?: boolean;
}

/** Options of a write: the key makes a repeated request count once. */
export interface WriteOptions {
  idempotencyKey?: string;
}

export type ImportMode = 'all' | 'partial';

export interface ImportOptions extends WriteOptions {
  /** Check every row and write nothing. */
  dryRun?: boolean;
  /** `all` (default): one bad row refuses the whole file. `partial`: keep the valid rows. */
  mode?: ImportMode;
  /** Name sent with the file, for a Blob that has none. */
  fileName?: string;
}

export interface ImportRowError {
  /** Row of the spreadsheet, the header being row 1. */
  row: number;
  column?: string;
  code: string;
  message: string;
}

export interface ImportReport {
  dryRun: boolean;
  total: number;
  imported: number;
  errors: ImportRowError[];
}

// ─── Response Envelopes ─────────────────────────────────────────────────────

export interface ListMeta {
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface ListResponse<T> {
  data: T[];
  meta: ListMeta;
}

export interface StatsRow {
  /** Not there without `groupBy`. Null for the records that have no value. */
  group?: string | number | boolean | null;
  count: number;
  /** By field: `row.sum?.price`. Null when no record has a value. */
  sum?: Record<string, number | null>;
  avg?: Record<string, number | null>;
  min?: Record<string, number | null>;
  max?: Record<string, number | null>;
}

export interface StatsResponse {
  data: StatsRow[];
  /** `total`: the records in all. `truncated`: there are more groups than `size`. */
  meta: { total: number; truncated: boolean };
}

export interface ItemResponse<T> {
  data: T;
}

export interface BulkMeta {
  total: number;
  succeeded: number;
  failed: number;
}

export interface BulkError {
  /** Position in what was sent. */
  index: number;
  code: string;
  message: string;
  details?: FieldProblem[];
}

export interface BulkResponse<T> {
  data: T[];
  meta: BulkMeta;
  /** Why some of them failed. */
  errors?: BulkError[];
}

// ─── Description of the entities ────────────────────────────────────────────

export type EntityOperation = 'list' | 'read' | 'create' | 'update' | 'delete' | 'restore' | 'history' |
  'export' | 'stats' | 'import' | 'bulk' | 'realtime';

export interface FieldDescription {
  name: string;
  /** `string`, `integer`, `number`, `boolean`, `array`, `object`, or several of them */
  type?: string | string[];
  /** `date`, `date-time`, `time`, `email`, `uuid`... */
  format?: string;
  nullable?: boolean;
  enum?: (string | number)[];
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  pattern?: string;
  multiline?: boolean;
  /** A date that is a moment in time: it goes with its zone. */
  zoned?: boolean;
  /** Present in the answers. */
  read: boolean;
  create: boolean;
  update: boolean;
  required: boolean;
  /** The field holds the key of a record of `path`, that `?expand=` includes in the answers. */
  relation?: { path: string; key: string; expand?: string };
}

/** What the caller may do with an entity. */
export interface EntityDescription {
  path: string;
  name: string;
  key: string;
  operations: EntityOperation[];
  fields: FieldDescription[];
}

// ─── Audit ──────────────────────────────────────────────────────────────────

export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE' | 'RESTORE';

export interface AuditEntry {
  action: AuditAction;
  entityType: string;
  entityId: string;
  timestamp: string;
  performedBy: string;
  /** Python backends: one entry per write, with the fields that changed. */
  changes?: Record<string, { from: unknown; to: unknown }> | null;
  /** `mcp: <client>` when an AI agent made the change for `performedBy`. */
  via?: string;
  /** Spring backends with `trackFields`: one entry per changed field. */
  field?: string | null;
  oldValue?: unknown;
  newValue?: unknown;
}

export interface AuditResponse {
  data: AuditEntry[];
}

// ─── Generated types ────────────────────────────────────────────────────────

/** What `flashapi-types` writes for each entity. */
export interface EntityTypes {
  record: unknown;
  create: unknown;
  update: unknown;
  filters: string;
}

// ─── AI agents ──────────────────────────────────────────────────────────────

/** What an AI agent asked to do and a person has not confirmed yet. */
export interface PendingApproval {
  /** `delete_product` */
  tool: string;
  arguments: Record<string, unknown>;
  /** The user the agent works for, empty for a visitor. */
  requestedBy: string;
  /** What the agent says it is. */
  client: string;
  /** Unix time, in seconds. */
  expiresAt: number;
}

// ─── WebSocket ──────────────────────────────────────────────────────────────

export type FlashEventType = 'ENTITY_CREATED' | 'ENTITY_UPDATED' | 'ENTITY_DELETED' | 'ENTITY_RESTORED';

export interface FlashEvent<T = unknown> {
  type: FlashEventType;
  /** Name of the class: `Product` */
  entity: string;
  /** Path of the entity: `products` (spring-flashapi 6, python-flashapi 0.6) */
  path?: string;
  data: T;
  timestamp: string;
}

export type EventCallback<T = unknown> = (event: FlashEvent<T>) => void;

export type Unsubscribe = () => void;

// ─── Errors ─────────────────────────────────────────────────────────────────

export interface FieldProblem {
  field: string;
  message: string;
}

/** What every FlashAPI backend answers when it refuses (RFC 9457, `application/problem+json`). */
export interface ProblemDocument {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  code: string;
  correlationId?: string;
  details?: FieldProblem[];
  /** Same text as `detail`, kept for clients written before the problem documents. */
  error?: string;
}

/** @deprecated Use ProblemDocument. */
export type ErrorResponseBody = ProblemDocument;

// ─── Rate Limit ─────────────────────────────────────────────────────────────

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  reset: number;
}

// ─── HTTP Layer ─────────────────────────────────────────────────────────────

export interface RequestConfig {
  method: string;
  path: string;
  /** A `Location` the server sent, resolved against the base URL (same origin only). Replaces `path`. */
  location?: string;
  body?: unknown;
  params?: Record<string, string>;
  signal?: AbortSignal;
  timeout?: number;
  responseType?: 'json' | 'blob';
  idempotencyKey?: string;
  /** Statuses besides 2xx whose body is returned instead of thrown (an import report answers 422). */
  okStatuses?: number[];
}

export interface HttpResponse<T = unknown> {
  data: T;
  status: number;
  headers: Headers;
  rateLimit: RateLimitInfo | null;
}
