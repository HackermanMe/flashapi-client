import { afterEach, describe, expect, it, vi } from 'vitest';
import { FlashClient } from '../client.js';
import type { ExportOptions, ListOptions, StatsOptions } from '../types.js';
import cases from './cases.json';

/** The servers of the other repositories answer the same cases: what is sent here is what they understand. */
describe('contract shared with the servers', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(cases.lists.map(c => [c.title, c] as const))('sends: %s', async (_, asked) => {
    const fetch = vi.fn(async (_url: string) => Response.json({ data: [], meta: {} }));
    vi.stubGlobal('fetch', fetch);

    await new FlashClient({ baseUrl: 'http://shop.test/api' }).entity('gadgets').list(asked.options as ListOptions);

    const url = new URL(fetch.mock.calls[0]![0]);
    expect(url.pathname).toBe('/api/gadgets');
    expect(Object.fromEntries(url.searchParams)).toEqual(asked.query);
  });

  it.each(cases.stats.map(c => [c.title, c] as const))('figures: %s', async (_, asked) => {
    const answer = { data: asked.data, meta: { total: asked.total, truncated: asked.truncated } };
    const fetch = vi.fn(async (_url: string) => Response.json(answer));
    vi.stubGlobal('fetch', fetch);

    const received = await new FlashClient({ baseUrl: 'http://shop.test/api' }).entity('gadgets').stats(asked.options as StatsOptions);

    const url = new URL(fetch.mock.calls[0]![0]);
    expect(url.pathname).toBe('/api/gadgets/stats');
    expect(Object.fromEntries(url.searchParams)).toEqual(asked.query);
    expect(received).toEqual(answer);
  });

  it.each(cases.exports.map(c => [c.title, c] as const))('exports: %s', async (_, asked) => {
    const fetch = vi.fn(async (_url: string) => new Response('name'));
    vi.stubGlobal('fetch', fetch);

    await new FlashClient({ baseUrl: 'http://shop.test/api' }).entity('gadgets').export(asked.options as ExportOptions);

    const url = new URL(fetch.mock.calls[0]![0]);
    expect(url.pathname).toBe('/api/gadgets/export');
    expect(Object.fromEntries(url.searchParams)).toEqual(asked.query);
  });
});
