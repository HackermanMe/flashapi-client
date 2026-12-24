import type { ReactElement } from 'react';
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

const parts = {} as Ui['parts'];

/** A table of the records of an entity. Without `columns`, it builds itself from what the server says. */
export const FlashTable: <T = any>(props: TableProps<T>) => ReactElement =
  parts.Table = component('FlashTable', (props) => new TableScreen(props), tableView, parts);

/** A form that creates a record, or edits the one of `id`. Without `fields`, it builds itself from what the server says. */
export const FlashForm: <T = any>(props: FormProps<T>) => ReactElement =
  parts.Form = component('FlashForm', (props) => new FormController(props), formView, parts);

/** Imports a CSV or Excel file: a model to fill, a check that writes nothing, then the import. */
export const FlashImport: (props: ImportProps) => ReactElement =
  parts.Import = component('FlashImport', (props) => new ImportController(props), importView, parts);

/** Who changed what in a record, and when. */
export const FlashHistory: (props: HistoryProps) => ReactElement =
  parts.History = component('FlashHistory', (props) => new HistoryController(props), historyView, parts);

/** How many records there are per group, or what their numbers add up to. */
export const FlashStats: (props: StatsProps) => ReactElement =
  parts.Stats = component('FlashStats', (props) => new StatsController(props), statsView, parts);

/** The page behind the `approval_url` of an AI agent. */
export const FlashApproval: (props: ApprovalProps) => ReactElement =
  component('FlashApproval', (props) => new ApprovalController(props), approvalView, parts);

/** The admin panel of everything the signed-in user may manage. */
export const FlashAdmin: (props: AdminProps) => ReactElement =
  component('FlashAdmin', (props) => new AdminController(props), adminView, parts);
