import type { AdminController, ApprovalController, HistoryController, ImportController } from '../panels.js';
import { entityLabel, labelFor } from '../values.js';
import { classes, errorBox, icon, type Node, type Ui } from './core.js';
import type { AdminProps, ApprovalProps, HistoryProps, ImportProps } from './props.js';

const ROWS_SHOWN = 100;

export function importView({ h, id }: Ui, importer: ImportController, props: ImportProps): Node {
  const { texts } = importer;
  const { step, report, file, partial, error } = importer.getState();
  const { refused, valid } = importer;
  const busy = step === 'checking' || step === 'importing';
  const rows = partial || refused === 0 ? valid : 0;

  return h('div', { class: classes('flash-import', props.className) },
    h('p', { class: 'flash-text' }, texts.importHelp),
    h('div', { class: 'flash-import-template' },
      (['csv', 'xlsx'] as const).map((format) => h('button', {
        key: format, type: 'button', class: 'flash-btn', disabled: busy, onClick: () => importer.template(format),
      }, icon(h, 'download'), `${texts.template} ${format === 'csv' ? 'CSV' : 'Excel'}`))),
    h('label', {
      for: `${id}-file`, class: 'flash-import-pick',
      onDragover: (event: DragEvent) => {
        event.preventDefault();
        (event.currentTarget as HTMLElement).dataset['over'] = 'true';
      },
      onDragleave: (event: DragEvent) => {
        const zone = event.currentTarget as HTMLElement;
        if (!zone.contains(event.relatedTarget as HTMLElement | null)) delete zone.dataset['over'];
      },
      onDrop: (event: DragEvent) => {
        event.preventDefault(); // the browser would leave the page to open the file
        delete (event.currentTarget as HTMLElement).dataset['over'];
        const dropped = event.dataTransfer?.files[0];
        if (dropped && !busy) void importer.check(dropped);
      },
    },
      icon(h, file ? 'file' : 'upload'),
      h('strong', { class: 'flash-import-name' }, file ? file.name : texts.chooseFile),
      h('span', null, file ? texts.chooseOther : texts.dropFile), h('input', {
        id: `${id}-file`, type: 'file', accept: '.csv,.xlsx', class: 'flash-hidden', disabled: busy,
        onChange: (event: any) => {
          const chosen: File | undefined = event.target.files?.[0];
          event.target.value = ''; // the same file, corrected, can be chosen again
          if (chosen) void importer.check(chosen);
        },
      })),
    h('p', { class: 'flash-notice', role: 'status' }, step === 'checking' ? texts.checking : step === 'importing' ? texts.saving
      : step === 'done' ? texts.importDone(report!.imported) : step === 'checked' ? texts.importReady(valid) : null),
    errorBox(h, error),
    report && refused > 0 && h('div', null,
      h('p', { class: 'flash-import-refused' }, texts.importErrors(refused)),
      h('div', { class: 'flash-table-wrapper', tabindex: 0, role: 'region', 'aria-label': texts.importErrors(refused) },
        h('table', { class: 'flash-table' },
          h('thead', null, h('tr', null, [texts.row, texts.column, texts.problem].map((name) => h('th', { key: name, scope: 'col' }, name)))),
          h('tbody', null, report.errors.slice(0, ROWS_SHOWN).map((problem, index) => h('tr', { key: index },
            h('td', { class: 'flash-table-short' }, problem.row), h('td', null, problem.column ?? ''), h('td', null, problem.message)))))),
      step === 'checked' && valid > 0 && h('label', { class: 'flash-import-partial' },
        h('input', { type: 'checkbox', checked: partial, onChange: (event: any) => importer.setPartial(event.target.checked) }),
        texts.importValid)),
    (step === 'checked' || step === 'importing') && h('div', { class: 'flash-form-actions' },
      h('button', { type: 'button', class: 'flash-form-submit', disabled: busy || rows === 0, onClick: () => importer.confirm() },
        texts.importRows(rows || valid)),
      h('button', { type: 'button', class: 'flash-form-cancel', disabled: busy, onClick: () => importer.reset() }, texts.cancel)),
  );
}

const when = (moment: string | number, lang?: string) =>
  new Date(moment).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' });

export function historyView({ h }: Ui, history: HistoryController, props: HistoryProps): Node {
  const { texts } = history;
  const { items, loading, error } = history.getState();
  const show = (value: unknown): Node => value === null || value === undefined || value === ''
    ? h('span', { class: 'flash-table-none' }, texts.nothing)
    : typeof value === 'object' ? JSON.stringify(value) : String(value);

  return h('div', { class: classes('flash-history', props.className), 'aria-busy': loading ? 'true' : 'false' },
    errorBox(h, error, { label: texts.retry, onClick: () => history.mount() }),
    loading && items.length === 0 && h('p', { class: 'flash-text', role: 'status' }, texts.loading),
    !loading && !error && items.length === 0 && h('p', { class: 'flash-text' }, texts.historyEmpty),
    items.length > 0 && h('ol', { class: 'flash-history-list' }, items.map((item, index) => h('li', { key: index },
      h('p', { class: 'flash-history-head' },
        h('strong', null, texts.actionNames[item.action] ?? item.action), ' ', item.by && texts.by(item.by),
        h('time', { datetime: item.at }, when(item.at, props.lang))),
      item.agent && h('p', { class: 'flash-history-agent' }, icon(h, 'agent'), texts.via(item.agent)),
      item.changes.length > 0 && h('dl', { class: 'flash-history-changes' }, item.changes.map((change) => h('div', { key: change.field },
        h('dt', null, labelFor(props, props.entity, change.field)),
        h('dd', null, h('del', null, show(change.from)), h('span', { 'aria-hidden': 'true' }, icon(h, 'right')), h('ins', null, show(change.to)))))),
    ))),
  );
}

export function approvalView({ h, id }: Ui, approval: ApprovalController, props: ApprovalProps): Node {
  const { texts } = approval;
  const { asked, step, error } = approval.getState();

  return h('section', { class: classes('flash-approval', props.className), 'aria-labelledby': `${id}-title`, 'aria-busy': step === 'loading' ? 'true' : 'false' },
    h('h2', { id: `${id}-title`, class: 'flash-dialog-title' }, texts.approvalTitle),
    step === 'loading' && h('p', { class: 'flash-text', role: 'status' }, texts.loading),
    asked && h('p', null, texts.approvalAsk(asked.client, asked.tool)),
    asked && h('dl', { class: 'flash-approval-arguments' }, Object.entries(asked.arguments).map(([name, value]) => h('div', { key: name },
      h('dt', null, name), h('dd', null, typeof value === 'object' ? JSON.stringify(value) : String(value))))),
    asked && h('p', { class: 'flash-text' },
      [asked.requestedBy && texts.approvalFor(asked.requestedBy), texts.approvalUntil(when(asked.expiresAt * 1000, props.lang))].filter(Boolean).join('. ')),
    errorBox(h, error),
    step === 'done' && h('p', { class: 'flash-notice', role: 'status' }, icon(h, 'check'), h('span', null, texts.approved)),
    (step === 'asking' || step === 'approving') && h('footer', { class: 'flash-approval-end' },
      h('p', { class: 'flash-text' }, texts.approvalRefuse),
      h('button', { type: 'button', class: 'flash-form-submit', disabled: step === 'approving', onClick: () => approval.approve() }, texts.approve)),
  );
}

export function adminView({ h, id, parts }: Ui, admin: AdminController, props: AdminProps): Node {
  const { texts } = admin;
  const { entities, current, loading, error } = admin.getState();
  const { client, lang, messages, labels, title, tables, className } = props;

  return h('div', { class: classes('flash-admin', className), 'aria-busy': loading ? 'true' : 'false' },
    title && h('h1', { class: 'flash-admin-title' }, title),
    errorBox(h, error, { label: texts.retry, onClick: () => admin.mount() }),
    loading && entities.length === 0 && h('p', { class: 'flash-text', role: 'status' }, texts.loading),
    !loading && !error && entities.length === 0 && h('p', { class: 'flash-text' }, texts.adminEmpty),
    entities.length > 0 && h('div', { class: 'flash-admin-body' },
      entities.length > 1 && h('nav', { class: 'flash-admin-nav', 'aria-label': texts.adminNav },
        h('ul', null, entities.map((entity) => h('li', { key: entity.path }, h('button', {
          type: 'button', 'aria-current': entity.path === current ? 'page' : undefined, onClick: () => admin.show(entity.path),
        }, entityLabel(props, entity.path)))))),
      // in place of the list, where there is no room for it
      entities.length > 1 && h('label', { class: 'flash-admin-pick' }, h('span', { class: 'flash-hidden' }, texts.adminNav),
        h('select', { class: 'flash-form-select', value: current ?? '', onChange: (event: any) => admin.show(event.target.value) },
          entities.map((entity) => h('option', { key: entity.path, value: entity.path }, entityLabel(props, entity.path))))),
      current && h('section', { key: current, class: 'flash-admin-main', 'aria-labelledby': `${id}-entity` },
        h('h2', { id: `${id}-entity`, class: 'flash-admin-entity' }, entityLabel(props, current)),
        h(parts.Table, { ...tables?.[current], client, entity: current, lang, messages, labels, key: current }))),
  );
}
