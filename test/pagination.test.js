import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CytronicError } from '../src/index.js';
import { clientFor, page, startScriptedServer, withServer } from './helpers/scripted-server.js';

const ORDERS = [1, 2, 3, 4, 5].map((id) => ({ id, public_id: String(1000 + id) }));

// Serves ORDERS two at a time, with DRF's absolute next links on the server's own origin.
function pagedOrders(request) {
  const origin = `http://${request.headers.host}`;
  const offset = Number(new URL(request.path, origin).searchParams.get('offset') ?? 0);
  const limit = 2;
  const nextOffset = offset + limit;
  const next = nextOffset < ORDERS.length ? `${origin}/v1/orders/?limit=${limit}&offset=${nextOffset}` : null;
  return { json: page(ORDERS.slice(offset, nextOffset), { next, count: ORDERS.length }) };
}

test('list follows next links across pages with for await', async () => {
  await withServer(pagedOrders, async (server) => {
    const seen = [];
    for await (const order of clientFor(server).orders.list()) {
      seen.push(order.id);
    }
    assert.deepEqual(seen, [1, 2, 3, 4, 5]);
    assert.deepEqual(
      server.requests.map((request) => request.path),
      ['/v1/orders/', '/v1/orders/?limit=2&offset=2', '/v1/orders/?limit=2&offset=4'],
    );
  });
});

test('list fetches no page until iterated and stops when the loop breaks', async () => {
  await withServer(pagedOrders, async (server) => {
    const orders = clientFor(server).orders.list();
    assert.equal(server.requests.length, 0);
    for await (const order of orders) {
      assert.equal(order.id, 1);
      break;
    }
    assert.equal(server.requests.length, 1);
  });
});

const filterCases = [
  { id: 'products by public_id', call: (c) => c.products.list({ public_id: 'tee' }), path: '/v1/products/?public_id=tee' },
  { id: 'orders by public_id', call: (c) => c.orders.list({ public_id: '1001' }), path: '/v1/orders/?public_id=1001' },
  { id: 'inventory by sku', call: (c) => c.inventory.list({ sku: 'TEE-RED-M' }), path: '/v1/inventory/?sku=TEE-RED-M' },
  { id: 'variants of a product', call: (c) => c.variants.list(12), path: '/v1/products/12/variants/' },
  { id: 'values are URL-encoded', call: (c) => c.orders.list({ public_id: 'A&B 1' }), path: '/v1/orders/?public_id=A%26B+1' },
  { id: 'undefined values are left out', call: (c) => c.orders.list({ public_id: undefined }), path: '/v1/orders/' },
];

for (const { id, call, path } of filterCases) {
  test(`list filter: ${id}`, async () => {
    await withServer([{ json: page([]) }], async (server) => {
      for await (const record of call(clientFor(server))) {
        assert.fail(`unexpected record ${JSON.stringify(record)}`);
      }
      assert.equal(server.requests[0].path, path);
    });
  });
}

test('listPage sends limit, offset and filters and returns the page', async () => {
  const body = page([{ id: 3 }], { count: 5, next: null, previous: 'http://127.0.0.1/v1/orders/?limit=2' });
  await withServer([{ json: body }], async (server) => {
    const result = await clientFor(server).orders.listPage({ limit: 2, offset: 2, public_id: '1003' });
    assert.deepEqual(result, body);
    assert.equal(server.requests[0].path, '/v1/orders/?limit=2&offset=2&public_id=1003');
  });
});

test('variants.listPage sends limit and offset', async () => {
  await withServer([{ json: page([]) }], async (server) => {
    await clientFor(server).variants.listPage(12, { limit: 10, offset: 20 });
    assert.equal(server.requests[0].path, '/v1/products/12/variants/?limit=10&offset=20');
  });
});

const findCases = [
  {
    id: 'orders.find returns the order',
    call: (c) => c.orders.find('1001'),
    results: [{ id: 48213, public_id: '1001' }],
    path: '/v1/orders/?public_id=1001',
    expected: { id: 48213, public_id: '1001' },
  },
  {
    id: 'orders.find returns null when nothing matches',
    call: (c) => c.orders.find('1001'),
    results: [],
    path: '/v1/orders/?public_id=1001',
    expected: null,
  },
  {
    id: 'orders.find ignores a row for another public_id',
    call: (c) => c.orders.find('1001'),
    results: [{ id: 1, public_id: '999' }],
    path: '/v1/orders/?public_id=1001',
    expected: null,
  },
  {
    id: 'inventory.find returns the row',
    call: (c) => c.inventory.find('TEE-RED-M'),
    results: [{ id: 3120, sku: 'TEE-RED-M', available: 128 }],
    path: '/v1/inventory/?sku=TEE-RED-M',
    expected: { id: 3120, sku: 'TEE-RED-M', available: 128 },
  },
  {
    id: 'inventory.find returns null when nothing matches',
    call: (c) => c.inventory.find('TEE-RED-M'),
    results: [],
    path: '/v1/inventory/?sku=TEE-RED-M',
    expected: null,
  },
];

for (const { id, call, results, path, expected } of findCases) {
  test(id, async () => {
    await withServer([{ json: page(results) }], async (server) => {
      assert.deepEqual(await call(clientFor(server)), expected);
      assert.equal(server.requests[0].path, path);
    });
  });
}

// The API ignores an empty filter, so find('') would otherwise return the first record of an unfiltered list.
const emptyLookupCases = [
  { id: 'orders.find empty string', call: (c) => c.orders.find('') },
  { id: 'orders.find undefined', call: (c) => c.orders.find(undefined) },
  { id: 'inventory.find empty string', call: (c) => c.inventory.find('') },
];

for (const { id, call } of emptyLookupCases) {
  test(`${id} throws before sending`, async () => {
    await withServer([], async (server) => {
      await assert.rejects(call(clientFor(server)), TypeError);
      assert.equal(server.requests.length, 0);
    });
  });
}

test('list refuses a next link on another origin and sends it nothing', async () => {
  const foreign = await startScriptedServer([{ json: page([{ id: 99 }]) }]);
  try {
    const firstPage = page([{ id: 1 }], { next: `${foreign.origin}/v1/orders/?limit=1&offset=1`, count: 2 });
    await withServer([{ json: firstPage }], async (server) => {
      const seen = [];
      await assert.rejects(
        (async () => {
          for await (const order of clientFor(server).orders.list()) {
            seen.push(order.id);
          }
        })(),
        (error) => error instanceof CytronicError && /Refusing to follow a next link/.test(error.message),
      );
      assert.deepEqual(seen, [1]);
    });
    assert.equal(foreign.requests.length, 0);
  } finally {
    await foreign.close();
  }
});
