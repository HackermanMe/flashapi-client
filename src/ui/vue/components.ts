import type { VNodeChild } from 'vue';
import { FormController } from '../form-controller.js';
import { AdminController, ApprovalController, HistoryController, ImportController } from '../panels.js';
import { StatsController } from '../stats.js';
import { TableScreen } from '../table-screen.js';
import type { Ui } from '../views/core.js';
import { formView } from '../views/form.js';
import { adminView, approvalView, historyView, importView } from '../views/panels.js';
import type { AdminProps, ApprovalProps, FormProps, HistoryProps, ImportProps, StatsProps, TableProps } from '../views/props.js';
import { statsView } from '../views/stats.js';
import { tableView } from '../views/table.js';
import { component } from './adapter.js';

export type {
  AdminProps as FlashAdminProps, ApprovalProps as FlashApprovalProps, FormProps as FlashFormProps,
  HistoryProps as FlashHistoryProps, ImportProps as FlashImportProps, StatsProps as FlashStatsProps,
  TableProps as FlashTableProps,
};

type VueComponent<P, S = {}> = new () => { $props: P; $slots: S };

const parts = {} as Ui['parts'];
const COMMON = ['client', 'className', 'lang', 'messages', 'labels', 'controllerRef'];

/**
 * A table of the records of an entity. Without `columns`, it builds itself from what the server says.
 * The slot `cell-price` draws the cells of `price`.
 */
export const FlashTable: VueComponent<TableProps, Record<`cell-${string}`, (cell: { value: any; row: any }) => VNodeChild>> =
  parts.Table = component('FlashTable', (props) => new TableScreen(props), tableView, parts, {
    flags: ['searchable', 'filterable', 'paginated', 'deletable', 'editable', 'creatable', 'exportable', 'importable', 'restorable',
      'auditable', 'bulkActions', 'realtime', 'figures'],
    props: [...COMMON, 'entity', 'columns', 'keyField', 'actions', 'searchDebounceMs', 'pageSize', 'defaultSort', 'filters', 'expand',
      'cells', 'tableClassName', 'emptyMessage', 'onEdit', 'onDelete', 'onCreate', 'onBulkCreate', 'confirmDelete', 'confirmBulkDelete'],
  }) as any;

/** A form that creates a record, or edits the one of `id`. Without `fields`, it builds itself from what the server says. */
export const FlashForm: VueComponent<FormProps> =
  parts.Form = component('FlashForm', (props) => new FormController(props), formView, parts, {
    props: [...COMMON, 'entity', 'fields', 'mode', 'initialData', 'id', 'submitLabel', 'cancelLabel', 'onSuccess', 'onError', 'onCancel'],
  }) as any;

/** Imports a CSV or Excel file: a model to fill, a check that writes nothing, then the import. */
export const FlashImport: VueComponent<ImportProps> =
  parts.Import = component('FlashImport', (props) => new ImportController(props), importView, parts, {
    props: [...COMMON, 'entity', 'onImported'],
  }) as any;

/** Who changed what in a record, and when. */
export const FlashHistory: VueComponent<HistoryProps> =
  parts.History = component('FlashHistory', (props) => new HistoryController(props), historyView, parts, {
    props: [...COMMON, 'entity', 'id'],
  }) as any;

/** How many records there are per group, or what their numbers add up to. */
export const FlashStats: VueComponent<StatsProps> =
  parts.Stats = component('FlashStats', (props) => new StatsController(props), statsView, parts, {
    flags: ['deleted'],
    props: [...COMMON, 'entity', 'groupBy', 'metric', 'filters', 'search', 'size', 'revision'],
  }) as any;

/** The page behind the `approval_url` of an AI agent. */
export const FlashApproval: VueComponent<ApprovalProps> =
  component('FlashApproval', (props) => new ApprovalController(props), approvalView, parts, {
    props: [...COMMON, 'token', 'onApproved'],
  }) as any;

/** The admin panel of everything the signed-in user may manage. */
export const FlashAdmin: VueComponent<AdminProps> =
  component('FlashAdmin', (props) => new AdminController(props), adminView, parts, {
    props: [...COMMON, 'entities', 'entity', 'title', 'tables', 'onEntityChange'],
  }) as any;
