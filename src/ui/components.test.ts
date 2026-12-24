// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createApp, h, nextTick, reactive } from 'vue';
import * as react from './react/index.js';
import * as vue from './vue/index.js';
import { CATEGORIES, fakeServer, until } from './testing.js';

type Name = 'FlashTable' | 'FlashForm' | 'FlashImport' | 'FlashHistory' | 'FlashStats' | 'FlashApproval' | 'FlashAdmin';
interface Shown { props(next: object): Promise<void>; stop(): void }

const adapters: Record<string, (name: Name, props: any) => Shown> = {
  React: (name, props) => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = false;
    const root = createRoot(document.body.appendChild(document.createElement('div')));
    const render = (next: any) => root.render(createElement(StrictMode, null, createElement(react[name] as any, next)));
    render(props);
    return {
      props: async (next) => { props = { ...props, ...next }; render(props); await new Promise((r) => setTimeout(r, 20)); },
      stop: () => root.unmount(),
    };
  },
  Vue: (name, props) => {
    const state = reactive<{ props: any }>({ props });
    const app = createApp({ render: () => h(vue[name] as any, { ...state.props, client: props.client }) });
    app.mount(document.body.appendChild(document.createElement('div')));
    return { props: async (next) => { state.props = { ...state.props, ...next }; await nextTick(); }, stop: () => app.unmount() };
  },
};
void act;

const $ = (selector: string) => document.querySelector<any>(selector)!;
const all = (selector: string) => [...document.querySelectorAll<any>(selector)];
const text = () => document.body.textContent ?? '';
const button = (label: string, within: string = 'body') => {
  const found = all(`${within} button`).find((one) => one.textContent.trim() === label || one.getAttribute('aria-label') === label || one.title === label);
  if (!found) throw new Error(`no button ${label}`);
  return found;
};
/** Opens the menu of the first row, and chooses in it. */
const choose = async (label: string) => {
  all('.flash-table-actions [aria-haspopup=menu]')[0].click();
  await until(() => $('[role=menu]'));
  all('[role=menuitem]').find((one) => one.textContent === label).click();
};
const labelled = (label: string) => {
  const found = all('label').find((one) => one.textContent.replace('*', '') === label);
  return document.getElementById(found.getAttribute('for')) as any;
};
const type = (element: any, value: string) => {
  const prototype = Object.getPrototypeOf(element);
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
};
const rows = () => all('.flash-table tbody tr:not([aria-hidden])').map((row) => row.textContent);

describe.each(Object.keys(adapters))('the components with %s', (framework) => {
  let server: ReturnType<typeof fakeServer>;
  let shown: Shown;
  let complaints: ReturnType<typeof vi.spyOn>[];
  const show = (name: Name, props: object = {}) => shown = adapters[framework]!(name, { client: server.client, entity: 'products', ...props });

  beforeEach(() => {
    document.body.innerHTML = '';
    server = fakeServer();
    complaints = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
  });

  afterEach(() => {
    shown.stop();
    server.client.dispose();
    for (const complaint of complaints) expect(complaint.mock.calls).toEqual([]);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('builds a table from what the server says', async () => {
    show('FlashTable');
    await until(() => rows().length === 20);
    expect(all('th').map((th) => th.textContent)).toEqual(['', 'Ref', 'Name', 'Price', 'Status', 'Seen at', 'Category', 'Actions']);
    expect(rows()[0]).toContain('Lighting'); // a relation shows its name
    expect(server.last('GET').query.get('expand')).toBe('category');
    button('Price').click();
    await until(() => server.last('GET').query.get('sort') === 'price,asc');
    expect($('th[aria-sort]').getAttribute('aria-sort')).toBe('ascending');
    button('Next').click();
    await until(() => rows().length === 3);
  });

  it('switches off what you do not want, and what the user may not do', async () => {
    show('FlashTable', { creatable: false, exportable: false, columns: ['name', { key: 'price', label: 'Cost' }] });
    await until(() => rows().length === 20);
    expect(all('th').map((th) => th.textContent)).toEqual(['', 'Name', 'Cost', 'Actions']);
    expect(() => button('Export')).toThrow();
    expect(() => button('Add')).toThrow();
    shown.stop();
    show('FlashTable', { entity: 'categories' });
    await until(() => rows().length === 2);
    for (const label of ['Edit', 'Delete', 'Add']) expect(() => button(label)).toThrow();
  });

  it('creates, shows what is refused, and puts the record in the table', async () => {
    show('FlashTable');
    await until(() => rows().length === 20);
    button('Add').click();
    await until(() => labelled('Name'));
    button('Create', 'dialog').click();
    await until(() => text().includes('Name is required'));
    expect(server.sent.some((one) => one.method === 'POST')).toBe(false);

    type(labelled('Name'), 'Zebra');
    type(labelled('Price'), '0');
    type(labelled('Secret'), 'xyz');
    type(labelled('Seen at'), '2026-01-05T10:00:00');
    await until(() => all('dialog option').some((option) => option.textContent === 'Seating'));
    type(labelled('Category'), '2');
    server.refuse.next = { status: 400, body: { code: 'VALIDATION_FAILED', detail: 'Refused', details: [{ field: 'price', message: 'Too cheap' }] } };
    await until(() => labelled('Name').value === 'Zebra');
    button('Create', 'dialog').click();
    await until(() => text().includes('Too cheap'));
    button('Create', 'dialog').click();
    await until(() => !$('dialog'));
    expect(server.last('POST').body).toEqual({
      name: 'Zebra', price: 0, secret: 'xyz', seenAt: new Date('2026-01-05T10:00:00').toISOString(), categoryId: 2,
    });
    expect($('[role=status]').textContent).toBe('Created');
  });

  it('edits the record the server has, and only sends what changed', async () => {
    show('FlashTable');
    await until(() => rows().length === 20);
    button('Edit').click();
    await until(() => labelled('Name')?.value === 'Lamp 1' && labelled('Category').value === '1');
    type(labelled('Price'), '');
    await until(() => labelled('Price').value === '');
    button('Update', 'dialog').click();
    await until(() => !$('dialog'));
    expect(server.last('PUT')).toMatchObject({ path: 'products/1', body: { price: null } });
    expect(Object.keys(server.last('PUT').body)).toEqual(['price']);
  });

  it('asks before losing what was typed', async () => {
    show('FlashTable');
    await until(() => rows().length === 20);
    button('Add').click();
    await until(() => labelled('Name'));
    type(labelled('Name'), 'Zebra');
    button('Close').click();
    await until(() => text().includes('Leave without saving?'));
    button('Leave').click();
    await until(() => !$('dialog'));
  });

  it('asks before a delete, and restores', async () => {
    show('FlashTable');
    await until(() => rows().length === 20);
    await choose('Delete');
    await until(() => text().includes('Delete this record?'));
    expect($('[role=menu]')).toBeNull();
    expect(server.sent.some((one) => one.method === 'DELETE')).toBe(false);
    button('Delete', 'dialog').click();
    await until(() => !rows()[0]!.includes('Lamp 1-') && !$('dialog') && rows()[0]!.includes('Lamp 2'));
    button('Deleted').click();
    await until(() => rows().length === 1 && rows()[0]!.includes('Lamp 1'));
    button('Restore').click();
    await until(() => text().includes('Nothing has been deleted'));
  });

  it('opens a menu that is used with the keyboard', async () => {
    show('FlashTable');
    await until(() => rows().length === 20);
    const trigger = button('Export');
    const key = (name: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
    trigger.click();
    await until(() => document.activeElement!.textContent === 'CSV');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    key('ArrowUp');
    expect(document.activeElement!.textContent).toBe('PDF');
    key('Home');
    expect(document.activeElement!.textContent).toBe('CSV');
    key('Escape');
    await until(() => !$('[role=menu]'));
    expect(document.activeElement).toBe(trigger);
    trigger.click();
    await until(() => $('[role=menu]'));
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await until(() => !$('[role=menu]'));
  });

  it('keeps one action in sight, and has a menu from three', async () => {
    const run = vi.fn();
    const columns = [{ key: 'name', label: 'Name' }];
    show('FlashTable', { columns, actions: [{ key: 'print', label: 'Print', onClick: run, visible: (row: any) => row.ref !== 2 }] });
    await until(() => rows().length === 20);
    button('Print').click();
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ ref: 1 }));
    expect(all('.flash-table-actions button')).toHaveLength(19);
    await shown.props({ editable: true, onEdit: vi.fn(), deletable: true });
    await until(() => all('.flash-table-actions')[0].querySelector('[aria-haspopup=menu]'));
    expect(all('.flash-table-actions')[0].querySelector('button').getAttribute('aria-label')).toBe('Edit: Lamp 1');
    expect(all('.flash-table-actions')[1].querySelector('[aria-haspopup=menu]')).toBeNull(); // two are left there
    await choose('Print');
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('shows the figures of what the table shows', async () => {
    show('FlashTable', { filters: { price: { gte: 2 } } });
    await until(() => rows().length === 20);
    button('Figures').click();
    await until(() => all('.flash-stats tbody tr').length === 2);
    const asked = () => server.sent.filter((one) => one.path === 'products/stats').at(-1)!.query;
    expect(Object.fromEntries(asked())).toEqual({ groupBy: 'status', size: '12', 'price.gte': '2' });
    expect(all('.flash-stats tbody tr').map((row) => row.textContent)).toEqual(['draft20', 'No value3']);
    expect(text()).toContain('Only the 2 largest groups are shown');
    expect(all('.flash-stats option').map((option) => option.textContent)).toEqual([
      'Number of records', 'Total: Price', 'Average: Price', 'Smallest: Price', 'Largest: Price',
      'Status', 'Category', 'Seen at (month)', 'Seen at (day)', 'Seen at (year)', 'Name',
    ]);

    const [metric, group] = all('.flash-stats select');
    type(metric, 'sum:price');
    await until(() => asked().get('metrics') === 'sum:price' && /40[.,]50/.test(text()));
    expect(asked().get('sort')).toBe('sum:price,desc');
    expect(all('.flash-stats tbody tr')[1].textContent).toBe('No value-');
    type(metric, 'count');
    type(group, 'categoryId');
    await until(() => all('.flash-stats th[scope=row]').map((th) => th.textContent).join() === 'Seating,Lighting'); // names, not keys

    const before = server.sent.filter((one) => one.path === 'products/stats').length;
    server.emit({ type: 'ENTITY_UPDATED', data: { ref: 1 } as any });
    await until(() => server.sent.filter((one) => one.path === 'products/stats').length > before);
  });

  it('draws the dates in the order of time, without hiding the gaps', async () => {
    show('FlashStats', { groupBy: 'seenAt:month', metric: 'count', lang: 'en' });
    await until(() => all('.flash-stats-column').length === 3);
    expect(all('.flash-stats-tip').map((tip) => tip.textContent)).toEqual(['4Jan 2026', '0Feb 2026', '2Mar 2026']);
    expect(all('.flash-stats select')).toHaveLength(0); // nothing is left to choose
    expect(text()).toContain('No value: 17');
    expect(server.last('GET').query.get('size')).toBe('60');
  });

  it('imports a file that is dropped', async () => {
    show('FlashImport');
    await until(() => $('.flash-import-pick'));
    const drop = Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { files: [new File(['a'], 'products.csv')] } });
    $('.flash-import-pick').dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    await until(() => text().includes('2 rows are ready to import'));
  });

  it('follows the others', async () => {
    show('FlashTable');
    await until(() => text().includes('Live'));
    server.products[0]!.name = 'Renamed';
    server.emit({ type: 'ENTITY_UPDATED', data: { ref: 1 } as any });
    await until(() => rows()[0]!.includes('Renamed'));
  });

  it('says what went wrong and tries again', async () => {
    server = fakeServer(null);
    show('FlashTable');
    await until(() => $('[role=alert]')?.textContent.includes('does not describe its entities'));
    shown.stop();
    show('FlashTable', { entity: 'nothing', columns: [{ key: 'name', label: 'Name' }] });
    await until(() => $('[role=alert]')?.textContent.includes('Not found'));
    const before = server.sent.length;
    button('Try again').click();
    await until(() => server.sent.length > before);
  });

  it('uses the last functions it was given', async () => {
    const columns = (suffix: string) => [{ key: 'name', label: 'Name', render: (value: string) => value + suffix }];
    const first = vi.fn(), second = vi.fn();
    show('FlashTable', { columns: columns('!'), editable: true, onEdit: first });
    await until(() => rows()[0]?.includes('Lamp 1!'));
    await shown.props({ columns: columns('?'), onEdit: second });
    await until(() => rows()[0]!.includes('Lamp 1?'));
    button('Edit').click();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
    // full columns and no flag: nothing is offered that was not asked for
    expect(() => button('Delete')).toThrow();
  });

  it('checks an import before writing it', async () => {
    const onImported = vi.fn();
    show('FlashImport', { onImported });
    await until(() => $('input[type=file]'));
    const input = $('input[type=file]');
    Object.defineProperty(input, 'files', { value: [new File(['a'], 'products.csv')], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => text().includes('2 rows are ready to import'));
    expect(server.last('POST').query.get('dryRun')).toBe('true');
    expect(text()).toContain('Expected a number');
    expect(button('Import 2 rows').disabled).toBe(true); // one bad row refuses the file, unless told otherwise
    $('.flash-import-partial input').click();
    await until(() => !button('Import 2 rows').disabled);
    button('Import 2 rows').click();
    await until(() => text().includes('2 rows imported'));
    expect(server.last('POST').query.get('mode')).toBe('partial');
    expect(onImported).toHaveBeenCalledOnce();
  });

  it('tells the history, and the agent that wrote', async () => {
    show('FlashHistory', { id: 1, labels: { price: 'Cost' } });
    await until(() => text().includes('through the AI agent robot'));
    expect(all('.flash-history-list > li')).toHaveLength(1); // two fields, one write
    expect(all('dt').map((dt) => dt.textContent)).toEqual(['Cost', 'Name']);
    expect(all('ins').map((ins) => ins.textContent)).toEqual(['2', 'empty']);
  });

  it('approves what an agent asks', async () => {
    const asked = { tool: 'delete_product', arguments: { id: 4 }, requestedBy: 'ann', client: 'robot', expiresAt: 1_900_000_000 };
    vi.spyOn(server.client.approvals, 'get').mockResolvedValue(asked);
    const approve = vi.spyOn(server.client.approvals, 'approve').mockResolvedValue({});
    show('FlashApproval', { token: 'abc' });
    await until(() => text().includes('robot wants to run delete_product'));
    button('Approve').click();
    await until(() => text().includes('The agent can go on'));
    expect(approve).toHaveBeenCalledWith('abc');
  });

  it('is an admin panel of what the user may see, in their language', async () => {
    const onEntityChange = vi.fn();
    show('FlashAdmin', { entity: undefined, lang: 'fr', labels: { categories: 'Catégories' }, onEntityChange });
    await until(() => rows().length === 20);
    expect(all('nav[aria-label="Entités"] button').map((one) => one.textContent)).toEqual(['Products', 'Catégories']);
    expect(button('Modifier').title).toBe('Modifier');
    button('Catégories').click();
    await until(() => rows().length === 2);
    expect(onEntityChange).toHaveBeenCalledWith('categories');
    await shown.props({ entity: 'products' });
    await until(() => rows().length === 20);
  });

  it('has a sentence for those who may see nothing', async () => {
    server = fakeServer([{ ...CATEGORIES, operations: ['create'] }]);
    show('FlashAdmin');
    await until(() => text().includes('There is nothing you may manage here'));
  });
});
