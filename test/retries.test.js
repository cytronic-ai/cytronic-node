import assert from 'node:assert/strict';
import { test } from 'node:test';

import { APIConnectionError, ServerError } from '../src/index.js';
import { clientFor, withServer } from './helpers/scripted-server.js';

const ORDER = { id: 48213, public_id: '1001' };

for (const status of [429, 502, 503, 504]) {
  test(`GET is retried after HTTP ${status}`, async () => {
    await withServer([{ status, json: { detail: 'Try again.' } }, { json: ORDER }], async (server) => {
      assert.deepEqual(await clientFor(server).orders.retrieve(48213), ORDER);
      assert.equal(server.requests.length, 2);
    });
  });
}

test('GET is retried after the connection drops', async () => {
  await withServer([{ dropConnection: true }, { json: ORDER }], async (server) => {
    assert.deepEqual(await clientFor(server).orders.retrieve(48213), ORDER);
    assert.equal(server.requests.length, 2);
  });
});

test('GET gives up after maxRetries and raises the last error', async () => {
  const unavailable = { status: 503, json: { detail: 'Service unavailable.' } };
  await withServer([unavailable, unavailable, unavailable, { json: ORDER }], async (server) => {
    await assert.rejects(clientFor(server, { maxRetries: 2 }).orders.retrieve(48213), ServerError);
    assert.equal(server.requests.length, 3);
  });
});

test('maxRetries 0 sends a GET once', async () => {
  await withServer([{ status: 503, json: {} }, { json: ORDER }], async (server) => {
    await assert.rejects(clientFor(server, { maxRetries: 0 }).orders.retrieve(48213), ServerError);
    assert.equal(server.requests.length, 1);
  });
});

test('HTTP 500 is not retried', async () => {
  await withServer([{ status: 500, json: { detail: 'Internal server error' } }, { json: ORDER }], async (server) => {
    await assert.rejects(clientFor(server).orders.retrieve(48213), ServerError);
    assert.equal(server.requests.length, 1);
  });
});

const writeCases = [
  { id: 'POST create', call: (c) => c.orders.create({ public_id: '1001' }) },
  { id: 'POST cancel', call: (c) => c.orders.cancel(48213) },
  { id: 'PATCH update', call: (c) => c.orders.update(48213, { address2: 'Suite 200' }) },
  { id: 'PUT replace', call: (c) => c.orders.replace(48213, { lines: [] }) },
  { id: 'DELETE', call: (c) => c.orders.delete(48213) },
];

for (const { id, call } of writeCases) {
  test(`${id} is not retried after HTTP 503`, async () => {
    await withServer([{ status: 503, json: { detail: 'Try again.' } }, { json: ORDER }], async (server) => {
      await assert.rejects(call(clientFor(server)), ServerError);
      assert.equal(server.requests.length, 1);
    });
  });
}

test('POST is not retried after the connection drops', async () => {
  await withServer([{ dropConnection: true }, { json: ORDER }], async (server) => {
    await assert.rejects(clientFor(server).orders.create({ public_id: '1001' }), APIConnectionError);
    assert.equal(server.requests.length, 1);
  });
});
