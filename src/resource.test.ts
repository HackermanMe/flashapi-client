import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { HttpClient } from './http.js';
import { EntityResource } from './resource.js';

function createMockHttpClient() {
  return {
    request: vi.fn(),
  } as unknown as HttpClient;
}

describe('EntityResource', () => {
  let http: ReturnType<typeof createMockHttpClient>;
  let resource: EntityResource<{ id: number; name: string; price: number }>;

  beforeEach(() => {
    http = createMockHttpClient();
    resource = new EntityResource(http, 'products');
  });

  afterEach(() => vi.restoreAllMocks());

  describe('list', () => {
    it('calls GET with correct path and params', async () => {
      const mockResponse = { data: { data: [], meta: { page: 0, size: 10, totalElements: 0, totalPages: 0 } }, status: 200, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      await resource.list({ page: 0, size: 10, sort: 'name,asc', search: 'phone' });

      expect(http.request).toHaveBeenCalledWith({
        method: 'GET',
        path: 'products',
        params: { page: '0', size: '10', sort: 'name,asc', search: 'phone' },
        signal: undefined,
      });
    });

    it('passes filters as query params', async () => {
      const mockResponse = { data: { data: [], meta: { page: 0, size: 10, totalElements: 0, totalPages: 0 } }, status: 200, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      await resource.list({ filters: { price: { gte: 100 } } });

      expect(http.request).toHaveBeenCalledWith({
        method: 'GET',
        path: 'products',
        params: { 'price__gte': '100' },
        signal: undefined,
      });
    });

    it('passes deleted flag', async () => {
      const mockResponse = { data: { data: [], meta: { page: 0, size: 10, totalElements: 0, totalPages: 0 } }, status: 200, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      await resource.list({ deleted: true });

      expect(http.request).toHaveBeenCalledWith({
        method: 'GET',
        path: 'products',
        params: { deleted: 'true' },
        signal: undefined,
      });
    });
  });

  describe('get', () => {
    it('calls GET with id', async () => {
      const mockResponse = { data: { data: { id: 1, name: 'Test', price: 10 } }, status: 200, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      const result = await resource.get(1);

      expect(http.request).toHaveBeenCalledWith({
        method: 'GET',
        path: 'products/1',
        params: undefined,
        signal: undefined,
      });
      expect(result).toEqual({ data: { id: 1, name: 'Test', price: 10 } });
    });

    it('passes expand option', async () => {
      const mockResponse = { data: { data: { id: 1, name: 'Test', price: 10 } }, status: 200, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      await resource.get(1, { expand: ['category', 'reviews'] });

      expect(http.request).toHaveBeenCalledWith({
        method: 'GET',
        path: 'products/1',
        params: { expand: 'category,reviews' },
        signal: undefined,
      });
    });
  });

  describe('create', () => {
    it('calls POST with body', async () => {
      const mockResponse = { data: { data: { id: 1, name: 'New', price: 99 } }, status: 201, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      const result = await resource.create({ name: 'New', price: 99 });

      expect(http.request).toHaveBeenCalledWith({
        method: 'POST',
        path: 'products',
        body: { name: 'New', price: 99 },
        signal: undefined,
      });
      expect(result).toEqual({ data: { id: 1, name: 'New', price: 99 } });
    });
  });

  describe('update', () => {
    it('calls PUT with id and body', async () => {
      const mockResponse = { data: { data: { id: 1, name: 'Updated', price: 79 } }, status: 200, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      const result = await resource.update(1, { price: 79 });

      expect(http.request).toHaveBeenCalledWith({
        method: 'PUT',
        path: 'products/1',
        body: { price: 79 },
        signal: undefined,
      });
      expect(result).toEqual({ data: { id: 1, name: 'Updated', price: 79 } });
    });
  });

  describe('delete', () => {
    it('calls DELETE with id', async () => {
      const mockResponse = { data: undefined, status: 204, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      await resource.delete(1);

      expect(http.request).toHaveBeenCalledWith({
        method: 'DELETE',
        path: 'products/1',
        signal: undefined,
      });
    });
  });

  describe('restore', () => {
    it('calls POST to restore endpoint', async () => {
      const mockResponse = { data: undefined, status: 204, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      await resource.restore(1);

      expect(http.request).toHaveBeenCalledWith({
        method: 'POST',
        path: 'products/1/restore',
        signal: undefined,
      });
    });
  });

  describe('bulk operations', () => {
    it('bulkCreate sends array to bulk endpoint', async () => {
      const mockResponse = { data: { data: [{ id: 1 }, { id: 2 }], meta: { total: 2, succeeded: 2, failed: 0 } }, status: 201, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      const result = await resource.bulkCreate([{ name: 'A', price: 10 }, { name: 'B', price: 20 }]);

      expect(http.request).toHaveBeenCalledWith({
        method: 'POST',
        path: 'products/bulk',
        body: [{ name: 'A', price: 10 }, { name: 'B', price: 20 }],
        signal: undefined,
      });
      expect(result.meta.succeeded).toBe(2);
    });

    it('bulkUpdate sends items with ids', async () => {
      const mockResponse = { data: { data: [], meta: { total: 1, succeeded: 1, failed: 0 } }, status: 200, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      await resource.bulkUpdate([{ id: 1, price: 50 }]);

      expect(http.request).toHaveBeenCalledWith({
        method: 'PUT',
        path: 'products/bulk',
        body: [{ id: 1, price: 50 }],
        signal: undefined,
      });
    });

    it('bulkDelete sends array of ids', async () => {
      const mockResponse = { data: { data: [], meta: { total: 2, succeeded: 2, failed: 0 } }, status: 200, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      await resource.bulkDelete([1, 2]);

      expect(http.request).toHaveBeenCalledWith({
        method: 'DELETE',
        path: 'products/bulk',
        body: [1, 2],
        signal: undefined,
      });
    });
  });

  describe('export', () => {
    it('calls GET with format and returns blob', async () => {
      const blob = new Blob(['csv content']);
      const mockResponse = { data: blob, status: 200, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      const result = await resource.export({ format: 'csv' });

      expect(http.request).toHaveBeenCalledWith({
        method: 'GET',
        path: 'products/export',
        params: { format: 'csv' },
        responseType: 'blob',
        signal: undefined,
      });
      expect(result).toBeInstanceOf(Blob);
    });

    it('includes filters and sort in export', async () => {
      const blob = new Blob(['data']);
      const mockResponse = { data: blob, status: 200, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      await resource.export({ format: 'xlsx', filters: { price: { gte: 100 } }, sort: 'name,asc' });

      expect(http.request).toHaveBeenCalledWith({
        method: 'GET',
        path: 'products/export',
        params: { format: 'xlsx', 'price__gte': '100', sort: 'name,asc' },
        responseType: 'blob',
        signal: undefined,
      });
    });
  });

  describe('history', () => {
    it('calls GET on history endpoint', async () => {
      const mockResponse = { data: { data: [{ action: 'CREATE', entityType: 'Product', entityId: '1', timestamp: '2024-01-01', performedBy: 'admin', changes: null }] }, status: 200, headers: new Headers(), rateLimit: null };
      (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(mockResponse);

      const result = await resource.history(1);

      expect(http.request).toHaveBeenCalledWith({
        method: 'GET',
        path: 'products/1/history',
        signal: undefined,
      });
      expect(result.data).toHaveLength(1);
    });
  });
});

describe('EntityResource and the backends', () => {
  let http: ReturnType<typeof createMockHttpClient>;
  let resource: EntityResource<{ id: number; name: string }>;
  const reply = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
    ({ data, status, headers: new Headers(headers), rateLimit: null });

  beforeEach(() => {
    http = createMockHttpClient();
    resource = new EntityResource(http, 'products');
  });

  it('lets every write carry an idempotency key', async () => {
    (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(reply({ data: {} }));
    const options = { idempotencyKey: 'k-1' };
    await resource.update(1, { name: 'x' }, options);
    await resource.delete(1, options);
    await resource.restore(1, options);
    await resource.bulkCreate([{ name: 'x' }], options);
    await resource.bulkUpdate([{ id: 1, name: 'x' }], options);
    await resource.bulkDelete([1], options);
    const calls = (http.request as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls.map((c) => c[0].idempotencyKey)).toEqual(Array(6).fill('k-1'));
  });

  it('imports a file and returns the report, also when nothing was written', async () => {
    const report = { dryRun: true, total: 2, imported: 0, errors: [{ row: 3, column: 'price', code: 'INVALID_NUMBER', message: 'x' }] };
    (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(reply(report, 422));
    const file = new Blob(['name,price\nbolt,1\n'], { type: 'text/csv' });

    const result = await resource.import(file, { dryRun: true, mode: 'partial', fileName: 'p.csv', idempotencyKey: 'k' });

    expect(result).toEqual(report);
    const config = (http.request as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(config).toMatchObject({
      method: 'POST', path: 'products/import', params: { dryRun: 'true', mode: 'partial' },
      okStatuses: [422], idempotencyKey: 'k',
    });
    expect(config.body).toBeInstanceOf(FormData);
    expect((config.body as FormData).get('file')).toBeInstanceOf(Blob);
    expect(((config.body as FormData).get('file') as File).name).toBe('p.csv');
  });

  it('sends nothing but the file when no option is given', async () => {
    (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(reply({ dryRun: false, total: 0, imported: 0, errors: [] }));
    await resource.import(new Blob(['name\n']));
    expect((http.request as ReturnType<typeof vi.fn>).mock.calls[0]![0].params).toBeUndefined();
  });

  it('downloads the template of an import', async () => {
    const blob = new Blob(['name;price']);
    (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(reply(blob));
    expect(await resource.importTemplate('xlsx')).toBe(blob);
    expect((http.request as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toMatchObject({
      method: 'GET', path: 'products/import/template', params: { format: 'xlsx' }, responseType: 'blob',
    });
  });

  it('exports only the fields asked for', async () => {
    (http.request as ReturnType<typeof vi.fn>).mockResolvedValue(reply(new Blob(['x'])));
    await resource.export({ format: 'csv', fields: ['name', 'price'] });
    expect((http.request as ReturnType<typeof vi.fn>).mock.calls[0]![0].params).toEqual({ format: 'csv', fields: 'name,price' });
  });

  it('waits for an export that runs in the background', async () => {
    const file = new Blob(['rows']);
    (http.request as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(reply(new Blob(['']), 202, { Location: '/api/exports/jobs/7' }))
      .mockResolvedValueOnce(reply({ status: 'RUNNING' }))
      .mockResolvedValueOnce(reply({ status: 'DONE', rows: 50000 }))
      .mockResolvedValueOnce(reply(file));

    expect(await resource.export({ format: 'xlsx', pollInterval: 0 })).toBe(file);

    const calls = (http.request as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);
    expect(calls[1]).toMatchObject({ method: 'GET', location: '/api/exports/jobs/7' });
    expect(calls[3]).toMatchObject({ method: 'GET', location: '/api/exports/jobs/7/file', responseType: 'blob' });
  });

  it('reports an export that failed', async () => {
    (http.request as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(reply(new Blob(['']), 202, { Location: '/api/exports/jobs/7' }))
      .mockResolvedValueOnce(reply({ status: 'FAILED' }));
    await expect(resource.export({ format: 'csv', pollInterval: 0 })).rejects.toThrow(/failed/i);
  });

  it('gives up on an export that never ends', async () => {
    (http.request as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(reply(new Blob(['']), 202, { Location: '/api/exports/jobs/7' }))
      .mockResolvedValue(reply({ status: 'RUNNING' }));
    await expect(resource.export({ format: 'csv', pollInterval: 0, maxWait: 20 })).rejects.toThrow(/did not finish/i);
  });
});
