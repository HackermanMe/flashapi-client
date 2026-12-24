import type { AdminConfig, ApprovalConfig, HistoryConfig, ImportConfig } from '../panels.js';
import type { StatsConfig } from '../stats.js';
import type { FormConfig, TableConfig } from '../types.js';

interface Styled {
  className?: string;
}

export interface TableProps<T = any> extends TableConfig<T>, Styled {
  tableClassName?: string;
  /** What to show in the cells of a column: `{ price: (value, row) => ... }` */
  cells?: Record<string, (value: any, row: T) => any>;
  emptyMessage?: string;
}

export interface FormProps<T = any> extends FormConfig<T>, Styled {
  submitLabel?: string;
  cancelLabel?: string;
  onCancel?: () => void;
}

export interface ImportProps extends ImportConfig, Styled {}

export interface HistoryProps extends HistoryConfig, Styled {}

export interface StatsProps extends StatsConfig, Styled {}

export interface ApprovalProps extends ApprovalConfig, Styled {}

/** What is given to the tables of the panel, for all of them or for one: `{ products: { columns: ['name'] } }`. */
export type AdminTableOptions = Partial<Omit<TableProps, 'client' | 'entity' | 'lang' | 'messages' | 'labels' | 'className'>>;

export interface AdminProps extends AdminConfig, Styled {
  title?: string;
  tables?: Record<string, AdminTableOptions>;
}
