# @flashapi/client: Complete Guide

A step-by-step guide to using the SDK in a real project. Covers authentication, every feature, error handling, and framework integration with concrete, copy-pasteable examples.

---

## Table of Contents

- [What is this SDK?](#what-is-this-sdk)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [5-Minute Quickstart (end-to-end)](#5-minute-quickstart-end-to-end)
- [Entity naming - what string do I pass?](#entity-naming-what-string-do-i-pass)
- [Authentication](#authentication)
  - [No auth (public API)](#no-auth-public-api)
  - [Bearer token (JWT)](#bearer-token-jwt)
  - [API Key](#api-key)
  - [A token that expires](#a-token-that-expires)
  - [Changing credentials after creation](#changing-credentials-after-creation)
- [CRUD](#crud)
- [Pagination and sorting](#pagination-and-sorting)
- [Full-text search](#full-text-search)
- [Advanced filters](#advanced-filters)
- [Types from your server](#types-from-your-server)
- [What the server says of itself](#what-the-server-says-of-itself)
- [Relations (expand)](#relations-expand)
- [Soft delete and restore](#soft-delete-and-restore)
- [Bulk operations](#bulk-operations)
- [File import](#file-import)
- [File export](#file-export)
- [Figures](#figures)
- [Audit history](#audit-history)
- [Approving what an AI agent asks](#approving-what-an-ai-agent-asks)
- [Real-time WebSocket](#real-time-websocket)
- [Error handling](#error-handling)
- [Request cancellation](#request-cancellation)
- [Rate limiting](#rate-limiting)
- [Debug mode](#debug-mode)
- [CORS - the #1 frontend issue](#cors-the-1-frontend-issue)
- [Using with React](#using-with-react)
- [Using with Angular](#using-with-angular)
- [Using with Vue](#using-with-vue)
- [Using with Node.js (server-side)](#using-with-nodejs-server-side)
- [ESM vs CommonJS imports](#esm-vs-commonjs-imports)
- [UI components](#ui-components)
  - [Admin panel](#admin-panel)
  - [FlashTable](#flashtable)
  - [FlashForm](#flashform)
  - [FlashStats](#flashstats)
  - [FlashImport and FlashHistory](#flashimport-and-flashhistory)
  - [FlashApproval](#flashapproval)
  - [Styles and dark mode](#styles-and-dark-mode)
  - [Languages and words](#languages-and-words)
  - [With an older server](#with-an-older-server)
  - [Drawing it yourself](#drawing-it-yourself)
- [FAQ](#faq)

---

## What is this SDK?

`@flashapi/client` is a TypeScript HTTP client for any backend built with [FlashAPI](https://github.com/HackermanMe/flashapi) (Python) or [spring-flashapi](https://github.com/HackermanMe/spring-flashapi) (Java).

It handles:
- Type-safe requests and responses
- Automatic retry on 429/502/503/504 with exponential backoff + jitter
- Rate limit header parsing and respect for `Retry-After`
- Request timeout and cancellation via `AbortSignal`
- WebSocket real-time events with auto-reconnect
- Auth header injection (Bearer, API Key, or custom)

It does **NOT** handle:
- Login, register, OAuth flows - that's your app's responsibility
- Caching / deduplication - use React Query, SWR, or TanStack Query for that
- State management - it's a transport layer, not a store

---

## Prerequisites

Before using this SDK, you need:

1. **A running FlashAPI backend** - either:
   - Python: `pip install flashapi` ([docs](https://github.com/HackermanMe/flashapi))
   - Java: `io.github.hackermanme:spring-flashapi` ([docs](https://github.com/HackermanMe/spring-flashapi))

2. **Node.js 18+** (for native `fetch` support)

3. **If your frontend and backend run on different origins** (e.g. `localhost:3000` → `localhost:8000`), you must configure CORS on the backend. See [CORS section](#cors-the-1-frontend-issue).

---

## Installation

```bash
npm install @flashapi/client
```

Zero dependencies. Works in browsers and Node.js 18+.

---

## 5-Minute Quickstart (end-to-end)

Here's a minimal working example. Backend + frontend in under 2 minutes.

**1. Start a FlashAPI backend (Python):**

```bash
pip install flashapi uvicorn
```

```python
# main.py
from sqlalchemy import create_engine, Column, Integer, String, Float
from sqlalchemy.orm import DeclarativeBase
from flashapi.fastapi import FlashAPI

engine = create_engine("sqlite:///./demo.db")

class Base(DeclarativeBase):
    pass

class Product(Base):
    __tablename__ = "products"
    id = Column(Integer, primary_key=True)
    name = Column(String(100), nullable=False)
    price = Column(Float, nullable=False)

Base.metadata.create_all(bind=engine)

app = FlashAPI(models=[Product], engine=engine).app
```

```bash
uvicorn main:app --reload
# API running at http://localhost:8000/api/products
```

**2. Use the SDK:**

```typescript
import { FlashClient } from '@flashapi/client';

interface Product {
  id: number;
  name: string;
  price: number;
}

const client = new FlashClient({
  baseUrl: 'http://localhost:8000/api',
});

const products = client.entity<Product>('products');

// Create
const { data: created } = await products.create({ name: 'Keyboard', price: 79.99 });
console.log(created.id); // 1

// List
const { data, meta } = await products.list();
console.log(data);  // [{ id: 1, name: 'Keyboard', price: 79.99 }]
console.log(meta);  // { page: 0, size: 20, totalElements: 1, totalPages: 1 }
```

That's it. No config, no middleware, no boilerplate.

---

## Trailing slash

The SDK calls `{baseUrl}/{entity}`. Django's URLs end with a slash (`/api/products/`): set `trailingSlash: true`. With Spring, FastAPI and Flask leave it off (Flask answers `404` to a slash it does not know, FastAPI redirects).

```typescript
const client = new FlashClient({ baseUrl: 'http://localhost:8000/api', trailingSlash: true });
```

---

## Entity naming: what string do I pass?

```typescript
const products = client.entity<Product>('products');
//                                       ^^^^^^^^
//                                       This string = URL path segment
```

The string you pass to `.entity()` becomes the URL path: `{baseUrl}/{entity}`.

| You write | Requests go to |
|-----------|---------------|
| `client.entity('products')` | `http://localhost:8000/api/products` |
| `client.entity('order-items')` | `http://localhost:8000/api/order-items` |
| `client.entity('users')` | `http://localhost:8000/api/users` |

**How to know the right name:**
- **Python (FlashAPI)**: it's the `__tablename__` of your SQLAlchemy model, or the model class name lowercased + pluralized (depends on your config).
- **Java (spring-flashapi)**: it's the entity name lowercased + pluralized by default.
- **Easiest way**: check your backend's API. If `GET http://localhost:8000/api/products` returns data, use `'products'`.

---

## Authentication

### No auth (public API)

If the backend exposes public models (no `access` restriction):

```typescript
const client = new FlashClient({
  baseUrl: 'http://localhost:8000/api',
});
// No auth config needed - requests go without auth headers
```

### Bearer token (JWT)

The most common case. Your backend verifies a JWT in the `Authorization` header.

```typescript
const client = new FlashClient({
  baseUrl: 'http://localhost:8000/api',
  auth: { type: 'bearer', token: 'eyJhbGciOiJIUzI1NiIs...' },
});
// Every request sends: Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
```

**Where does the token come from?** You obtain it yourself - the SDK does NOT do login. Typical flow:

```typescript
// Step 1: Login (YOUR code, not the SDK)
const res = await fetch('http://localhost:8000/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'user@example.com', password: 'pass123' }),
});
const { access_token } = await res.json();

// Step 2: Create the FlashAPI client with that token
const client = new FlashClient({
  baseUrl: 'http://localhost:8000/api',
  auth: { type: 'bearer', token: access_token },
});

// Step 3: Use the SDK - auth is automatic
const orders = client.entity<Order>('orders');
const myOrders = await orders.list(); // Only returns YOUR orders (if backend uses scope="owner")
```

### API Key

For service-to-service or apps with static keys:

```typescript
const client = new FlashClient({
  baseUrl: 'http://localhost:8000/api',
  auth: { type: 'header', name: 'X-API-Key', value: 'key-abc123' },
});
// Every request sends: X-API-Key: key-abc123
```

### A token that expires

Give a function: it is called for every request and for the WebSocket, so the last token is always the one used. `onUnauthorized` is called when the server answers 401. Answer `true` once you have a new token, and the request is sent again, once:

```typescript
const client = new FlashClient({
  baseUrl: 'http://localhost:8000/api',
  auth: { type: 'bearer', token: () => localStorage.getItem('access_token') },
  onUnauthorized: async () => {
    const res = await fetch('http://localhost:8000/auth/refresh', { method: 'POST', credentials: 'include' });
    if (!res.ok) return false;               // the caller receives the 401
    localStorage.setItem('access_token', (await res.json()).access_token);
    return true;
  },
});
```

Ten requests refused at the same time ask for one new token, not ten. Use `fetch` in `onUnauthorized`, not the client itself. The function may be `async`, and `null` sends no token.

### Changing credentials after creation

`token: getToken()` is read once, `token: () => getToken()` is read for every request. For any other header, use `type: 'custom'`:

```typescript
const client = new FlashClient({
  baseUrl: 'http://localhost:8000/api',
  auth: {
    type: 'custom',
    interceptor: (headers) => {
      headers.set('X-API-Key', currentKey()); // called for every request
      return headers;
    },
  },
});
```

---

## CRUD

```typescript
interface Product {
  id: number;
  name: string;
  price: number;
  category: string;
  available: boolean;
}

const products = client.entity<Product>('products');

// CREATE - returns { data: Product }
const { data: created } = await products.create({
  name: 'Mechanical keyboard',
  price: 89.99,
  category: 'electronics',
  available: true,
});
console.log(created.id); // 42

// READ one - returns { data: Product }
const { data: product } = await products.get(42);
console.log(product.name); // "Mechanical keyboard"

// UPDATE - returns { data: Product } with updated fields
const { data: updated } = await products.update(42, { price: 79.99 });
console.log(updated.price); // 79.99

// DELETE - returns nothing (HTTP 204)
await products.delete(42);
```

---

## Pagination and sorting

```typescript
// First page, 20 items (backend defaults)
const page1 = await products.list();

// Page 3 (0-indexed!), 50 items per page, sorted by price descending
const page3 = await products.list({
  page: 2,    // 0-indexed: page 0 = first page, page 2 = third page
  size: 50,
  sort: 'price,desc',
});

console.log(page3.meta);
// { page: 2, size: 50, totalElements: 342, totalPages: 7 }

// Every record, page after page:
for await (const product of products.iterate({ filters: { active: { eq: true } }, size: 100 })) {
  process(product);
}
```

**Pagination is 0-indexed**: `page: 0` is the first page, `page: 1` is the second, etc.

---

## Full-text search

```typescript
// Searches across all String fields in the model
const results = await products.list({ search: 'keyboard' });
// Finds products where name, category, description, etc. contain "keyboard"
```

---

## Advanced filters

11 operators are available:

```typescript
// Products between $50 and $200 in the "electronics" category
const filtered = await products.list({
  filters: {
    price: { gte: 50, lte: 200 },
    category: { eq: 'electronics' },
  },
});

// Name contains "pro" (case depends on backend DB)
const pro = await products.list({
  filters: { name: { contains: 'pro' } },
});

// Products in a set of categories
const selected = await products.list({
  filters: { category: { in: ['electronics', 'gaming', 'office'] } },
});

// Products with no description (null)
const noDesc = await products.list({
  filters: { description: { isnull: true } },
});

// Combine with search and sort
const complex = await products.list({
  search: 'wireless',
  filters: { price: { lte: 100 } },
  sort: 'price,asc',
  page: 0,
  size: 10,
});
```

**All operators:**

| Operator | Meaning | Example |
|----------|---------|---------|
| `eq` | Equals | `{ status: { eq: 'active' } }` |
| `neq` | Not equals | `{ status: { neq: 'deleted' } }` |
| `gt` | Greater than | `{ price: { gt: 100 } }` |
| `gte` | Greater than or equal | `{ price: { gte: 100 } }` |
| `lt` | Less than | `{ stock: { lt: 5 } }` |
| `lte` | Less than or equal | `{ stock: { lte: 0 } }` |
| `contains` | Contains substring | `{ name: { contains: 'phone' } }` |
| `startswith` | Starts with | `{ name: { startswith: 'iPhone' } }` |
| `endswith` | Ends with | `{ email: { endswith: '@gmail.com' } }` |
| `isnull` | Is null / is not null | `{ deletedAt: { isnull: true } }` |
| `in` | In list | `{ category: { in: ['a', 'b'] } }` |

---

## Types from your server

`flashapi-types` reads the OpenAPI document of the server and writes the interfaces for you:

```bash
npx @flashapi/client http://localhost:8080/api/docs/openapi.json -o src/entities.ts
```

| Server | Address of the document |
|--------|------------------------|
| Spring | `/api/docs/openapi.json` |
| FastAPI | `/openapi.json` |
| Flask, Django | `/api/openapi.json` |

```typescript
import { FlashClient } from '@flashapi/client';
import type { Entities } from './entities';

const client = new FlashClient<Entities>({ baseUrl: 'http://localhost:8080/api' });
const products = client.entity('products');              // the name is completed and checked

await products.create({ name: 'Desk' });                 // a missing required field does not compile
await products.list({ filters: { price: { gte: 10 } } }); // neither does a field that does not exist
```

If the document is protected, add `-H "Authorization: Bearer ..."`. In CI, `--check` fails when the file no longer matches the server.

It needs spring-flashapi 6 or python-flashapi 0.6, or later. With older servers, write the interfaces yourself: `client.entity<Product>('products')`.

---

## What the server says of itself

```typescript
const entities = await client.describe();
// [{ name: 'Product', path: 'products', key: 'id', operations: ['list', 'create', 'update'], fields: [{ name: 'price', type: 'number', ... }] }]
```

For each entity the signed-in user may see: its fields, their limits, its relations, and what this user may do. The [UI components](#ui-components) are built on it. The answer is kept: ask again with `client.describe({ fresh: true })`, for example after another user signs in. It is `null` with a server that does not know how (before spring-flashapi 6 and python-flashapi 0.6).

---

## Relations (expand)

If the backend has relationships configured (e.g., Product → Category):

```typescript
// Load product with its category included in the response
const { data } = await products.get(42, { expand: 'category' });

// Multiple relations
const { data } = await products.get(42, { expand: ['category', 'reviews'] });

// Works on list too
const result = await products.list({ expand: 'category', page: 0 });
```

---

## Soft delete and restore

If the backend has `soft_delete=True` on the model:

```typescript
// Delete (soft) - marked as deleted, not destroyed
await products.delete(42);

// List deleted items
const trash = await products.list({ deleted: true });
console.log(trash.data); // Products in the "trash"

// Restore
await products.restore(42); // Back to normal list
```

---

## Bulk operations

```typescript
// Create multiple items at once
const result = await products.bulkCreate([
  { name: 'Mouse', price: 29.99, category: 'electronics', available: true },
  { name: 'Mousepad', price: 14.99, category: 'accessories', available: true },
  { name: 'Webcam', price: 59.99, category: 'electronics', available: false },
]);
console.log(result.meta); // { total: 3, succeeded: 3, failed: 0 }
console.log(result.data); // The 3 created products with their IDs

// Update multiple
const updated = await products.bulkUpdate([
  { id: 1, price: 24.99 },
  { id: 2, price: 12.99 },
  { id: 3, available: true },
]);

// Delete multiple
const deleted = await products.bulkDelete([1, 2, 3]);
console.log(deleted.meta); // { total: 3, succeeded: 3, failed: 0 }
```

Every write takes `{ idempotencyKey }` before the signal, so that a repeated request counts once:

```typescript
await products.bulkCreate(items, { idempotencyKey: crypto.randomUUID() });
await products.update(1, { price: 24.99 }, { idempotencyKey: key });
```

A request that sends more items than the server accepts is refused with `413` (`TOO_MANY_ITEMS`).

---

## File import

The entity must be `importable` on the server. The first row of the file names the fields:

```typescript
const template = await products.importTemplate('xlsx');          // an empty file with the right columns

const dry = await products.import(file, { dryRun: true });       // check every row, write nothing
console.log(dry.errors);  // [{ row: 3, column: 'price', code: 'INVALID_NUMBER', message: '...' }]

const report = await products.import(file, { mode: 'partial' }); // keep the valid rows
console.log(report); // { dryRun: false, total: 120, imported: 118, errors: [...] }
```

`row` is the row of the spreadsheet, the header being row 1. With the default `mode: 'all'`, one bad row refuses the whole file: nothing is written and `imported` is `0`, but you still get the report. A file the server cannot use at all (unknown column, not UTF-8, too many rows) throws an `HttpError` with a `code` such as `UNKNOWN_COLUMN` or `TOO_MANY_ROWS`.

---

## File export

```typescript
// Export as CSV
const csvBlob = await products.export({ format: 'csv' });

// Export as XLSX with filters (only products > $100); `search`, `sort` and `fields` work too
const xlsxBlob = await products.export({
  format: 'xlsx',
  filters: { price: { gte: 100 } },
  sort: 'name,asc',
});

// Download in the browser
function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

downloadBlob(xlsxBlob, 'products.xlsx');
```

Available formats: `'csv'`, `'xlsx'`, `'pdf'`. `fields: ['name', 'price']` keeps only those columns (Python backends).

A Spring backend may run a large export in the background. `export()` then waits for the job and gives you the file; `pollInterval` (default 1000 ms) and `maxWait` (default 5 minutes) tune the wait, and the signal cancels it.

---

## Figures

How many records, and what their numbers add up to. The database does the work: no record is loaded.

```typescript
const { data, meta } = await client.entity<Order>('orders').stats({
  groupBy: 'status',
  metrics: ['sum:total', 'avg:total'],
  filters: { created_at: { gte: '2026-01-01' } },
});
// data: [{ group: 'PAID', count: 12, sum: { total: 340.5 }, avg: { total: 28.375 } }, ...]
// meta: { total: 15, truncated: false }

// per month, for a chart
await client.entity('orders').stats({ groupBy: 'created_at:month', metrics: ['sum:total'] });
```

- `groupBy` is a field, the key of a relation (`category_id`), or a date with `:day`, `:month` or `:year`. Without it, one row covers everything.
- `metrics`: `sum:`, `avg:`, `min:` or `max:` and a field that is a number. The count is always there.
- `filters`, `search` and `deleted` are those of `list`, and so are the rights.
- The largest groups come first, dates come in order. `sort: 'sum:total,desc'` changes that, `size` says how many groups to receive (100, at most 1000). `meta.truncated` is true when there are more.
- A period without any record is not in the answer.

It needs spring-flashapi 6 or python-flashapi 0.6, or later. [`FlashStats`](#flashstats) draws them.

---

## Audit history

If the backend has `audit=True` on the model:

```typescript
const history = await products.history(42);

console.log(history.data); // the latest change first (oldest first before python-flashapi 0.6)
// [
//   {
//     action: 'UPDATE',
//     entityType: 'Product',
//     entityId: '42',
//     timestamp: '2026-08-03T11:30:00Z',
//     performedBy: 'admin',
//     via: 'mcp: my-agent/1.0',   ← an AI agent did it for admin, empty or absent otherwise
//     changes: {
//       price: { from: 89.99, to: 79.99 }   ← shows old and new value
//     }
//   },
//   {
//     action: 'CREATE',
//     entityType: 'Product',
//     entityId: '42',
//     timestamp: '2026-08-03T10:00:00Z',
//     performedBy: 'admin',
//     changes: null   ← null on creation (no "before" state)
//   }
// ]
```

---

## Approving what an AI agent asks

On a server with its MCP server on, an agent that deletes a record receives an `approval_url` to give to its user. The page of the server is enough when users sign in with cookies. When they sign in with a token, use [`FlashApproval`](#flashapproval), or your own screen:

```typescript
const token = new URL(approvalUrl).searchParams.get('token')!;

const asked = await client.approvals.get(token);
// { tool: 'delete_product', arguments: { id: 42 }, requestedBy: 'ann', client: 'my-agent/1.0', expiresAt: 1767000000 }

await client.approvals.approve(token); // done, with the rights of the signed-in user
```

To refuse, do nothing: the request expires. A `CONCURRENT_UPDATE` means that the record changed since: the agent must ask again.

---

## Real-time WebSocket

```typescript
// Listen to ALL entity events across the entire API
const unsub = client.subscribe('/topic/entities', (event) => {
  console.log(event.type);       // 'ENTITY_CREATED' | 'ENTITY_UPDATED' | 'ENTITY_DELETED' | 'ENTITY_RESTORED'
  console.log(event.entity);     // 'Product', 'Order', etc.
  console.log(event.data);       // The created/updated object
  console.log(event.timestamp);  // '2026-08-03T10:00:00Z'
});

// Listen to events for a SPECIFIC entity type
const unsubProducts = client.entity<Product>('products').subscribe((event) => {
  if (event.type === 'ENTITY_CREATED') {
    console.log('New product:', event.data.name);
  }
  if (event.type === 'ENTITY_UPDATED') {
    console.log('Updated:', event.data.id, '→', event.data.price);
  }
});

// Stop listening (call the returned function)
unsubProducts();

// Clean up everything when leaving the app
client.dispose();
```

**Key behaviors:**
- **Lazy connection**: WebSocket connects only when you call `subscribe()`. No waste if unused.
- **Auto-reconnect**: If the connection drops (network issue, server restart), the SDK reconnects with exponential backoff and re-sends all subscriptions.
- **Auto-disconnect**: When all subscriptions are removed, the WebSocket closes.
- **Topic format**: `/topic/entities` (all) or `/topic/products`, the name of the URL. Before spring-flashapi 6 and python-flashapi 0.6, it was the name of the class: `client.subscribe('/topic/product', ...)`.
- **Connection state**: `client.onConnection((connected) => ...)` tells when it opens and closes.
- **Authentication**: If your client uses `type: 'bearer'`, the token is automatically sent as a `?token=` query parameter during the WebSocket handshake. Your backend should validate it on connection (e.g. Django Channels `connect()` or Spring `HandshakeInterceptor`).

---

## Error handling

```typescript
import { HttpError, RateLimitError, TimeoutError, NetworkError } from '@flashapi/client';

try {
  await products.get(9999);
} catch (error) {
  if (error instanceof HttpError) {
    // Server returned an error (4xx or 5xx)
    console.log(error.status);         // 404
    console.log(error.message);        // "Product not found" (written for the user, in their language)
    console.log(error.code);           // "NOT_FOUND": a code never changes, decide on it
    console.log(error.details);        // refused fields: [{ field: 'price', message: '...' }]
    console.log(error.correlationId);  // identifies the request in the logs of the server
    console.log(error.body);           // the whole problem document (RFC 9457)

    switch (error.status) {
      case 401: // Token invalid or expired → redirect to login
        window.location.href = '/login';
        break;
      case 403: // Authenticated but insufficient permissions
        alert('You do not have access to this resource');
        break;
      case 404: // Resource not found (or cross-tenant access blocked)
        alert('Not found');
        break;
    }
  }

  if (error instanceof RateLimitError) {
    // Server returned 429 even after automatic retries
    console.log(error.rateLimit.limit);     // 100
    console.log(error.rateLimit.remaining); // 0
    console.log(error.retryAfter);          // 60 (seconds to wait)
  }

  if (error instanceof TimeoutError) {
    // Request took longer than the configured timeout
    console.log(error.timeout); // 30000 (ms)
  }

  if (error instanceof NetworkError) {
    // Cannot reach the server (DNS failure, no internet, server down)
    console.log(error.originalCause); // The underlying fetch error
  }
}
```

FlashAPI backends answer every refusal with an `application/problem+json` document. A backend older than that only sends `{ error, status }`: `message` and `status` still work, `code` is `undefined` and `details` is empty. A form from `FlashForm` or `useForm` shows `details` under their inputs by itself.

**Error hierarchy:**
```
FlashError (base)
├── HttpError          (any non-2xx response from server)
│   └── RateLimitError (429 specifically, after all retries exhausted)
├── TimeoutError       (request exceeded timeout)
└── NetworkError       (couldn't reach the server at all)
```

---

## Request cancellation

Use `AbortSignal` (the standard Web API) to cancel in-flight requests.

```typescript
const controller = new AbortController();

// Pass signal as the last argument to any method
const promise = products.list({ search: 'key' }, controller.signal);

// Cancel the request
controller.abort();
// The promise rejects with a DOMException (name: 'AbortError')
```

**Practical example - search with debounce:**

```typescript
let currentController: AbortController | null = null;

async function onSearchInput(query: string) {
  // Cancel the previous in-flight search
  currentController?.abort();
  currentController = new AbortController();

  try {
    const results = await products.list(
      { search: query },
      currentController.signal,
    );
    renderResults(results.data);
  } catch (error) {
    // AbortError is expected when we cancel - ignore it
    if (error instanceof DOMException && error.name === 'AbortError') return;
    throw error;
  }
}
```

---

## Rate limiting

The SDK handles 429 responses automatically:

1. Receives HTTP 429 from the server
2. Reads the `Retry-After` header (or computes exponential backoff with jitter)
3. Waits
4. Retries the request

This repeats up to `retries` times (default: 3). If still 429 after all retries, a `RateLimitError` is thrown.

**You don't need to do anything.** It just works.

Configure retry behavior:
```typescript
const client = new FlashClient({
  baseUrl: 'http://localhost:8000/api',
  retries: 5,       // 5 attempts instead of 3
  timeout: 60000,   // 60s timeout instead of 30s
});
```

---

## Debug mode

Enable debug logging to see what the SDK is doing:

```typescript
const client = new FlashClient({
  baseUrl: 'http://localhost:8000/api',
  debug: true,
});
```

Output (in browser console or Node.js stderr):
```
[flashapi] GET products { attempt: 0 }
[flashapi] GET products/42 { attempt: 0 }
[flashapi] POST products { attempt: 0 }
[flashapi] Rate limited, retrying in 1523ms
[flashapi] GET products { attempt: 1 }
[flashapi:ws] Connecting...
[flashapi:ws] Connected
[flashapi:ws] Disconnected
[flashapi:ws] Reconnecting in 1200ms (attempt 1)
```

Custom logger:
```typescript
const client = new FlashClient({
  baseUrl: 'http://localhost:8000/api',
  debug: true,
  logger: (message, context) => {
    myLoggingService.log(message, context);
  },
});
```

---

## CORS: the #1 frontend issue

If your frontend runs on a different origin than your backend (e.g., `http://localhost:3000` → `http://localhost:8000`), the browser will block requests unless the backend sends CORS headers.

**Symptom:** You see `TypeError: Failed to fetch` or `CORS policy` errors in the browser console. The SDK throws a `NetworkError`.

**Solution: configure CORS on your backend.** This is NOT something the SDK can fix.

**Python (FastAPI):**
```python
from fastapi.middleware.cors import CORSMiddleware

app = flash.app
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],  # Your frontend URL
    allow_methods=["*"],
    allow_headers=["*"],
)
```

**Python (Django):**
```bash
pip install django-cors-headers
```
```python
# settings.py
INSTALLED_APPS = [..., "corsheaders"]
MIDDLEWARE = ["corsheaders.middleware.CorsMiddleware", ...]
CORS_ALLOWED_ORIGINS = ["http://localhost:3000"]
```

**Python (Flask):**
```bash
pip install flask-cors
```
```python
from flask_cors import CORS
CORS(app, origins=["http://localhost:3000"])
```

**Java (Spring Boot):**
The spring-flashapi library handles this - check its docs.

---

## Using with React

**Basic (useEffect):**
```tsx
import { useState, useEffect } from 'react';
import { FlashClient } from '@flashapi/client';

// Create the client ONCE, outside components
const client = new FlashClient({
  baseUrl: 'http://localhost:8000/api',
  auth: {
    type: 'custom',
    interceptor: (headers) => {
      const token = localStorage.getItem('token');
      if (token) headers.set('Authorization', `Bearer ${token}`);
      return headers;
    },
  },
});

interface Product {
  id: number;
  name: string;
  price: number;
}

function ProductList() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const resource = client.entity<Product>('products');

    resource.list({ page: 0, size: 20 }, controller.signal)
      .then(result => {
        setProducts(result.data);
        setLoading(false);
      })
      .catch(err => {
        if (err.name === 'AbortError') return; // Component unmounted
        setError(err.message);
        setLoading(false);
      });

    return () => controller.abort(); // Cleanup on unmount
  }, []);

  if (loading) return <p>Loading...</p>;
  if (error) return <p>Error: {error}</p>;

  return (
    <ul>
      {products.map(p => <li key={p.id}>{p.name} - ${p.price}</li>)}
    </ul>
  );
}
```

**With TanStack Query (recommended for production apps):**
```tsx
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

const resource = client.entity<Product>('products');

function ProductList() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['products', { page: 0 }],
    queryFn: ({ signal }) => resource.list({ page: 0, size: 20 }, signal),
  });

  if (isLoading) return <p>Loading...</p>;
  if (error) return <p>Error: {error.message}</p>;

  return (
    <ul>
      {data!.data.map(p => <li key={p.id}>{p.name} - ${p.price}</li>)}
    </ul>
  );
}

function CreateProductButton() {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: (product: Partial<Product>) => resource.create(product),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });

  return (
    <button onClick={() => mutation.mutate({ name: 'New', price: 9.99 })}>
      Add product
    </button>
  );
}
```

**With `useFlashEntity` (all-in-one hook with real-time + optimistic updates):**

```tsx
import { FlashClient } from '@flashapi/client';
import { useFlashEntity } from '@flashapi/client/react';

const client = new FlashClient({
  baseUrl: 'http://localhost:8000/api/v1',
  auth: { type: 'bearer', token: localStorage.getItem('token')! },
});

interface Product {
  id: number;
  name: string;
  price: number;
}

function ProductPage() {
  const products = useFlashEntity<Product>(client, 'products', {
    realtime: true,     // auto-updates via WebSocket on CRUD events
    optimistic: true,   // instant UI update before server confirms
  });

  useEffect(() => { products.list(); }, []);

  if (products.isLoading) return <p>Loading...</p>;
  if (products.error) return <p>Error: {products.error.message}</p>;

  return (
    <div>
      <button
        onClick={() => products.create({ name: 'Widget', price: 19.99 })}
        disabled={products.isMutating}
      >
        Add Product
      </button>

      <input
        type="text"
        placeholder="Search..."
        onChange={(e) => products.setSearch(e.target.value)}
      />

      <ul>
        {products.data.map(p => (
          <li key={p.id}>
            {p.name} - ${p.price}
            <button onClick={() => products.update(p.id, { price: p.price + 1 })}>+$1</button>
            <button onClick={() => products.remove(p.id)}>Delete</button>
          </li>
        ))}
      </ul>

      {products.meta && (
        <div>
          Page {(products.meta.page ?? 0) + 1} of {products.meta.totalPages}
          <button onClick={() => products.setPage((products.meta!.page ?? 0) + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
```

`useFlashEntity` features:
- **Real-time**: when `realtime: true`, WebSocket events (`ENTITY_CREATED`, `ENTITY_UPDATED`, `ENTITY_DELETED`) automatically update the local data without refetching.
- **Optimistic updates**: when `optimistic: true`, `create()`, `update()`, `remove()` update the UI instantly. If the server rejects, it auto-rollbacks.
- **Debounced search**: `setSearch()` is internally debounced (300ms) - safe to call on every keystroke.
- **Polling fallback**: pass `pollInterval: 5000` instead of `realtime` for backends without WebSocket.
- **Pagination/sort/filter**: `setPage()`, `setSort()`, `setFilters()` trigger automatic refetch.

---

## Using with Angular

Angular uses the SDK's core directly (no sub-path import needed). Wrap `FlashClient` in an Angular service for dependency injection:

**Step 1 - Create a service:**

```typescript
// src/app/services/flash.service.ts
import { Injectable } from '@angular/core';
import { FlashClient, EntityResource } from '@flashapi/client';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class FlashService {
  private readonly client: FlashClient;

  constructor() {
    this.client = new FlashClient({
      baseUrl: environment.apiUrl,  // e.g. 'http://localhost:8000/api/v1'
      auth: {
        type: 'custom',
        interceptor: (headers) => {
          const token = localStorage.getItem('access_token');
          if (token) headers.set('Authorization', `Bearer ${token}`);
          return headers;
        },
      },
    });
  }

  entity<T>(name: string): EntityResource<T> {
    return this.client.entity<T>(name);
  }

  get ws() {
    return this.client;
  }
}
```

**Step 2 - Use in a component with debounced search:**

```typescript
// src/app/pages/students/students.component.ts
import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged, switchMap } from 'rxjs/operators';
import { FlashService } from '../../services/flash.service';
import type { ListResponse } from '@flashapi/client';

interface Student {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  grade: number;
}

@Component({
  selector: 'app-students',
  template: `
    <div class="students-page">
      <input
        type="text"
        placeholder="Search students..."
        (input)="onSearch($event)"
      />

      <table *ngIf="!loading">
        <thead>
          <tr>
            <th (click)="toggleSort('last_name')">Last Name</th>
            <th (click)="toggleSort('first_name')">First Name</th>
            <th>Email</th>
            <th (click)="toggleSort('grade')">Grade</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let student of students">
            <td>{{ student.last_name }}</td>
            <td>{{ student.first_name }}</td>
            <td>{{ student.email }}</td>
            <td>{{ student.grade }}</td>
            <td>
              <button (click)="edit(student)">Edit</button>
              <button (click)="delete(student)">Delete</button>
            </td>
          </tr>
        </tbody>
      </table>

      <p *ngIf="loading">Loading...</p>
      <p *ngIf="!loading && students.length === 0">No students found.</p>

      <div class="pagination" *ngIf="totalPages > 1">
        <button (click)="setPage(page - 1)" [disabled]="page === 0">Previous</button>
        <span>Page {{ page + 1 }} of {{ totalPages }}</span>
        <button (click)="setPage(page + 1)" [disabled]="page >= totalPages - 1">Next</button>
      </div>
    </div>
  `,
})
export class StudentsComponent implements OnInit, OnDestroy {
  students: Student[] = [];
  loading = true;
  page = 0;
  totalPages = 0;
  sort = 'last_name,asc';
  private search$ = new Subject<string>();
  private currentSearch = '';
  private abortController: AbortController | null = null;
  private resource = this.flash.entity<Student>('students');

  constructor(private flash: FlashService) {}

  ngOnInit(): void {
    // Debounced search - only fires after 300ms of inactivity
    this.search$.pipe(
      debounceTime(300),
      distinctUntilChanged(),
    ).subscribe(query => {
      this.currentSearch = query;
      this.page = 0;
      this.fetchData();
    });

    this.fetchData();
  }

  ngOnDestroy(): void {
    this.abortController?.abort();
    this.search$.complete();
  }

  onSearch(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.search$.next(value);
  }

  toggleSort(key: string): void {
    const [currentKey, currentDir] = this.sort.split(',');
    if (currentKey === key) {
      this.sort = `${key},${currentDir === 'asc' ? 'desc' : 'asc'}`;
    } else {
      this.sort = `${key},asc`;
    }
    this.fetchData();
  }

  setPage(page: number): void {
    if (page < 0 || page >= this.totalPages) return;
    this.page = page;
    this.fetchData();
  }

  async delete(student: Student): Promise<void> {
    if (!confirm(`Delete ${student.first_name} ${student.last_name}?`)) return;
    await this.resource.delete(student.id);
    this.fetchData();
  }

  edit(student: Student): void {
    // Navigate to edit page
  }

  private async fetchData(): Promise<void> {
    this.abortController?.abort();
    this.abortController = new AbortController();
    this.loading = true;

    try {
      const result = await this.resource.list(
        {
          page: this.page,
          size: 20,
          sort: this.sort,
          search: this.currentSearch || undefined,
        },
        this.abortController.signal,
      );

      this.students = result.data;
      this.totalPages = result.meta.totalPages;
      this.loading = false;
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      this.loading = false;
      console.error('Failed to load students:', err.message);
    }
  }
}
```

**Key points for Angular:**
- Use RxJS `debounceTime(300)` + `distinctUntilChanged()` to prevent multiple requests while typing
- Abort the previous request in `fetchData()` before starting a new one - this guarantees only the latest search result is shown
- The SDK handles trailing slashes automatically - no need for Angular interceptors
- Create the `FlashClient` once inside a service, not per-component

**Step 3 - Create form (reactive forms):**

```typescript
// src/app/pages/students/student-form.component.ts
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { FlashService } from '../../services/flash.service';

@Component({
  selector: 'app-student-form',
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()">
      <div>
        <label>First Name *</label>
        <input formControlName="first_name" />
        <span *ngIf="form.get('first_name')?.errors?.['required'] && form.get('first_name')?.touched">
          Required
        </span>
      </div>
      <div>
        <label>Last Name *</label>
        <input formControlName="last_name" />
      </div>
      <div>
        <label>Email *</label>
        <input formControlName="email" type="email" />
      </div>
      <div>
        <label>Grade</label>
        <input formControlName="grade" type="number" />
      </div>
      <button type="submit" [disabled]="form.invalid || submitting">
        {{ isEdit ? 'Save' : 'Create' }}
      </button>
    </form>
  `,
})
export class StudentFormComponent implements OnInit {
  form!: FormGroup;
  isEdit = false;
  submitting = false;
  private studentId?: number;
  private resource = this.flash.entity<any>('students');

  constructor(
    private fb: FormBuilder,
    private flash: FlashService,
    private route: ActivatedRoute,
    private router: Router,
  ) {}

  ngOnInit(): void {
    this.form = this.fb.group({
      first_name: ['', Validators.required],
      last_name: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      grade: [null, [Validators.min(0), Validators.max(20)]],
    });

    const id = this.route.snapshot.params['id'];
    if (id) {
      this.isEdit = true;
      this.studentId = +id;
      this.loadStudent(this.studentId);
    }
  }

  private async loadStudent(id: number): Promise<void> {
    const result = await this.resource.get(id);
    this.form.patchValue(result.data);
  }

  async submit(): Promise<void> {
    if (this.form.invalid) return;
    this.submitting = true;

    try {
      if (this.isEdit) {
        await this.resource.update(this.studentId!, this.form.value);
      } else {
        await this.resource.create(this.form.value);
      }
      this.router.navigate(['/students']);
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    } finally {
      this.submitting = false;
    }
  }
}
```

**Step 4 - Bulk operations & export:**

```typescript
// In any component
async bulkDelete(selectedIds: number[]): Promise<void> {
  if (!confirm(`Delete ${selectedIds.length} students?`)) return;
  const result = await this.resource.bulkDelete(selectedIds);
  console.log(`Deleted: ${result.meta.succeeded}/${result.meta.total}`);
  this.fetchData();
}

async exportStudents(): Promise<void> {
  const blob = await this.resource.export({ format: 'xlsx' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'students.xlsx';
  a.click();
  URL.revokeObjectURL(url);
}
```

**Step 5 - Real-time updates with WebSocket:**

```typescript
// In a component or service
import { Unsubscribe } from '@flashapi/client';

export class StudentsComponent implements OnInit, OnDestroy {
  private unsubscribe?: Unsubscribe;

  ngOnInit(): void {
    this.fetchData();

    // Auto-refresh when another user creates/updates/deletes a student
    this.unsubscribe = this.flash.ws.subscribe<Student>('students', (event) => {
      console.log(`${event.type}: ${event.data.first_name}`);
      this.fetchData();
    });
  }

  ngOnDestroy(): void {
    this.unsubscribe?.();
    this.abortController?.abort();
  }
}
```

---

## Using with Vue

```vue
<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import { FlashClient } from '@flashapi/client';

const client = new FlashClient({
  baseUrl: 'http://localhost:8000/api',
  auth: {
    type: 'custom',
    interceptor: (headers) => {
      const token = localStorage.getItem('token');
      if (token) headers.set('Authorization', `Bearer ${token}`);
      return headers;
    },
  },
});

interface Product {
  id: number;
  name: string;
  price: number;
}

const products = ref<Product[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const controller = new AbortController();

onMounted(async () => {
  try {
    const resource = client.entity<Product>('products');
    const result = await resource.list({ page: 0 }, controller.signal);
    products.value = result.data;
  } catch (err: any) {
    if (err.name !== 'AbortError') {
      error.value = err.message;
    }
  } finally {
    loading.value = false;
  }
});

onUnmounted(() => controller.abort());
</script>

<template>
  <p v-if="loading">Loading...</p>
  <p v-else-if="error">Error: {{ error }}</p>
  <ul v-else>
    <li v-for="p in products" :key="p.id">{{ p.name }} - ${{ p.price }}</li>
  </ul>
</template>
```

---

## Using with Node.js (server-side)

For scripts, cron jobs, or a backend calling another FlashAPI backend:

```typescript
import { FlashClient } from '@flashapi/client';

const client = new FlashClient({
  baseUrl: 'http://production-server:8080/api',
  auth: { type: 'header', name: 'X-API-Key', value: process.env.FLASHAPI_KEY! },
});

// Example: iterate all pages
async function exportAllProducts() {
  const products = client.entity<Product>('products');
  const allProducts: Product[] = [];

  let page = 0;
  let totalPages = 1;

  while (page < totalPages) {
    const result = await products.list({ page, size: 100 });
    allProducts.push(...result.data);
    totalPages = result.meta.totalPages;
    page++;
  }

  return allProducts;
}
```

**WebSocket in Node.js (Node < 21 has no native WebSocket):**

```bash
npm install ws
```

```typescript
import WebSocket from 'ws';
import { FlashClient } from '@flashapi/client';

const client = new FlashClient({
  baseUrl: 'http://localhost:8000/api',
  webSocketConstructor: WebSocket as unknown as typeof globalThis.WebSocket,
});

client.subscribe('/topic/products', (event) => {
  console.log('Event:', event.type, event.data);
});
```

Node.js 21+ has native WebSocket - no extra package needed.

---

## ESM vs CommonJS imports

**ESM (recommended - default for modern projects):**
```typescript
import { FlashClient, HttpError } from '@flashapi/client';
```

**CommonJS (legacy Node.js projects):**
```javascript
const { FlashClient, HttpError } = require('@flashapi/client');
```

Both formats are included in the package. Your bundler/runtime picks the right one automatically.

---

## UI components

Tables, forms and a whole admin panel for **React** and **Vue**, in the same package. The server says what the fields are, what they accept and what the signed-in user may do, so the screens build themselves and follow your models when they change.

| Component | What it shows |
|-----------|---------------|
| `FlashAdmin` | The admin panel of every entity the user may see |
| `FlashTable` | The records of one entity: search, filters, sort, pages, export, import, create, edit, delete, restore, history, live updates |
| `FlashForm` | Creates or edits one record |
| `FlashStats` | A chart of the records: how many per group, or what their numbers add up to |
| `FlashImport` | Imports a CSV or Excel file: template, check, then import |
| `FlashHistory` | Who changed what in a record |
| `FlashApproval` | The page where a user approves what an AI agent asked |

They need `react` 18 or later, or `vue` 3.3 or later. The server needs spring-flashapi 6 or python-flashapi 0.6 to describe itself; [with an older server](#with-an-older-server), give the columns and the fields yourself.

### Admin panel

```tsx
// React
import { FlashClient } from '@flashapi/client';
import { FlashAdmin } from '@flashapi/client/react';
import '@flashapi/client/styles.css';

const client = new FlashClient({
  baseUrl: 'http://localhost:8080/api',
  auth: { type: 'bearer', token: () => localStorage.getItem('token') },
});

export const Admin = () => <FlashAdmin client={client} title="My shop" />;
```

```vue
<!-- Vue -->
<script setup lang="ts">
import { FlashAdmin } from '@flashapi/client/vue';
import '@flashapi/client/styles.css';
import { client } from './client';
</script>

<template>
  <FlashAdmin :client="client" title="My shop" />
</template>
```

A user who may only read sees no "Add" button, and an entity they may not list is not in the menu. These are only screens: the server checks every request, whatever the interface shows.

| Prop | Description |
|------|-------------|
| `client` | Your `FlashClient` (required) |
| `title` | Shown above the menu |
| `entities` | The entities to show, in that order: `['orders', 'products']`. Default: all those the user may list |
| `entity`, `onEntityChange` | The entity on screen, and the call when the user picks another one: keep it in the address of your page |
| `tables` | Options of `FlashTable`, by entity: `{ products: { columns: ['name', 'price'], pageSize: 50 } }` |
| `lang`, `labels`, `messages`, `className` | See [languages and words](#languages-and-words) |

In Vue, `onEntityChange` is also the event `@entity-change`, and so on for every `on...` prop.

### FlashTable

```tsx
<FlashTable client={client} entity="products" />
```

This is a full table. Everything the server allows is on: set a feature to `false` to remove it. Name the columns to choose them, and change the ones you want:

```tsx
<FlashTable<Product>
  client={client}
  entity="products"
  columns={['name', { key: 'price', label: 'Price (EUR)' }, 'category']}
  cells={{ price: (value) => `${value.toFixed(2)} €` }}
  importable={false}
/>
```

In Vue, a slot draws the cells of a column:

```vue
<FlashTable :client="client" entity="products" :columns="['name', 'price']">
  <template #cell-price="{ value, row }"><strong>{{ value }} €</strong></template>
</FlashTable>
```

Long texts and JSON values are not in an automatic list: name the column to show it.

#### Describing the columns yourself

When **every** column has a `label`, nothing is asked to the server, and every feature is off unless you set it to `true`:

```tsx
<FlashTable<Student>
  client={client}
  entity="students"
  columns={[
    { key: 'last_name', label: 'Last name', sortable: true },
    { key: 'grade', label: 'Grade', type: 'number', sortable: true, filterable: true },
    { key: 'status', label: 'Status', type: 'badge' },
    { key: 'enrolled_on', label: 'Enrolled', type: 'date' },
  ]}
  searchable
  deletable
  exportable
  defaultSort={{ key: 'last_name', direction: 'asc' }}
/>
```

| Column option | Description |
|---------------|-------------|
| `key`, `label` | The field, and its title |
| `type` | `text`, `number`, `date`, `datetime`, `boolean`, `badge`, `relation` or `json` |
| `sortable`, `filterable` | Sorts on a click, offers a filter |
| `filterKey` | The name the server filters on, when it is not the key: `category.id` |
| `options` | The values to choose from in the filter: `[{ value: 'NEW', label: 'New' }]` |
| `render` | `(value, row) => ...`, what to show in the cell |
| `width` | `'120px'`, `'20%'` |

#### Options

| Prop | Description |
|------|-------------|
| `searchable`, `searchDebounceMs` | The search box, and how long it waits while the user types (300 ms) |
| `filterable` | The filters |
| `paginated`, `pageSize` | Pages of 20 rows by default |
| `defaultSort`, `filters`, `expand` | The first sort, filters that always apply, relations to bring with the records |
| `creatable`, `editable`, `deletable` | Add, edit, delete |
| `restorable` | The deleted records, and how to restore them |
| `auditable` | The history of a record |
| `importable`, `exportable` | Files: CSV, Excel, and PDF for the export |
| `figures` | The chart of the records shown, see [FlashStats](#flashstats) |
| `bulkActions` | Checkboxes, and the deletion of several records |
| `realtime` | Follows what others write, through the WebSocket |
| `keyField` | The name of the key of the records. Default: what the server says, then `id`, then `tracking_id` |
| `actions` | Your own buttons on each row, see below. From three actions on, the first one stays in sight and a menu has the others |
| `onCreate`, `onEdit` | Called in place of the built-in form, to open your own page |
| `onDelete`, `confirmDelete`, `confirmBulkDelete` | Called in place of the built-in question. Answer `false` (or a promise of it) to keep the record |
| `emptyMessage`, `className`, `tableClassName` | A text, and CSS classes |

```tsx
<FlashTable<Invoice>
  client={client}
  entity="invoices"
  actions={[
    { key: 'send', label: 'Send', onClick: (invoice) => send(invoice), visible: (invoice) => invoice.status === 'pending' },
  ]}
  onEdit={(invoice) => navigate(`/invoices/${invoice.id}`)}
/>
```

### FlashForm

```tsx
<FlashForm client={client} entity="products" onSuccess={(product) => navigate(`/products/${product.id}`)} />
<FlashForm client={client} entity="products" id={42} />
```

The second one loads the record 42 and edits it. Only what the user changed is sent. The limits of the model (required, length, minimum, maximum, choices) are checked before the request, and what the server refuses is shown under the field.

| Prop | Description |
|------|-------------|
| `fields` | Default: all those the user may write. Name them, or change some: `['name', { key: 'price', help: 'Without tax' }]` |
| `mode`, `id`, `initialData` | `create` or `edit`. An `id` alone means edit, and the form loads the record |
| `onSuccess`, `onError`, `onCancel` | After the answer of the server, or when the user gives up |
| `submitLabel`, `cancelLabel` | The words of the buttons |

When every field has a `label`, nothing is asked to the server:

```tsx
<FlashForm<Student>
  client={client}
  entity="students"
  fields={[
    { key: 'last_name', label: 'Last name', required: true, maxLength: 80 },
    { key: 'email', label: 'Email', type: 'email' },
    { key: 'grade', label: 'Grade', type: 'number', min: 0, max: 20 },
    { key: 'classroom_id', label: 'Classroom', type: 'relation', entity: 'classrooms', display: 'name' },
  ]}
/>
```

Types: `text`, `number`, `email`, `password`, `date`, `time`, `datetime`, `textarea`, `select` (with `options`), `checkbox`, `relation` (with `entity`, and a search when there are many records) and `json`.

### FlashStats

The table opens it with the button *Figures*, on the records it shows. In your own page:

```tsx
<FlashStats client={client} entity="orders" />
<FlashStats client={client} entity="orders" groupBy="created_at:month" metric="sum:total" filters={{ status: { eq: 'PAID' } }} />
```

The user chooses what to count and per what. What you give as `groupBy` or `metric` is fixed, and is not offered. Dates are drawn in the order of time, the empty periods included, with the same numbers as a table under them. The other props are `search`, `deleted` and `size` (12 groups, or 60 dates).

### FlashImport and FlashHistory

`FlashTable` opens them by itself. To put them in your own page:

```tsx
<FlashImport client={client} entity="products" onImported={(report) => console.log(report.imported)} />
<FlashHistory client={client} entity="products" id={42} />
```

The import first asks the server to check the file without writing anything, shows the rows that have a problem, and imports only after the user agrees.

### FlashApproval

The page behind the `approval_url` that an AI agent gives to its user. It reads the `token` in the address, shows what the agent wants to do, and approves it with the rights of the signed-in user:

```tsx
<FlashApproval client={client} onApproved={() => navigate('/')} />
```

Point the server to this page with `flashapi.mcp.approval-url` (Spring) or `MCP(approval_url="...")` (Python). To give the token yourself, use the prop `token`.

### Styles and dark mode

Import `@flashapi/client/styles.css` once. It needs no CSS framework. The components are neutral, black on white or white on black, until you give them your color. Change the variables on `:root`, or on any element around the components:

```css
:root {
  color-scheme: light dark;      /* follow the system */
  --flash-accent: #0f766e;
  --flash-radius: 10px;
  --flash-font: 'Inter', sans-serif;
}
```

The text on your accent is black or white, whichever reads better. The others: `--flash-on-accent`, `--flash-chart`, `--flash-danger`, `--flash-text`, `--flash-muted`, `--flash-surface`, `--flash-raised`, `--flash-line`, `--flash-font-size`. To choose the theme yourself, put `data-theme="dark"` or `data-theme="light"` on an element around.

### Languages and words

```tsx
<FlashAdmin
  client={client}
  lang="fr"
  labels={{ products: 'Produits', unit_price: 'Prix unitaire' }}
  messages={{ add: 'Nouveau' }}
/>
```

- `lang`: `en` (default) or `fr`
- `labels`: the names of your entities and fields
- `messages`: any word of the components, for example for another language. The type `Messages` lists them.

### With an older server

Before spring-flashapi 6 and python-flashapi 0.6, the server does not describe itself. `FlashAdmin` cannot work, and `FlashTable` and `FlashForm` need full `columns` and `fields`, each with a `label`. The rest is the same.

### Drawing it yourself

The hooks have the state and the actions, without any HTML.

```tsx
import { useFlashTable } from '@flashapi/client/react';

function Names() {
  const table = useFlashTable<Product>({ client, entity: 'products', columns: ['name'] });
  if (table.error) return <p>{table.error}</p>;
  return (
    <>
      <input onChange={(e) => table.setSearch(e.target.value)} />
      <ul>{table.data.map((product) => <li key={product.id}>{product.name}</li>)}</ul>
      <button onClick={() => table.setPage(table.page + 1)} disabled={table.page + 1 >= table.totalPages}>Next</button>
    </>
  );
}
```

```vue
<script setup lang="ts">
import { useFlashTable } from '@flashapi/client/vue';
const { data, error, page, totalPages, setSearch, setPage } = useFlashTable<Product>({ client, entity: 'products', columns: ['name'] });
</script>

<template>
  <p v-if="error">{{ error }}</p>
  <input @input="setSearch(($event.target as HTMLInputElement).value)" />
  <ul><li v-for="product in data" :key="product.id">{{ product.name }}</li></ul>
  <button :disabled="page + 1 >= totalPages" @click="setPage(page + 1)">Next</button>
</template>
```

In Vue, each value is a ref, and `state` holds them all.

| `useFlashTable` | |
|---|---|
| State | `data`, `columns`, `loading`, `saving`, `error`, `page`, `pageSize`, `totalPages`, `totalElements`, `search`, `sort`, `filters`, `selectedRows`, `deleted`, `connected`, `description` |
| Reading | `setPage`, `setPageSize`, `setSearch`, `setSort`, `setFilters`, `setFilter`, `setDeleted`, `refresh` |
| Writing | `deleteRow`, `restoreRow`, `selectRow`, `selectAll`, `clearSelection`, `bulkDelete`, `exportData`, `downloadExport` |

| `useFlashForm` | |
|---|---|
| State | `values`, `errors` (by field), `error` (of the whole form), `loading`, `submitting`, `fields`, `relations`, `mode` |
| Actions | `setValue`, `setValues`, `validate`, `submit`, `reset`, `loadRelationOptions`, `searchOptions` |

[`useFlashEntity`](#using-with-react) is smaller: a list and its writes, with optimistic updates.

---

## FAQ

### The SDK does login / register?

**No.** The SDK is a transport layer. It sends HTTP requests with the auth header you provide. Getting a token (login, OAuth, SSO) is your app's responsibility. The SDK just uses whatever token you give it.

### Do I need to create a new client for each request?

**No.** Create the client once and reuse it everywhere. If the token can change (expiration, user switch), give a function, `token: () => currentToken()`, so that it always reads the latest one.

### Does it work with both the Python and Java backends?

**Yes.** Both backends implement the same HTTP contract (FlashAPI Spec v1). The SDK doesn't know or care which backend is behind the URL. Same requests, same responses.

### What happens if the server is down?

The SDK retries automatically (3 times by default) on network errors, 502, 503, and 504. If it still can't connect, a `NetworkError` is thrown.

### How does multi-tenancy work on the frontend?

You don't need to do anything special. The backend automatically filters data based on the user's token. User A only sees their tenant's data. User B only sees theirs. The SDK just sends the token - the backend enforces isolation.

### What about caching?

The SDK does NOT cache. For client-side caching (avoid refetching, stale-while-revalidate, optimistic updates), use:
- [TanStack Query](https://tanstack.com/query) (React, Vue, Svelte, Solid)
- [SWR](https://swr.vercel.app/) (React)
- Or any state management library

These libraries complement the SDK - they call it, cache the results, and handle invalidation.

### What's the bundle size?

**4.8 KB gzipped**, without any dependency. The components of React or Vue are apart, and add 18 KB when you import them.

### Can I use it without TypeScript?

Yes. Works in plain JavaScript. You just lose autocomplete and type checking:
```javascript
const { FlashClient } = require('@flashapi/client');
const client = new FlashClient({ baseUrl: 'http://localhost:8000/api' });
const products = client.entity('products');
const result = await products.list();
```
