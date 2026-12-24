import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditEntry } from '../types.js';
import { EntityController } from './entity-controller.js';
import { FormController } from './form-controller.js';
import { groupHistory, ImportController } from './panels.js';
import { TableController } from './table-controller.js';
import { fakeServer, until } from './testing.js';
import { formatValue, humanize, labelOf } from './values.js';
import { messagesOf } from './messages.js';

let server: ReturnType<typeof fakeServer>;
beforeEach(() => { server = fakeServer(); });
afterEach(() => {
  server.client.dispose();
  vi.unstubAllGlobals();
});

describe('TableController', () => {
  const table = (more: object = {}) => new TableController<any>({ client: server.client, entity: 'products', ...more });

  it('goes back a page when the last row of the last one is deleted', async () => {
    const t = table({ pageSize: 11 });
    await t.fetch();
    t.setPage(2);
    await until(() => t.getState().data.length === 1);
    expect(await t.deleteRow(t.getState().data[0])).toBe(true);
    expect(t.getState()).toMatchObject({ page: 1, totalElements: 22 });
    expect(t.getState().data).toHaveLength(11);
  });

  it('says why a delete is refused, and keeps the rows', async () => {
    const t = table();
    await t.fetch();
    server.refuse.next = { status: 403, body: { code: 'ACCESS_DENIED', detail: 'Not yours' } };
    expect(await t.deleteRow(t.getState().data[0])).toBe(false);
    expect(t.getState()).toMatchObject({ error: 'Not yours', saving: false });
    expect(t.getState().data).toHaveLength(20);
  });

  it('counts what a bulk delete left', async () => {
    const t = table();
    await t.fetch();
    t.selectAll();
    server.refuse.next = { status: 200, body: { data: [], meta: { total: 20, succeeded: 19, failed: 1 }, errors: [{ index: 3, code: 'CONFLICT', message: 'Used by an order' }] } };
    expect(await t.bulkDelete()).toBe(false);
    expect(t.getState().error).toBe('1 of 20 could not be deleted. Used by an order');
  });

  it('adds and removes one condition at a time', async () => {
    const t = table({ filters: { price: { gte: 2 } } });
    t.setFilter('price', 'lte', '9');
    expect(t.getState().filters).toEqual({ price: { gte: 2, lte: '9' } });
    t.setFilter('price', 'gte', '');
    t.setFilter('active', 'eq', false);
    expect(t.getState().filters).toEqual({ price: { lte: '9' }, active: { eq: false } });
    t.setFilter('price', 'lte', undefined);
    expect(t.getState().filters).toEqual({ active: { eq: false } });
    await until(() => !t.getState().loading);
    expect(server.last('GET').query.get('active.eq')).toBe('false');
  });
});

describe('FormController', () => {
  it('sends zero, null for what was emptied, and keeps a password left empty', async () => {
    const form = new FormController<any>({ client: server.client, entity: 'products', id: 3 });
    await form.load();
    expect(form.getState().values).toMatchObject({ name: 'Lamp 3', price: 2, secret: '', categoryId: 1 });
    form.setValue('price', '0');
    form.setValue('status', '');
    form.setValue('categoryId', '2');
    await until(() => form.getState().relations['categoryId']?.options.length === 2);
    expect(await form.submit()).toBe(true);
    expect(server.last('PUT').body).toEqual({ price: 0, status: null, categoryId: 2 });
  });

  it('does not write when nothing changed', async () => {
    const onSuccess = vi.fn();
    const form = new FormController<any>({ client: server.client, entity: 'products', id: 3, onSuccess });
    await form.load();
    expect(await form.submit()).toBe(true);
    expect(server.sent.some((one) => one.method === 'PUT')).toBe(false);
    expect(onSuccess).toHaveBeenCalledWith(expect.objectContaining({ ref: 3 }));
  });

  it('shows what is refused and is about no field', async () => {
    const form = new FormController<any>({ client: server.client, entity: 'products', fields: [{ key: 'name', label: 'Name' }] });
    server.refuse.next = { status: 409, body: { code: 'CONFLICT', detail: 'Already there' } };
    expect(await form.submit()).toBe(false);
    expect(form.getState()).toMatchObject({ error: 'Already there', errors: {}, submitting: false });
  });

  it('checks the numbers, the lengths and the JSON', () => {
    const form = new FormController<any>({ client: server.client, entity: 'products', fields: [
      { key: 'n', label: 'N', type: 'number', whole: true, defaultValue: '1.5' }, { key: 's', label: 'S', maxLength: 2, defaultValue: 'abc' },
      { key: 'j', label: 'J', type: 'json', defaultValue: '{oops' }, { key: 'z', label: 'Z', type: 'number', required: true, defaultValue: 0 },
    ] });
    expect(form.validate()).toBe(false);
    expect(form.getState().errors).toEqual({ n: 'Must be a whole number', s: 'At most 2 characters', j: 'Invalid JSON' });
  });

  it('fills itself again for another record, and goes back to it', async () => {
    const config = { client: server.client, entity: 'products', fields: [{ key: 'name', label: 'Name' }] };
    const form = new FormController<any>({ ...config, id: 1, initialData: { name: 'One' } });
    form.setValue('name', 'Typed');
    form.configure({ ...config, id: 1, initialData: { name: 'One' } }); // a render of the parent
    expect(form.getState().values).toEqual({ name: 'Typed' });
    expect(form.isDirty()).toBe(true);
    form.reset();
    expect(form.getState().values).toEqual({ name: 'One' });
    form.configure({ ...config, id: 2, initialData: { name: 'Two' } });
    expect(form.getState().values).toEqual({ name: 'Two' });
  });
});

describe('EntityController', () => {
  const entity = (more: object = {}) => new EntityController<any>(server.client, 'products', { keyField: 'ref', ...more });
  const lists = () => server.sent.filter((one) => one.path === 'products' && one.method === 'GET').length;

  it('asks once for a list and once for each change', async () => {
    const e = entity();
    await e.list({ size: 5 });
    expect(lists()).toBe(1);
    e.setPage(1);
    await until(() => e.getState().meta?.page === 1);
    expect(lists()).toBe(2);
    expect(server.last('GET').query.get('size')).toBe('5');
  });

  it('forgets the answer of an older question', async () => {
    const e = entity();
    await Promise.all([e.list({ search: 'Lamp 1' }), e.list({ search: 'Lamp 22' })]);
    expect(e.getState().data.map((one) => one.ref)).toEqual([22]);
    expect(e.getState().isLoading).toBe(false);
  });

  it('hears the others, a deleted key being a text, and shows its own record once', async () => {
    const e = entity({ realtime: true });
    e.mount();
    await until(() => e.getState().isConnected);
    await e.list();
    await e.create({ name: 'Mine' });
    server.emit({ type: 'ENTITY_CREATED', data: { ref: 24, name: 'Mine' } });
    expect(e.getState().data.filter((one) => one.ref === 24)).toHaveLength(1);
    server.emit({ type: 'ENTITY_DELETED', data: { ref: '2' } });
    expect(e.getState().data.some((one) => one.ref === 2)).toBe(false);
    server.Socket.last.onclose?.();
    expect(e.getState().isConnected).toBe(false);
    e.unmount();
  });

  it('undoes what it showed too early', async () => {
    const e = entity({ optimistic: true });
    await e.list();
    server.refuse.next = { status: 400, body: { code: 'VALIDATION_FAILED', detail: 'No' } };
    const creating = e.create({ name: 'Early' });
    expect(e.getState().data[0].name).toBe('Early');
    expect(await creating).toBeNull();
    expect(e.getState().data[0].name).toBe('Lamp 1');
    expect(e.getState().error?.message).toBe('No');
  });
});

describe('ImportController', () => {
  it('keeps a file chosen before the screen has settled, and forgets it for another entity', async () => {
    const { client } = fakeServer();
    const importing = new ImportController({ client, entity: 'products' });
    const checked = importing.check(new File(['a'], 'products.csv'));
    importing.mount();
    importing.unmount();
    importing.mount();
    await checked;
    expect(importing.getState().step).toBe('checked');
    importing.configure({ client, entity: 'categories' });
    expect(importing.getState()).toMatchObject({ step: 'choose', file: null, report: null });
  });
});

describe('values', () => {
  const texts = messagesOf({});

  it('does not move a day with the time zone', () => {
    const zone = process.env['TZ'];
    process.env['TZ'] = 'America/New_York';
    expect(formatValue({ key: 'd', label: '', type: 'date' }, '2026-01-05', {}, texts, 'en-US')).toBe('1/5/2026');
    if (zone === undefined) delete process.env['TZ']; else process.env['TZ'] = zone;
  });

  it('finds the names people use', () => {
    expect([humanize('unitPrice'), humanize('unit_price')]).toEqual(['Unit price', 'Unit price']);
    expect([labelOf({ id: 1, titre: 'A' }), labelOf({ id: 7 }), labelOf({ id: 1, name: 'B', code: 'C' }, 'code')]).toEqual(['A', '7', 'C']);
  });

  it('has the same texts in both languages', () => {
    expect(Object.keys(messagesOf({ lang: 'fr' }))).toEqual(Object.keys(texts));
    expect(messagesOf({ lang: 'fr', messages: { add: 'Nouveau' } }).add).toBe('Nouveau');
  });

  it('groups the history of Python and of Spring', () => {
    const entry = { action: 'UPDATE', entityType: 'P', entityId: '1', performedBy: 'ann' } as const;
    const items = groupHistory([
      { ...entry, timestamp: '2026-01-05T10:00:00Z', changes: { a: { from: 1, to: 2 }, b: { from: 1, to: 3 } } },
      { ...entry, timestamp: '2026-01-04T10:00:00Z', field: 'a', oldValue: 0, newValue: 1 },
      { ...entry, timestamp: '2026-01-04T10:00:00Z', field: 'b', oldValue: 0, newValue: 1 },
      { ...entry, timestamp: '2026-01-03T10:00:00Z', field: 'a', oldValue: null, newValue: 0 },
    ] as AuditEntry[]);
    expect(items.map((item) => item.changes.length)).toEqual([2, 2, 1]);
  });
});
