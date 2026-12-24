import type { FlashClient } from '../client.js';
import type { EntityDescription, FieldDescription, Filters } from '../types.js';
import type { TextOptions } from './messages.js';
export type { Filters } from '../types.js';
export type { Language, Messages, TextOptions } from './messages.js';

// ─── Table ──────────────────────────────────────────────────────────────────

export type ColumnType = 'text' | 'number' | 'date' | 'datetime' | 'boolean' | 'badge' | 'relation' | 'json';

export type SortDirection = 'asc' | 'desc';

export interface ColumnDef<T = any> {
  key: keyof T & string;
  label: string;
  type?: ColumnType;
  sortable?: boolean;
  /** Offers a filter on this column. */
  filterable?: boolean;
  /** Name the server filters on, when it is not the key: `category.id` */
  filterKey?: string;
  /** Values to choose from in the filter. */
  options?: SelectOption[];
  relation?: FieldDescription['relation'];
  zoned?: boolean;
  /** Date of the deletion: only shown among the deleted records. */
  deletion?: boolean;
  render?: (value: any, row: T) => any;
  width?: string;
}

/** A column the server describes, named, or named and changed: `['name', { key: 'price', label: 'Prix' }]`. */
export type ColumnInput<T = any> = (keyof T & string) | (Omit<ColumnDef<T>, 'label'> & { label?: string });

export interface TableAction<T = any> {
  key: string;
  label: string;
  icon?: string;
  variant?: 'default' | 'danger';
  onClick: (row: T) => void;
  visible?: (row: T) => boolean;
}

/**
 * Without `columns`, or with columns only named, the server says what they are and what the user may do: every
 * feature is on unless you set it to false. With full columns, every feature is off unless you set it to true.
 */
export interface TableConfig<T = any> extends TextOptions {
  client: FlashClient<any>;
  entity: string;
  columns?: ColumnInput<T>[];
  /** Name of the key of the records. Default: what the server says, or `id`, or `tracking_id`. */
  keyField?: string;
  actions?: TableAction<T>[];
  searchable?: boolean;
  searchDebounceMs?: number;
  filterable?: boolean;
  paginated?: boolean;
  pageSize?: number;
  defaultSort?: { key: string; direction: SortDirection };
  filters?: Filters;
  expand?: string | string[];
  deletable?: boolean;
  editable?: boolean;
  creatable?: boolean;
  exportable?: boolean;
  importable?: boolean;
  /** Shows the deleted records, and restores them. */
  restorable?: boolean;
  /** Shows the changes of a record. */
  auditable?: boolean;
  bulkActions?: boolean;
  /** Shows how many records there are per group, and what their numbers add up to. */
  figures?: boolean;
  /** Follows the writes of the others through the WebSocket. */
  realtime?: boolean;
  onEdit?: (row: T) => void;
  onDelete?: (row: T) => boolean | void | Promise<boolean | void>;
  onCreate?: () => void;
  onBulkCreate?: () => void;
  confirmDelete?: (row: T) => boolean | Promise<boolean>;
  confirmBulkDelete?: (count: number) => boolean | Promise<boolean>;
}

export interface TableState<T = any> {
  data: T[];
  loading: boolean;
  error: string | null;
  page: number;
  pageSize: number;
  totalElements: number;
  totalPages: number;
  search: string;
  sort: { key: string; direction: SortDirection } | null;
  filters: Filters;
  selectedRows: T[];
  /** What the server says of the entity, when it was asked. */
  description: EntityDescription | null;
  /** The deleted records are shown. */
  deleted: boolean;
  /** A write is running. */
  saving: boolean;
  /** The real-time connection is open. */
  connected: boolean;
}

// ─── Form ───────────────────────────────────────────────────────────────────

export type FieldType = 'text' | 'number' | 'email' | 'password' | 'date' | 'time' |
  'datetime' | 'textarea' | 'select' | 'checkbox' | 'relation' | 'json';

export interface SelectOption {
  value: string | number;
  label: string;
}

export interface FieldDef<T = any> {
  key: keyof T & string;
  label: string;
  type?: FieldType;
  required?: boolean;
  placeholder?: string;
  /** Shown under the input. */
  help?: string;
  disabled?: boolean;
  options?: SelectOption[];
  /** For a `relation`: path of the entity to choose in. */
  entity?: string;
  /** For a `relation`: the field to show. Default: its name, its title, its label... */
  display?: string;
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  /** Refuses a number with decimals. */
  whole?: boolean;
  /** Empty means null. */
  nullable?: boolean;
  /** The server never sends it back (a password): empty means unchanged. */
  writeOnly?: boolean;
  /** The date is a moment in time, sent with its zone. */
  zoned?: boolean;
  relation?: FieldDescription['relation'];
  defaultValue?: any;
}

/** A field the server describes, named, or named and changed: `['name', { key: 'price', label: 'Prix' }]`. */
export type FieldInput<T = any> = (keyof T & string) | (Omit<FieldDef<T>, 'label'> & { label?: string });

export type FormMode = 'create' | 'edit';

/** Without `fields`, or with fields only named, the server says what they are. */
export interface FormConfig<T = any> extends TextOptions {
  client: FlashClient<any>;
  entity: string;
  fields?: FieldInput<T>[];
  mode?: FormMode;
  /** The record to edit. Without it, an `id` is enough: the form asks the server for the record. */
  initialData?: Partial<T>;
  id?: string | number;
  onSuccess?: (data: T) => void;
  onError?: (error: Error) => void;
  submitLabel?: string;
}

export interface RelationState {
  options: SelectOption[];
  /** The server has more: search in them. */
  more: boolean;
  search: string;
}

export interface FormState<T = any> {
  values: Partial<T>;
  errors: Partial<Record<keyof T & string, string>>;
  /** What the server refused, when it is not about one field. */
  error: string | null;
  loading: boolean;
  submitting: boolean;
  fields: FieldDef<T>[];
  relations: Record<string, RelationState>;
}
