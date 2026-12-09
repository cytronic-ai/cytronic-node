import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  APIConnectionError,
  APIError,
  AuthenticationError,
  BadRequestError,
  Cytronic,
  CytronicError,
  NotFoundError,
  PermissionDeniedError,
  ServerError,
  UnsupportedMediaTypeError,
} from '../src/index.js';
import { TEST_TOKEN, clientFor, closedPortBaseUrl, startScriptedServer, withServer } from './helpers/scripted-server.js';

const statusCases = [
  {
    id: '400 field error',
    reply: { status: 400, json: { lines: ['Line public_ids must be unique.'] } },
    errorClass: BadRequestError,
    message: 'lines: Line public_ids must be unique.',
  },
  {
    id: '400 non_field_errors',
    reply: { status: 400, json: { non_field_errors: ['A US address needs a province_code and a postal_code.'] } },
    errorClass: BadRequestError,
    message: 'A US address needs a province_code and a postal_code.',
  },
  {
    id: '400 detail',
    reply: { status: 400, json: { detail: "Picking has started on this order, so it can't be cancelled." } },
    errorClass: BadRequestError,
    message: "Picking has started on this order, so it can't be cancelled.",
  },
  {
    id: '400 nested line error',
    reply: { status: 400, json: { lines: [{}, { quantity: ['Ensure this value is greater than or equal to 1.'] }] } },
    errorClass: BadRequestError,
    message: 'lines[1].quantity: Ensure this value is greater than or equal to 1.',
  },
  {
    id: '401',
    reply: { status: 401, json: { detail: 'Invalid token.' } },
    errorClass: AuthenticationError,
    message: 'Invalid token.',
  },
  {
    id: '403',
    reply: { status: 403, json: { detail: 'You do not have permission to perform this action.' } },
    errorClass: PermissionDeniedError,
    message: 'You do not have permission to perform this action.',
  },
  {
    id: '404',
    reply: { status: 404, json: { detail: 'No Order matches the given query.' } },
    errorClass: NotFoundError,
    message: 'No Order matches the given query.',
  },
  {
    id: '415',
    reply: { status: 415, json: { detail: 'Unsupported media type "text/plain" in request.' } },
    errorClass: UnsupportedMediaTypeError,
    message: 'Unsupported media type "text/plain" in request.',
  },
  {
    id: '500',
    reply: { status: 500, json: { detail: 'Internal server error' } },
    errorClass: ServerError,
    message: 'Internal server error',
  },
  {
    id: '503 with a non-JSON body',
    reply: { status: 503, text: '<html>Service Unavailable</html>', headers: { 'content-type': 'text/html' } },
    errorClass: ServerError,
    message: 'Cytronic API returned HTTP 503.',
  },
  {
    id: '429 is a plain APIError',
    reply: { status: 429, json: { detail: 'Request was throttled.' } },
    errorClass: APIError,
    message: 'Request was throttled.',
  },
];

for (const { id, reply, errorClass, message } of statusCases) {
  test(`HTTP ${id} raises ${errorClass.name}`, async () => {
    await withServer([reply], async (server) => {
      const error = await clientFor(server, { maxRetries: 0 }).orders.retrieve(48213).catch((caught) => caught);
      assert.equal(error.constructor, errorClass);
      assert.ok(error instanceof APIError);
      assert.ok(error instanceof CytronicError);
      assert.equal(error.name, errorClass.name);
      assert.equal(error.status, reply.status);
      assert.equal(error.message, message);
      assert.deepEqual(error.body, reply.json ?? reply.text);
    });
  });
}

test('BadRequestError exposes the field errors', async () => {
  const body = { public_id: ['An order with this public_id already exists.'], lines: ['This field is required.'] };
  await withServer([{ status: 400, json: body }], async (server) => {
    const error = await clientFor(server).orders.create({ public_id: '1001' }).catch((caught) => caught);
    assert.ok(error instanceof BadRequestError);
    assert.deepEqual(error.errors, body);
    assert.equal(error.message, 'public_id: An order with this public_id already exists.');
  });
});

test('an unreachable server raises APIConnectionError', async () => {
  const client = new Cytronic({ token: TEST_TOKEN, baseUrl: await closedPortBaseUrl(), maxRetries: 0 });
  const error = await client.orders.retrieve(1).catch((caught) => caught);
  assert.ok(error instanceof APIConnectionError);
  assert.ok(error instanceof CytronicError);
  assert.match(error.message, /Could not reach the Cytronic API: GET http:\/\/127\.0\.0\.1:\d+\/v1\/orders\/1\//);
  assert.ok(error.cause);
});

test('a slow response raises APIConnectionError after timeoutMs', async () => {
  await withServer([{ delayMs: 1000, json: { id: 1 } }], async (server) => {
    const client = clientFor(server, { timeoutMs: 50, maxRetries: 0 });
    await assert.rejects(client.orders.retrieve(1), (error) => {
      assert.ok(error instanceof APIConnectionError);
      assert.match(error.message, /timed out after 50 ms/);
      return true;
    });
  });
});

test('a redirect is not followed, so the token stays on the API origin', async () => {
  const elsewhere = await startScriptedServer([{ json: { id: 1 } }]);
  try {
    const redirect = { status: 301, headers: { location: `${elsewhere.origin}/v1/orders/1/` } };
    await withServer([redirect], async (server) => {
      const error = await clientFor(server).orders.retrieve(1).catch((caught) => caught);
      assert.ok(error instanceof APIError);
      assert.equal(error.status, 301);
      assert.match(error.message, /not followed/);
    });
    assert.equal(elsewhere.requests.length, 0);
  } finally {
    await elsewhere.close();
  }
});

test('a 2xx with a non-JSON body raises APIError', async () => {
  await withServer([{ status: 200, text: 'ok' }], async (server) => {
    await assert.rejects(clientFor(server).orders.retrieve(1), APIError);
  });
});
