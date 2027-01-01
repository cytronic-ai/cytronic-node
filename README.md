# cytronic

JavaScript client for the [Cytronic API](https://docs.cytronic.ai) v1, with TypeScript types. It covers products, variants, orders, attachments, inventory and webhook verification.

- Zero runtime dependencies. Node 18.17 or later. ES modules only.
- Records are plain objects with the API's field names (`public_id`, `completed_at`).
- The Python client, [cytronic-python](https://github.com/cytronic-ai/cytronic-python), has the same surface in snake_case.

## Install

```bash
npm install "github:cytronic-ai/cytronic-node#semver:^0.1.0"
```

This takes the newest 0.1 release. Every version is on the [releases page](https://github.com/cytronic-ai/cytronic-node/releases). Use `#v0.1.0` for an exact version.

## Keep the token on a server

The API token can create and cancel orders. Use this package in server code only. Never put the token in browser code, a mobile app or a public repository. Read it from the environment:

```bash
export CYTRONIC_TOKEN='<your-api-token>'
```

## Quickstart

This runs in the development environment, where orders go to a test warehouse and nothing ships. It mirrors [Get started](https://docs.cytronic.ai/#get-started).

```js
import Cytronic from 'cytronic';

// Reads CYTRONIC_TOKEN.
const client = new Cytronic({ environment: 'development' });

// 1. Products come first: every order line points at a variant.
await client.products.create({
  public_id: 'tee',
  name: 'Logo Tee',
  variants: [{ public_id: 'tee-red-m', name: 'Red / M', sku: 'TEE-RED-M' }],
});

// 2. Create an order. Replace 7 with your test warehouse id. Keep order.id.
const order = await client.orders.create({
  public_id: '1001',
  warehouse: 7,
  first_name: 'Jane',
  last_name: 'Doe',
  address1: '1915 Mark Pl',
  city: 'Concord',
  province_code: 'CA',
  postal_code: '94520',
  country_code: 'US',
  lines: [{ public_id: '1001-1', variant: 'tee-red-m', quantity: 2, price: '19.99', currency: 'USD' }],
});
console.log(order.id, order.state);

// 3. Check on it. state 'complete' means accepted, not shipped.
// The order has shipped once a fulfillment has completed_at set.
const latest = await client.orders.retrieve(order.id);
const shipped = latest.fulfillments.filter((fulfillment) => fulfillment.completed_at);
console.log(latest.state, shipped.flatMap((fulfillment) => fulfillment.shipments.map((shipment) => shipment.tracking_number)));
```

## Client options

```js
const client = new Cytronic({ token, environment, baseUrl, timeoutMs, maxRetries });
```

| Option | Default | Notes |
| --- | --- | --- |
| `token` | `process.env.CYTRONIC_TOKEN` | Throws `CytronicError` when neither is set. |
| `environment` | `'production'` | `'production'` is `https://api.cytronic.ai/v1/`. `'development'` is `https://api.cytronic.dev/v1/`. Each has its own token. |
| `baseUrl` | | Overrides `environment`. Must be https, except `http://localhost` and `http://127.0.0.1` for a local server. |
| `timeoutMs` | `30000` | Per attempt. |
| `maxRetries` | `2` | GET requests only, after a connection error, a timeout or a 429, 502, 503 or 504. Waits 0.5 s, then 1 s. |

POST, PUT, PATCH and DELETE are never retried: a write that timed out may have gone through. Before sending a create again, look for it with `orders.find(publicId)` or `listPage({ public_id })`.

Every request sends `Authorization: Token <token>` and `User-Agent: cytronic-node/<version>`. The client never logs the token, and `util.inspect` and `JSON.stringify` of the client do not show it.

## Methods

`id` is Cytronic's integer id, and every method that builds a URL takes it, as a number or a string of digits. `public_id` is your own id.

| Method | Request |
| --- | --- |
| `products.list(filters)` | `GET /v1/products/`, every page |
| `products.listPage({ limit, offset, ...filters })` | `GET /v1/products/`, one page |
| `products.create(data)` | `POST /v1/products/` |
| `products.retrieve(id)` | `GET /v1/products/{id}/` |
| `products.update(id, data)` | `PATCH /v1/products/{id}/` |
| `products.replace(id, data)` | `PUT /v1/products/{id}/` |
| `products.delete(id)` | `DELETE /v1/products/{id}/` |
| `variants.list(productId, filters)` | `GET /v1/products/{productId}/variants/`, every page |
| `variants.listPage(productId, { limit, offset })` | `GET /v1/products/{productId}/variants/`, one page |
| `variants.create(productId, data)` | `POST /v1/products/{productId}/variants/` |
| `variants.retrieve(productId, id)` | `GET /v1/products/{productId}/variants/{id}/` |
| `variants.update(productId, id, data)` | `PATCH /v1/products/{productId}/variants/{id}/` |
| `variants.replace(productId, id, data)` | `PUT /v1/products/{productId}/variants/{id}/` |
| `variants.delete(productId, id)` | `DELETE /v1/products/{productId}/variants/{id}/` |
| `orders.list(filters)` | `GET /v1/orders/`, every page |
| `orders.listPage({ limit, offset, ...filters })` | `GET /v1/orders/`, one page |
| `orders.find(publicId)` | `GET /v1/orders/?public_id=...`. The order, or `null`. |
| `orders.create(data)` | `POST /v1/orders/` |
| `orders.retrieve(id)` | `GET /v1/orders/{id}/` |
| `orders.update(id, data)` | `PATCH /v1/orders/{id}/` |
| `orders.replace(id, data)` | `PUT /v1/orders/{id}/` |
| `orders.delete(id)` | `DELETE /v1/orders/{id}/` |
| `orders.cancel(id)` | `POST /v1/orders/{id}/cancel/`. Returns the order. |
| `orders.uploadAttachment(id, file, { filename })` | `POST /v1/orders/{id}/attachments/`, multipart |
| `orders.testFulfillment(id)` | `POST /v1/orders/{id}/test-fulfillment/`. Development only. |
| `inventory.list(filters)` | `GET /v1/inventory/`, every page |
| `inventory.listPage({ limit, offset, ...filters })` | `GET /v1/inventory/`, one page |
| `inventory.find(sku)` | `GET /v1/inventory/?sku=...`. The row, or `null`. |

- `update` sends PATCH: it changes only the fields it names. Nested lines and variants are matched by `public_id`: a known one is updated, a new one is added, none are removed.
- `replace` sends PUT: it replaces the whole record. Fields left out go blank, and lines or variants left out are removed.
- `delete` resolves to `undefined` (the API answers 204). `del` is the same method under a name that is not a reserved word.
- An id that is not an integer, an empty `find` value or a body that is not an object throws `TypeError` before any request is sent.

## Pagination

`list` returns an async iterator over every record. It requests a page only when the loop needs one, and follows `next` links to the last page.

```js
for await (const order of client.orders.list()) {
  console.log(order.public_id, order.state);
}

for await (const row of client.inventory.list({ sku: 'TEE-RED-M' })) {
  console.log(row.sku, row.available);
}
```

`listPage` returns one page: `{ count, next, previous, results }`. Pages hold 100 records unless you pass `limit`.

```js
const page = await client.orders.listPage({ limit: 50, offset: 100 });
```

| List | Filters |
| --- | --- |
| products | `public_id` |
| orders | `public_id` |
| inventory | `sku` |

Products and orders come back in `id` order, inventory in `sku` order. `list` follows a `next` link only on the base URL's origin. A link to any other host throws `CytronicError`, so the token is never sent there.

## Errors

| Class | When |
| --- | --- |
| `CytronicError` | Base class of every error below. Also thrown for bad client options. |
| `APIError` | Any non-2xx response. Has `status`, `body` and `message`. Thrown as is for statuses without a subclass, such as 429, and for redirects, which are not followed. |
| `BadRequestError` | 400. `errors` holds the body: `{"field": ["msg"]}`, `{"non_field_errors": ["msg"]}` or `{"detail": "msg"}`. |
| `AuthenticationError` | 401. A missing, unknown or rotated token, or a token for the other environment. |
| `PermissionDeniedError` | 403. The token does not belong to an API store. |
| `NotFoundError` | 404. Not found, not in your store, or created in the other environment. |
| `UnsupportedMediaTypeError` | 415 |
| `ServerError` | 5xx |
| `APIConnectionError` | No response: connection refused, DNS failure or timeout. `cause` holds the underlying error. |
| `WebhookSignatureError` | A webhook signature is missing or does not match. |

`message` is the API's `detail`, or its first field error prefixed with the field name, such as `lines: Line public_ids must be unique.`

```js
import { BadRequestError } from 'cytronic';

try {
  await client.orders.create(order);
} catch (error) {
  if (!(error instanceof BadRequestError)) {
    throw error;
  }
  if (error.errors.public_id) {
    // An earlier try went through. Don't send it again.
    const existing = await client.orders.find(order.public_id);
    console.log('Already created:', existing.id);
  } else {
    console.error(error.message, error.errors);
  }
}
```

## Attachments

`uploadAttachment` sends a file as the order's packing slip, in a multipart `file` field. PDF is the expected format; the limit is 40 MB. Cytronic renames the file.

```js
// A path is read from disk and keeps its file name.
await client.orders.uploadAttachment(order.id, './note-1001.pdf');

// A Buffer, Uint8Array or unnamed Blob needs a filename.
const attachment = await client.orders.uploadAttachment(order.id, pdfBuffer, { filename: 'note-1001.pdf' });
console.log(attachment.id, attachment.filename, attachment.size);
```

## Webhooks

Cytronic POSTs a `fulfillment.completed` event to your HTTPS endpoint when a fulfillment is packed and labelled. The body is `{"event": "fulfillment.completed", "order": {...}}`, with the order as a read returns it.

Verify the signature against the raw request bytes, before any JSON parsing. `constructEvent` checks the signature in constant time and returns the parsed event, or throws `WebhookSignatureError`. `verifySignature` returns `true` or `false`.

```js
import { webhooks } from 'cytronic';

webhooks.SIGNATURE_HEADER; // 'x-cytronic-hmac-sha256'
webhooks.DELIVERY_ID_HEADER; // 'x-cytronic-delivery-id'
webhooks.verifySignature(rawBody, signature, secret); // boolean
webhooks.constructEvent(rawBody, signature, secret); // { event, order }
```

The header constants are lowercase, as `node:http` stores header names. `rawBody` is a string, Buffer or Uint8Array. Passing an already parsed object throws `TypeError`.

### Express

Give the webhook route `express.raw`. An app-wide `express.json()` registered before it consumes the body first.

```js
import express from 'express';
import { WebhookSignatureError, webhooks } from 'cytronic';

const app = express();

app.post('/cytronic/webhooks', express.raw({ type: 'application/json' }), (req, res) => {
  let event;
  try {
    event = webhooks.constructEvent(req.body, req.get(webhooks.SIGNATURE_HEADER), process.env.CYTRONIC_WEBHOOK_SECRET);
  } catch (error) {
    if (error instanceof WebhookSignatureError) {
      return res.sendStatus(401);
    }
    throw error;
  }
  res.sendStatus(200);
  // After responding: skip delivery ids already processed, then handle the event.
  handleFulfillment(req.get(webhooks.DELIVERY_ID_HEADER), event.order);
});
```

### node:http

```js
import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { webhooks } from 'cytronic';

createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const rawBody = Buffer.concat(chunks);
  const signature = req.headers[webhooks.SIGNATURE_HEADER];
  if (!webhooks.verifySignature(rawBody, signature, process.env.CYTRONIC_WEBHOOK_SECRET)) {
    res.writeHead(401).end();
    return;
  }
  res.writeHead(200).end();
  const event = JSON.parse(rawBody.toString('utf8'));
  handleFulfillment(req.headers[webhooks.DELIVERY_ID_HEADER], event.order);
}).listen(3000);
```

Respond with a 2xx within 30 seconds and do slow work after. Delivery is at least once: store `x-cytronic-delivery-id` and ignore an id already processed. A redirect counts as a failure. Development and production have separate endpoints and secrets.

## Testing in development

Build against the development environment with your development token. Cytronic sets up the test store, its token, the test warehouse id and inventory rows for your SKUs.

```js
const client = new Cytronic({ environment: 'development' });

const order = await client.orders.create(testOrder);
// Read it back until state is 'complete', then:
const fulfilled = await client.orders.testFulfillment(order.id);
console.log(fulfilled.fulfillments[0].shipments[0].tracking_number);
```

`testFulfillment` completes the order with fake tracking, sends the real `fulfillment.completed` event to your development endpoint and returns the order. It exists only in development: in production it throws `NotFoundError`.

## Examples

Each reads its settings from the environment.

| File | Does |
| --- | --- |
| [examples/create-order.js](examples/create-order.js) | Creates a product and an order in development and reads the order until it is accepted. Needs `CYTRONIC_TOKEN` and `CYTRONIC_WAREHOUSE_ID`. |
| [examples/list-unshipped-orders.js](examples/list-unshipped-orders.js) | Lists open orders with no completed fulfillment and the stock for each SKU. Needs `CYTRONIC_TOKEN`. |
| [examples/webhook-server.js](examples/webhook-server.js) | A `node:http` webhook receiver. Needs `CYTRONIC_WEBHOOK_SECRET`. |

```bash
CYTRONIC_TOKEN='<your-api-token>' node examples/list-unshipped-orders.js
```

## TypeScript

Types ship with the package in `src/index.d.ts`. Import record and request types by name:

```ts
import type { Order, OrderCreateParams, InventoryItem, WebhookEvent } from 'cytronic';
```

## Development

```bash
npm ci
npm test
npm run typecheck
```

The tests run against a local HTTP server with scripted responses. They never contact the Cytronic API.

## Links

- API reference: https://docs.cytronic.ai
- Python client: https://github.com/cytronic-ai/cytronic-python
- Security issues: see [SECURITY.md](SECURITY.md)
- License: [MIT](LICENSE)
