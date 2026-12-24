import { chosen, entityLabel, formatValue, labelOf } from '../values.js';
import type { TableScreen } from '../table-screen.js';
import type { ColumnDef } from '../types.js';
import { classes, dialog, errorBox, icon, type Node, type TableProps, type Ui } from './core.js';
import type { FormController } from '../form-controller.js';

export function tableView(ui: Ui, table: TableScreen, props: TableProps): Node {
  const { h, id } = ui;
  const state = table.getState();
  const { texts } = table;
  const { lang, paginated = true, emptyMessage, className, tableClassName } = props;
  const columns = table.columns.filter((column) => !column.deletion || state.deleted || !state.description);
  const actions = table.actions;
  const selects = table.can('bulk') && !state.deleted && (state.description === null || table.can('delete'));
  const filterable = table.columns.filter((column) => column.filterable && !column.deletion);
  const hasFilters = props.filterable ?? filterable.length > 0;
  const conditions = Object.keys(state.filters).length;
  const count = state.selectedRows.length;
  const width = columns.length + (actions.length > 0 ? 1 : 0) + (selects ? 1 : 0);
  const searchable = props.searchable ?? state.description !== null;
  const create = table.creates;

  const cell = (column: ColumnDef, row: any): Node => {
    const value = row[column.key];
    const custom = column.render ?? props.cells?.[column.key];
    if (custom) return custom(value, row);
    const text = formatValue(column, value, row, texts, lang);
    if (text === '-') return h('span', { class: 'flash-table-none' }, text);
    return column.type === 'badge' ? h('span', { class: 'flash-table-badge' }, text) : text;
  };

  const body = (): Node => {
    if (state.loading && state.data.length === 0) {
      return Array.from({ length: 5 }, (_, line) => h('tr', { key: `loading-${line}`, 'aria-hidden': 'true' },
        Array.from({ length: Math.max(width, 3) }, (_, column) =>
          h('td', { key: column }, h('span', { class: 'flash-table-skeleton' })))));
    }
    if (state.data.length === 0) {
      const narrowed = state.search !== '' || conditions > 0;
      const text = state.error ? null
        : narrowed ? texts.noMatch : state.deleted ? texts.trashEmpty : emptyMessage ?? texts.empty;
      return text && h('tr', { key: 'empty' }, h('td', { colspan: Math.max(width, 1), class: 'flash-table-empty' },
        h('p', null, text),
        narrowed && conditions > 0 && h('button', { type: 'button', class: 'flash-btn', onClick: () => table.setFilters({}) }, texts.clearFilters),
        !narrowed && !state.deleted && create && h('button', { type: 'button', class: 'flash-table-create-btn', onClick: create },
          icon(h, 'plus'), texts.add),
      ));
    }
    return state.data.map((row, index) => {
      const selected = table.isSelected(row);
      return h('tr', { key: table.keyOf(row) ?? index, class: selected ? 'flash-table-row-selected' : undefined },
        selects && h('td', { class: 'flash-table-checkbox-col' },
          h('input', { type: 'checkbox', checked: selected, 'aria-label': texts.selectRow, onChange: () => table.selectRow(row) })),
        columns.map((column) => h('td', { key: column.key, class: column.type === 'number' ? 'flash-table-number' : column.type === 'text' || !column.type ? undefined : 'flash-table-short' },
          cell(column, row))),
        actions.length > 0 && h('td', { class: 'flash-table-actions' },
          actions.filter((action) => !action.visible || action.visible(row)).map((action) => h('button', {
            key: action.key, type: 'button', disabled: state.saving,
            class: classes('flash-table-action-btn', action.variant === 'danger' && 'flash-table-action-danger'),
            onClick: () => action.onClick(row),
          }, action.label))),
      );
    });
  };

  return h('div', { class: classes('flash-table-root', className) },
    h('div', { class: 'flash-table-toolbar' },
      h('div', { class: 'flash-table-toolbar-left' },
        searchable && h('input', {
          type: 'search', class: 'flash-table-search', value: state.search, placeholder: texts.search, 'aria-label': texts.search,
          onInput: (event: any) => table.setSearch(event.target.value),
        }),
        hasFilters && filterable.length > 0 && h('button', {
          type: 'button', class: 'flash-btn', 'aria-expanded': state.filtering ? 'true' : 'false', 'aria-controls': `${id}-filters`,
          onClick: () => table.toggleFilters(),
        }, icon(h, 'filter'), texts.filters, conditions > 0 && h('span', { class: 'flash-count' }, conditions)),
        table.can('restore') && h('button', {
          type: 'button', class: 'flash-btn', 'aria-pressed': state.deleted ? 'true' : 'false',
          onClick: () => table.setDeleted(!state.deleted),
        }, icon(h, 'trash'), texts.trash),
        state.connected && h('span', { class: 'flash-live', title: texts.liveHelp }, texts.live),
      ),
      h('div', { class: 'flash-table-toolbar-right' },
        selects && count > 0 ? [
          h('span', { key: 'count', class: 'flash-table-selected-count' }, texts.selected(count)),
          h('button', {
            key: 'delete', type: 'button', class: 'flash-table-bulk-btn flash-table-bulk-delete', disabled: state.saving,
            onClick: () => table.removeSelected(),
          }, texts.deleteSelected),
          h('button', { key: 'clear', type: 'button', class: 'flash-table-bulk-btn', onClick: () => table.clearSelection() }, texts.clear),
        ] : null,
        table.can('export') && !state.deleted && h('div', { class: 'flash-table-export', role: 'group', 'aria-label': texts.export },
          h('span', { class: 'flash-table-export-label', 'aria-hidden': 'true' }, icon(h, 'download')),
          (['csv', 'xlsx', 'pdf'] as const).map((format) => h('button', {
            key: format, type: 'button', class: 'flash-table-export-btn', disabled: state.exporting,
            title: `${texts.export} ${format.toUpperCase()}`, onClick: () => table.exportFile(format),
          }, format === 'xlsx' ? 'Excel' : format.toUpperCase()))),
        table.can('import') && !state.deleted && h('button', {
          type: 'button', class: 'flash-btn', onClick: () => table.open({ kind: 'import' }),
        }, icon(h, 'upload'), texts.import),
        create && props.onBulkCreate && h('button', { type: 'button', class: 'flash-btn', onClick: props.onBulkCreate }, texts.bulkAdd),
        create && !state.deleted && h('button', { type: 'button', class: 'flash-table-create-btn', onClick: create },
          icon(h, 'plus'), texts.add),
      ),
    ),
    hasFilters && state.filtering && h('div', { id: `${id}-filters`, class: 'flash-filters' },
      filterable.map((column) => filter(ui, table, column)),
      conditions > 0 && h('button', { type: 'button', class: 'flash-btn flash-filters-clear', onClick: () => table.setFilters({}) }, texts.clearFilters),
    ),
    h('p', { class: 'flash-notice', role: 'status' }, state.exporting ? texts.exporting : state.notice),
    errorBox(h, state.error, { label: texts.retry, onClick: () => table.refresh() }),
    // it scrolls on a small screen: the keyboard must reach it
    h('div', { class: 'flash-table-wrapper', tabindex: 0, role: 'region', 'aria-label': entityLabel(props, props.entity), 'aria-busy': state.loading ? 'true' : 'false' },
      h('table', { class: classes('flash-table', state.loading && 'flash-table-busy', tableClassName) },
        h('thead', null, h('tr', null,
          selects && h('th', { class: 'flash-table-checkbox-col', scope: 'col' }, h('input', {
            type: 'checkbox', checked: count > 0 && count === state.data.length, 'aria-label': texts.selectAll,
            ref: (element: HTMLInputElement | null) => { if (element) element.indeterminate = count > 0 && count < state.data.length; },
            onChange: () => table.selectAll(),
          })),
          columns.map((column) => {
            const direction = state.sort?.key === column.key ? state.sort.direction : null;
            return h('th', {
              key: column.key, scope: 'col', style: column.width ? { width: column.width } : undefined,
              class: classes(column.sortable && 'flash-table-sortable', column.type === 'number' && 'flash-table-number') || undefined,
              'aria-sort': direction ? (direction === 'asc' ? 'ascending' : 'descending') : undefined,
            }, column.sortable
              ? h('button', { type: 'button', class: 'flash-table-sort', onClick: () => table.setSort(column.key) },
                column.label, h('span', { class: 'flash-table-sort-icon' }, direction && icon(h, direction === 'asc' ? 'up' : 'down')))
              : column.label);
          }),
          actions.length > 0 && h('th', { class: 'flash-table-actions-header', scope: 'col' }, texts.actions),
        )),
        h('tbody', null, body()),
      ),
    ),
    paginated && state.totalElements > 0 && (state.totalPages > 1 || state.description !== null) && h('nav', { class: 'flash-table-pagination' },
      h('button', {
        type: 'button', class: 'flash-table-page-btn', disabled: state.page === 0, onClick: () => table.setPage(state.page - 1),
      }, icon(h, 'left'), texts.previous),
      h('span', { class: 'flash-table-page-info' }, texts.page(state.page + 1, Math.max(state.totalPages, 1), state.totalElements)),
      h('button', {
        type: 'button', class: 'flash-table-page-btn', disabled: state.page >= state.totalPages - 1,
        onClick: () => table.setPage(state.page + 1),
      }, texts.next, icon(h, 'right')),
      h('label', { class: 'flash-table-page-size' }, texts.pageSize,
        h('select', { value: state.pageSize, onChange: (event: any) => table.setPageSize(Number(event.target.value)) },
          [...new Set([10, 20, 50, 100, state.pageSize])].sort((a, b) => a - b).map((size) => h('option', { key: size, value: size }, size)))),
    ),
    panel(ui, table, props),
    question(ui, table),
  );
}

function filter({ h, id }: Ui, table: TableScreen, column: ColumnDef): Node {
  const { texts } = table;
  const key = column.filterKey ?? column.key;
  const current = (table.getState().filters as any)[key] ?? {};
  const inputId = `${id}-filter-${column.key}`;
  const choices = table.getState().choices[column.key];
  const options = column.type === 'boolean'
    ? [{ value: 'true', label: texts.yes }, { value: 'false', label: texts.no }]
    : column.type === 'relation' ? choices?.options ?? [] : column.options;
  const input = (operator: string, type: string, label?: string, suffix = ''): Node => h('input', {
    key: operator, type, id: label ? undefined : inputId, class: 'flash-form-input', 'aria-label': label && `${column.label}, ${label}`,
    title: label, placeholder: label, step: type === 'number' ? 'any' : undefined,
    value: String(current[operator] ?? '').slice(0, type === 'date' ? 10 : undefined),
    onInput: (event: any) => {
      const { value } = event.target;
      table.setFilter(key, operator, value && suffix ? moment(value + suffix, column.zoned) : value, true);
    },
  });

  let control: Node;
  if (options) {
    control = [choices?.more && h('input', {
      key: 'search', type: 'search', class: 'flash-form-input flash-form-lookup', value: choices.search, placeholder: texts.search,
      'aria-label': texts.searchIn(column.label), onInput: (event: any) => table.searchChoices(column, event.target.value),
    }), h('select', {
      key: 'select', id: inputId, class: 'flash-form-select', value: String(current.eq ?? ''),
      onChange: (event: any) => table.setFilter(key, 'eq',
        column.type === 'boolean' && event.target.value ? event.target.value === 'true' : chosen(options, event.target.value)),
    },
      h('option', { value: '' }, texts.any),
      options.map((option) => h('option', { key: option.value, value: String(option.value) }, option.label)))];
  } else if (column.type === 'number') {
    control = h('div', { class: 'flash-filter-range' }, input('gte', 'number', texts.from), input('lte', 'number', texts.to));
  } else if (column.type === 'date' || column.type === 'datetime') {
    // a date input has no room for a placeholder: its bound is written before it
    const timed = column.type === 'datetime';
    control = h('div', { class: 'flash-filter-dates' },
      h('span', { 'aria-hidden': 'true' }, texts.from), input('gte', 'date', texts.from, timed ? 'T00:00:00' : ''),
      h('span', { 'aria-hidden': 'true' }, texts.to), input('lte', 'date', texts.to, timed ? 'T23:59:59' : ''));
  } else {
    control = input('contains', 'text');
  }
  return h('div', { key: column.key, class: 'flash-filter' },
    h(options || !['number', 'date', 'datetime'].includes(column.type ?? '') ? 'label' : 'span',
      { class: 'flash-form-label', for: inputId }, column.label),
    control);
}

/** The first or the last second of a day, as the server compares it. */
function moment(value: string, zoned?: boolean): string {
  return zoned ? new Date(value).toISOString() : value;
}

function panel(ui: Ui, table: TableScreen, props: TableProps): Node {
  const { h, id, parts } = ui;
  const { panel: open } = table.getState();
  if (!open) return null;
  const { texts } = table;
  const { client, entity, lang, messages, labels } = props;
  const shared = { client, entity, lang, messages, labels };
  const frame = (title: string, content: Node) =>
    dialog(h, { id: `${id}-${open.kind}`, title, close: texts.close, side: true, onClose: () => table.close() }, content);

  const titled = (action: string, row: any) => texts.titleOf(action, labelOf(row, undefined, table.getState().description?.key));

  switch (open.kind) {
    case 'form': return frame(open.row ? titled(texts.edit, open.row) : texts.titleOf(texts.add, entityLabel(props, entity)), h(parts.Form, {
      ...shared, id: open.row ? table.keyOf(open.row) : undefined, onCancel: () => table.close(),
      onSuccess: () => table.saved(open.row ? texts.actionNames.UPDATE! : texts.actionNames.CREATE!),
      controllerRef: (form: FormController | null) => { table.unsaved = () => !!form?.isDirty(); },
    }));
    case 'history': return frame(titled(texts.historyTitle, open.row), h(parts.History, { ...shared, id: table.keyOf(open.row) }));
    case 'import': return frame(texts.titleOf(texts.import, entityLabel(props, entity)), h(parts.Import, { ...shared, onImported: () => table.fetch(true) }));
  }
}

function question({ h, id }: Ui, table: TableScreen): Node {
  const { question: asked } = table.getState();
  return asked && dialog(h, {
    id: `${id}-question`, title: asked.title, close: table.texts.close, onClose: () => asked.answer(false),
  },
    asked.text && h('p', null, asked.text),
    h('div', { class: 'flash-form-actions' },
      // first, so that it has the focus: Enter must not delete
      h('button', { type: 'button', class: 'flash-form-cancel', onClick: () => asked.answer(false) }, table.texts.cancel),
      h('button', { type: 'button', class: 'flash-form-submit flash-danger', onClick: () => asked.answer(true) }, asked.confirm)),
  );
}
