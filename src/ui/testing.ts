import { vi } from 'vitest';
import { FlashClient } from '../client.js';
import type { EntityDescription, FlashEvent } from '../types.js';

export const PRODUCTS: EntityDescription = {
  path: 'products', name: 'Product', key: 'ref',
  operations: ['list', 'read', 'create', 'update', 'delete', 'restore', 'history', 'export', 'import', 'bulk', 'realtime', 'stats'],
  fields: [
    { name: 'ref', type: 'integer', read: true, create: false, update: false, required: false },
    { name: 'name', type: 'string', maxLength: 10, read: true, create: true, update: true, required: true },
    { name: 'price', type: 'number', nullable: true, read: true, create: true, update: true, required: false },
    { name: 'status', type: 'string', enum: ['draft', 'online'], nullable: true, read: true, create: true, update: true, required: false },
    { name: 'seenAt', type: 'string', format: 'date-time', zoned: true, nullable: true, read: true, create: true, update: true, required: false },
    { name: 'secret', type: 'string', read: false, create: true, update: true, required: true },
    { name: 'notes', type: 'string', multiline: true, nullable: true, read: true, create: true, update: true, required: false },
    { name: 'deletedAt', type: 'string', format: 'date-time', read: true, create: false, update: false, required: false },
    { name: 'categoryId', type: 'integer', read: false, create: true, update: true, required: false,
      relation: { path: 'categories', key: 'id', expand: 'category' } },
  ],
};

export const CATEGORIES: EntityDescription = {
  path: 'categories', name: 'Category', key: 'id', operations: ['list', 'read'],
  fields: [{ name: 'id', type: 'integer', read: true, create: false, update: false, required: false },
    { name: 'title', type: 'string', read: true, create: false, update: false, required: false }],
};

interface Sent { method: string; path: string; query: URLSearchParams; body: any }

/** A small server in memory, behind the real client: what is tested is what goes on the wire. */
export function fakeServer(described: EntityDescription[] | null = [PRODUCTS, CATEGORIES]) {
  const products = Array.from({ length: 23 }, (_, i) => ({
    ref: i + 1, name: `Lamp ${i + 1}`, price: i, status: 'draft', seenAt: null as string | null, notes: null, deletedAt: null as string | null,
    category: { id: 1, title: 'Lighting' } as { id: number; title: string } | null,
  }));
  const categories = [{ id: 1, title: 'Lighting' }, { id: 2, title: 'Seating' }];
  const sent: Sent[] = [];
  const refuse: { next?: { status: number; body: unknown } } = {};
  const answer = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });
  const page = (all: any[], query: URLSearchParams) => {
    const size = Number(query.get('size') ?? 20), number = Number(query.get('page') ?? 0);
    return answer(200, { data: all.slice(number * size, (number + 1) * size),
      meta: { page: number, size, totalElements: all.length, totalPages: Math.ceil(all.length / size) } });
  };

  vi.stubGlobal('fetch', async (url: string, init: any) => {
    const { pathname, searchParams: query } = new URL(url);
    const path = pathname.replace('/api/', '');
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    sent.push({ method: init.method, path, query, body });
    if (refuse.next && init.method !== 'GET') {
      const { status, body: problem } = refuse.next;
      delete refuse.next;
      return answer(status, problem);
    }
    if (path === 'describe') return described ? answer(200, { data: described }) : answer(404, { code: 'NOT_FOUND' });
    if (path === 'categories') return page(categories, query);
    if (path === 'products' && init.method === 'GET') {
      return page(products.filter((p) => !!p.deletedAt === (query.get('deleted') === 'true') && p.name.includes(query.get('search') ?? '')), query);
    }
    if (path === 'products') {
      const created = { ref: products.length + 1, ...body };
      products.push(created);
      return answer(201, { data: created });
    }
    if (path === 'products/bulk') {
      for (const ref of body) products.find((p) => p.ref === ref)!.deletedAt = 'now';
      return answer(200, { data: [], meta: { total: body.length, succeeded: body.length, failed: 0 } });
    }
    if (path === 'products/import') {
      const dry = query.get('dryRun') === 'true', partial = query.get('mode') === 'partial';
      return answer(dry || partial ? 200 : 422, { dryRun: dry, total: 3, imported: partial ? 2 : 0,
        errors: [{ row: 3, column: 'price', code: 'INVALID_NUMBER', message: 'Expected a number' }] });
    }
    if (path === 'products/stats') {
      const asked = query.get('groupBy');
      return answer(200, asked?.startsWith('seenAt') ? { data: [{ group: '2026-01', count: 4 }, { group: '2026-03', count: 2 }, { group: null, count: 17 }], meta: { total: 23, truncated: false } }
        : asked === 'categoryId' ? { data: [{ group: 2, count: 15 }, { group: 1, count: 8 }], meta: { total: 23, truncated: false } }
          : { data: [{ group: 'draft', count: 20, sum: { price: 40.5 } }, { group: null, count: 3, sum: { price: null } }], meta: { total: 23, truncated: true } });
    }
    const [, ref, action] = /^products\/(\d+)\/?(\w*)$/.exec(path) ?? [];
    const product = products.find((p) => p.ref === Number(ref));
    if (!product) return answer(404, { code: 'NOT_FOUND', detail: 'Not found' });
    if (action === 'history') {
      return answer(200, { data: [
        { action: 'UPDATE', entityType: 'Product', entityId: ref, timestamp: '2026-01-05T10:00:00Z', performedBy: 'ann', via: 'mcp: robot', field: 'price', oldValue: '1', newValue: '2' },
        { action: 'UPDATE', entityType: 'Product', entityId: ref, timestamp: '2026-01-05T10:00:00.004Z', performedBy: 'ann', via: 'mcp: robot', field: 'name', oldValue: 'a', newValue: null },
      ] });
    }
    if (action === 'restore') { product.deletedAt = null; return answer(204); }
    if (init.method === 'DELETE') { product.deletedAt = 'now'; return answer(204); }
    if (init.method === 'PUT') Object.assign(product, body);
    return answer(200, { data: product });
  });

  class Socket {
    static last: Socket;
    onopen?: () => void; onmessage?: (event: { data: string }) => void; onclose?: () => void;
    constructor() { Socket.last = this; setTimeout(() => this.onopen?.(), 0); }
    send() {}
    close() {}
  }
  const client = new FlashClient({ baseUrl: 'http://server/api', retries: 0, webSocketConstructor: Socket as any });
  const emit = (event: Partial<FlashEvent>) => Socket.last.onmessage?.({ data: JSON.stringify({ entity: 'Product', path: 'products', ...event }) });
  const last = (method: string) => sent.filter((one) => one.method === method).at(-1)!;
  return { client, products, sent, refuse, emit, last, Socket };
}

/** Until it is true: renders and answers take a few turns. */
export async function until(check: () => unknown): Promise<void> {
  for (let i = 0; i < 100; i++) {
    try { if (check()) return; } catch { /* not there yet */ }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Never true: ${check}\n${globalThis.document?.body.innerHTML.slice(0, 1500)}`);
}
