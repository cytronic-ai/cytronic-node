import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { inspect } from 'node:util';

import { Cytronic, CytronicError, VERSION } from '../src/index.js';
import { TEST_TOKEN, clientFor, closedPortBaseUrl, jsonBody, page, withServer } from './helpers/scripted-server.js';

const PRODUCT = { id: 12, public_id: 'tee', name: 'Logo Tee', variants: [] };

test('reads the token from CYTRONIC_TOKEN when none is passed', async () => {
  const previous = process.env.CYTRONIC_TOKEN;
  process.env.CYTRONIC_TOKEN = 'token-from-env-not-real';
  try {
    await withServer([{ json: PRODUCT }], async (server) => {
      const client = new Cytronic({ baseUrl: server.baseUrl });
      await client.products.retrieve(12);
      assert.equal(server.requests[0].headers.authorization, 'Token token-from-env-not-real');
    });
  } finally {
    if (previous === undefined) {
      delete process.env.CYTRONIC_TOKEN;
    } else {
      process.env.CYTRONIC_TOKEN = previous;
    }
  }
});

test('throws a clear error without a token', () => {
  const previous = process.env.CYTRONIC_TOKEN;
  delete process.env.CYTRONIC_TOKEN;
  try {
    assert.throws(() => new Cytronic(), { name: 'CytronicError', message: /CYTRONIC_TOKEN/ });
    assert.throws(() => new Cytronic({ token: '' }), CytronicError);
  } finally {
    if (previous !== undefined) {
      process.env.CYTRONIC_TOKEN = previous;
    }
  }
});

const baseUrlCases = [
  { id: 'production by default', options: {}, expected: 'https://api.cytronic.ai/v1/' },
  { id: 'production', options: { environment: 'production' }, expected: 'https://api.cytronic.ai/v1/' },
  { id: 'development', options: { environment: 'development' }, expected: 'https://api.cytronic.dev/v1/' },
  {
    id: 'baseUrl overrides environment',
    options: { environment: 'development', baseUrl: 'http://localhost:8000/v1/' },
    expected: 'http://localhost:8000/v1/',
  },
  { id: 'baseUrl gets its trailing slash', options: { baseUrl: 'http://localhost:8000/v1' }, expected: 'http://localhost:8000/v1/' },
  { id: 'https baseUrl on any host', options: { baseUrl: 'https://api.example.com/v1/' }, expected: 'https://api.example.com/v1/' },
  { id: 'http on 127.0.0.1', options: { baseUrl: 'http://127.0.0.1:8000/v1/' }, expected: 'http://127.0.0.1:8000/v1/' },
];

for (const { id, options, expected } of baseUrlCases) {
  test(`base URL: ${id}`, () => {
    assert.equal(new Cytronic({ token: TEST_TOKEN, ...options }).baseUrl, expected);
  });
}

const badOptionCases = [
  { id: 'unknown environment', options: { environment: 'staging' } },
  { id: 'relative baseUrl', options: { baseUrl: '/v1/' } },
  { id: 'non-http baseUrl', options: { baseUrl: 'ftp://example.com/v1/' } },
  { id: 'plain http off this machine', options: { baseUrl: 'http://api.cytronic.ai/v1/' } },
  { id: 'baseUrl with a query', options: { baseUrl: 'https://api.cytronic.dev/v1/?x=1' } },
  { id: 'zero timeout', options: { timeoutMs: 0 } },
  { id: 'negative maxRetries', options: { maxRetries: -1 } },
];

for (const { id, options } of badOptionCases) {
  test(`rejects option: ${id}`, () => {
    assert.throws(() => new Cytronic({ token: TEST_TOKEN, ...options }), CytronicError);
  });
}

test('sends the token, Accept and User-Agent headers', async () => {
  await withServer([{ json: PRODUCT }], async (server) => {
    await clientFor(server).products.retrieve(12);
    const { headers } = server.requests[0];
    assert.equal(headers.authorization, `Token ${TEST_TOKEN}`);
    assert.equal(headers.accept, 'application/json');
    assert.equal(headers['user-agent'], `cytronic-node/${VERSION}`);
  });
});

test('VERSION matches package.json', async () => {
  const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(VERSION, packageJson.version);
});

// Every documented call, with the method and path it must send. Every path ends in "/".
const endpointCases = [
  { id: 'products.listPage', call: (c) => c.products.listPage(), method: 'GET', path: '/v1/products/' },
  { id: 'products.create', call: (c) => c.products.create({ public_id: 'tee', variants: [] }), method: 'POST', path: '/v1/products/' },
  { id: 'products.retrieve', call: (c) => c.products.retrieve(12), method: 'GET', path: '/v1/products/12/' },
  { id: 'products.update', call: (c) => c.products.update(12, { name: 'Tee' }), method: 'PATCH', path: '/v1/products/12/' },
  { id: 'products.replace', call: (c) => c.products.replace(12, { variants: [] }), method: 'PUT', path: '/v1/products/12/' },
  { id: 'products.delete', call: (c) => c.products.delete(12), method: 'DELETE', path: '/v1/products/12/' },
  { id: 'products.del', call: (c) => c.products.del(12), method: 'DELETE', path: '/v1/products/12/' },
  { id: 'variants.listPage', call: (c) => c.variants.listPage(12), method: 'GET', path: '/v1/products/12/variants/' },
  { id: 'variants.create', call: (c) => c.variants.create(12, { public_id: 'v', sku: 'S' }), method: 'POST', path: '/v1/products/12/variants/' },
  { id: 'variants.retrieve', call: (c) => c.variants.retrieve(12, 30), method: 'GET', path: '/v1/products/12/variants/30/' },
  { id: 'variants.update', call: (c) => c.variants.update(12, 30, { name: 'M' }), method: 'PATCH', path: '/v1/products/12/variants/30/' },
  { id: 'variants.replace', call: (c) => c.variants.replace(12, 30, { sku: 'S' }), method: 'PUT', path: '/v1/products/12/variants/30/' },
  { id: 'variants.delete', call: (c) => c.variants.delete(12, 30), method: 'DELETE', path: '/v1/products/12/variants/30/' },
  { id: 'orders.listPage', call: (c) => c.orders.listPage(), method: 'GET', path: '/v1/orders/' },
  { id: 'orders.create', call: (c) => c.orders.create({ public_id: '1001' }), method: 'POST', path: '/v1/orders/' },
  { id: 'orders.retrieve', call: (c) => c.orders.retrieve('48213'), method: 'GET', path: '/v1/orders/48213/' },
  { id: 'orders.update', call: (c) => c.orders.update(48213, { address2: 'Suite 200' }), method: 'PATCH', path: '/v1/orders/48213/' },
  { id: 'orders.replace', call: (c) => c.orders.replace(48213, { lines: [] }), method: 'PUT', path: '/v1/orders/48213/' },
  { id: 'orders.delete', call: (c) => c.orders.delete(48213), method: 'DELETE', path: '/v1/orders/48213/' },
  { id: 'orders.cancel', call: (c) => c.orders.cancel(48213), method: 'POST', path: '/v1/orders/48213/cancel/' },
  { id: 'orders.testFulfillment', call: (c) => c.orders.testFulfillment(48213), method: 'POST', path: '/v1/orders/48213/test-fulfillment/' },
  {
    id: 'orders.uploadAttachment',
    call: (c) => c.orders.uploadAttachment(48213, new Uint8Array([1]), { filename: 'a.pdf' }),
    method: 'POST',
    path: '/v1/orders/48213/attachments/',
  },
  { id: 'inventory.listPage', call: (c) => c.inventory.listPage(), method: 'GET', path: '/v1/inventory/' },
];

function replyFor(request) {
  if (request.method === 'DELETE') {
    return { status: 204 };
  }
  if (request.method === 'GET' && request.path.endsWith('s/')) {
    return { json: page([]) };
  }
  return { status: request.method === 'POST' ? 201 : 200, json: { id: 1 } };
}

for (const { id, call, method, path } of endpointCases) {
  test(`${id} sends ${method} ${path}`, async () => {
    await withServer(replyFor, async (server) => {
      await call(clientFor(server));
      assert.equal(server.requests.length, 1);
      assert.equal(server.requests[0].method, method);
      assert.equal(server.requests[0].path, path);
    });
  });
}

const jsonWriteCases = [
  { id: 'create', method: 'POST', call: (c, data) => c.orders.create(data) },
  { id: 'update', method: 'PATCH', call: (c, data) => c.orders.update(48213, data) },
  { id: 'replace', method: 'PUT', call: (c, data) => c.orders.replace(48213, data) },
];

for (const { id, method, call } of jsonWriteCases) {
  test(`${id} sends the data as JSON`, async () => {
    const data = { public_id: '1001', lines: [{ public_id: '1001-1', variant: 'tee-red-m', quantity: 2, price: '19.99' }] };
    await withServer([{ json: { id: 48213 } }], async (server) => {
      const order = await call(clientFor(server), data);
      assert.deepEqual(order, { id: 48213 });
      const request = server.requests[0];
      assert.equal(request.method, method);
      assert.equal(request.headers['content-type'], 'application/json');
      assert.deepEqual(jsonBody(request), data);
    });
  });
}

test('cancel sends no body and returns the order', async () => {
  const cancelled = { id: 48213, status: 'cancelled' };
  await withServer([{ json: cancelled }], async (server) => {
    assert.deepEqual(await clientFor(server).orders.cancel(48213), cancelled);
    const request = server.requests[0];
    assert.equal(request.body.length, 0);
    assert.equal(request.headers['content-type'], undefined);
  });
});

test('delete resolves to undefined on 204', async () => {
  await withServer([{ status: 204 }], async (server) => {
    assert.equal(await clientFor(server).orders.delete(48213), undefined);
  });
});

const badIdCases = [
  { id: 'path traversal', call: (c) => c.orders.retrieve('../products/1') },
  { id: 'fraction', call: (c) => c.orders.retrieve(1.5) },
  { id: 'negative', call: (c) => c.orders.retrieve(-1) },
  { id: 'undefined', call: (c) => c.orders.retrieve(undefined) },
  { id: 'public_id in place of id', call: (c) => c.orders.cancel('1001-A') },
  { id: 'bad product id for a variant', call: (c) => c.variants.retrieve('tee', 30) },
  { id: 'missing variant id', call: (c) => c.variants.retrieve(12) },
];

for (const { id, call } of badIdCases) {
  test(`rejects id before sending: ${id}`, async () => {
    await withServer([], async (server) => {
      await assert.rejects(call(clientFor(server)), TypeError);
      assert.equal(server.requests.length, 0);
    });
  });
}

test('rejects a non-object body before sending', async () => {
  await withServer([], async (server) => {
    await assert.rejects(clientFor(server).orders.create(undefined), TypeError);
    await assert.rejects(clientFor(server).products.update(12, 'name=Tee'), TypeError);
    assert.equal(server.requests.length, 0);
  });
});

test('util.inspect and JSON.stringify never show the token', () => {
  const secretToken = 'secret-token-for-inspection-test';
  const client = new Cytronic({ token: secretToken, baseUrl: 'http://127.0.0.1:8000/v1/' });
  const views = [
    inspect(client, { depth: Infinity, showHidden: true }),
    inspect(client.orders, { depth: Infinity, showHidden: true }),
    JSON.stringify(client),
    String(client),
  ];
  for (const view of views) {
    assert.ok(!view.includes(secretToken), view);
  }
});

test('errors never show the token', async () => {
  const secretToken = 'secret-token-for-inspection-test';
  await withServer([{ status: 401, json: { detail: 'Invalid token.' } }], async (server) => {
    const client = new Cytronic({ token: secretToken, baseUrl: server.baseUrl });
    const error = await client.orders.retrieve(1).catch((caught) => caught);
    assert.equal(error.name, 'AuthenticationError');
    assert.ok(!inspect(error, { depth: Infinity, showHidden: true }).includes(secretToken));
  });
  const client = new Cytronic({ token: secretToken, baseUrl: await closedPortBaseUrl(), maxRetries: 0 });
  const error = await client.orders.retrieve(1).catch((caught) => caught);
  assert.equal(error.name, 'APIConnectionError');
  assert.ok(!inspect(error, { depth: Infinity, showHidden: true }).includes(secretToken));
});
