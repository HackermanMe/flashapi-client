import { afterEach, describe, expect, it, vi } from 'vitest';
import { FlashClient } from './client.js';

describe('approvals', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows what is asked, then does it', async () => {
    const fetch = vi.fn(async (_url: string, init: RequestInit) => Response.json({
      data: init.method === 'GET' ? { tool: 'delete_product' } : { deleted: true },
    }));
    vi.stubGlobal('fetch', fetch);
    const { approvals } = new FlashClient({ baseUrl: 'http://shop.test/api' });

    expect((await approvals.get('a.b')).tool).toBe('delete_product');
    expect(await approvals.approve('a.b')).toEqual({ deleted: true });

    expect(fetch.mock.calls[0]![0]).toBe('http://shop.test/api/mcp/approvals?token=a.b');
    expect(fetch.mock.calls[1]![0]).toBe('http://shop.test/api/mcp/approvals');
    expect(fetch.mock.calls[1]![1].body).toBe('{"token":"a.b"}');
  });

  it('is sent once: the server may have done it before the connection broke', async () => {
    const fetch = vi.fn(async () => { throw new TypeError('network'); });
    vi.stubGlobal('fetch', fetch);
    await expect(new FlashClient({ baseUrl: 'http://shop.test/api' }).approvals.approve('a.b')).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
