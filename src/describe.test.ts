import { afterEach, describe, expect, it, vi } from 'vitest';
import { FlashClient } from './client.js';
import { WebSocketManager } from './websocket.js';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const stub = (...answers: Response[]) => {
  const fetch = vi.fn(async (_url: string, _init: any) => answers.shift()!);
  vi.stubGlobal('fetch', fetch);
  return fetch;
};
const client = (more: object = {}) => new FlashClient({ baseUrl: 'http://s/api', retries: 0, ...more });
afterEach(() => vi.unstubAllGlobals());

describe('describe', () => {
  it('asks once, again when told to, and again after a failure', async () => {
    const fetch = stub(json(500, {}), json(200, { data: [1] }), json(200, { data: [2] }));
    const c = client();
    await expect(c.describe()).rejects.toThrow();
    expect(await c.describe()).toEqual([1]);
    expect(await c.describe()).toEqual([1]);
    expect(await c.describe({ fresh: true })).toEqual([2]);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('is null with an older server', async () => {
    stub(json(404, { code: 'NOT_FOUND' }));
    expect(await client().describe()).toBeNull();
  });
});

describe('iterate', () => {
  it('goes through the pages', async () => {
    const page = (data: number[], number: number) => json(200, { data, meta: { page: number, size: 2, totalElements: 3, totalPages: 2 } });
    const fetch = stub(page([1, 2], 0), page([3], 1));
    const seen: unknown[] = [];
    for await (const one of client().entity('things').iterate({ size: 2, sort: 'id,asc' })) seen.push(one);
    expect(seen).toEqual([1, 2, 3]);
    expect(fetch.mock.calls[1]![0]).toBe('http://s/api/things?page=1&size=2&sort=id%2Casc');
  });
});

describe('a token that changes', () => {
  it('is asked for each request, and renewed once for all those refused together', async () => {
    let token = 'old', renewals = 0;
    vi.stubGlobal('fetch', async (_url: string, init: any) =>
      init.headers.get('Authorization') === 'Bearer new' ? json(200, { data: 1 }) : json(401, { code: 'AUTHENTICATION_REQUIRED' }));
    const c = client({
      auth: { type: 'bearer', token: async () => token },
      onUnauthorized: async () => { renewals++; await new Promise((r) => setTimeout(r, 5)); token = 'new'; return true; },
    });
    const things = c.entity<any>('things');
    await Promise.all([things.get(1), things.create({}), things.get(2)]);
    expect(renewals).toBe(1);
  });

  it('gives the 401 back when it cannot be renewed', async () => {
    const fetch = stub(json(401, {}), json(401, {}), json(401, {}));
    await expect(client({ onUnauthorized: () => false }).entity('things').list()).rejects.toMatchObject({ status: 401 });
    await expect(client({ onUnauthorized: () => true }).entity('things').list()).rejects.toMatchObject({ status: 401 });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

describe('real time', () => {
  class Socket {
    static all: Socket[] = [];
    onopen?: () => void; onclose?: () => void; onmessage?: (event: any) => void;
    sent: string[] = [];
    constructor(readonly url: string) { Socket.all.push(this); }
    send(text: string) { this.sent.push(text); }
    close() {}
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve));

  it('listens to the path of the entity, once for each event', async () => {
    Socket.all = [];
    const c = client({ webSocketConstructor: Socket, auth: { type: 'bearer', token: async () => 't 1' } });
    const heard = vi.fn(), connected: boolean[] = [];
    const stop = c.entity('category').subscribe(heard); // the class and the path have the same name
    c.onConnection((open) => connected.push(open));
    await tick();
    const socket = Socket.all[0]!;
    expect(socket.url).toBe('ws://s/api/ws?token=t%201');
    socket.onopen!();
    expect(JSON.parse(socket.sent[0]!)).toEqual({ action: 'subscribe', topic: '/topic/category' });
    socket.onmessage!({ data: JSON.stringify({ type: 'ENTITY_CREATED', entity: 'Category', path: 'category', data: {} }) });
    expect(heard).toHaveBeenCalledOnce();
    socket.onclose!();
    expect(connected).toEqual([false, true, false]);
    stop();
    c.dispose();
  });

  it('does not connect when everyone left before the token came', async () => {
    Socket.all = [];
    const manager = new WebSocketManager({ baseUrl: 'http://s/api', auth: { token: async () => 'x' }, WebSocketConstructor: Socket as any });
    manager.subscribe('/topic/a', () => {})();
    await tick();
    expect(Socket.all).toHaveLength(0);
  });
});
