import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';

import { WebhookSignatureError, webhooks } from '../src/index.js';

const SECRET = 'whsec-test-secret-not-real';
const EVENT = {
  event: 'fulfillment.completed',
  order: {
    attachments: [],
    fulfillments: [{ completed_at: '2026-12-09T14:03:11.402000-08:00', id: 5512, shipments: [] }],
    id: 48213,
    public_id: '1001',
    first_name: 'Zoë',
  },
};
const RAW_BODY = JSON.stringify(EVENT);

// What Cytronic sends: base64 of the HMAC-SHA256 of the raw body, keyed with the secret.
function sign(body, secret = SECRET) {
  return createHmac('sha256', secret).update(body).digest('base64');
}

test('header names are the lowercase forms node:http uses', () => {
  assert.equal(webhooks.SIGNATURE_HEADER, 'x-cytronic-hmac-sha256');
  assert.equal(webhooks.DELIVERY_ID_HEADER, 'x-cytronic-delivery-id');
});

const verifyCases = [
  { id: 'valid, string body', body: RAW_BODY, signature: sign(RAW_BODY), expected: true },
  { id: 'valid, Buffer body', body: Buffer.from(RAW_BODY), signature: sign(RAW_BODY), expected: true },
  { id: 'valid, Uint8Array body', body: new TextEncoder().encode(RAW_BODY), signature: sign(RAW_BODY), expected: true },
  { id: 'string and Buffer share a signature', body: RAW_BODY, signature: sign(Buffer.from(RAW_BODY)), expected: true },
  { id: 'tampered body', body: RAW_BODY.replace('1001', '1002'), signature: sign(RAW_BODY), expected: false },
  { id: 're-encoded JSON', body: JSON.stringify(EVENT, null, 2), signature: sign(RAW_BODY), expected: false },
  { id: 'other secret', body: RAW_BODY, signature: sign(RAW_BODY, 'another-secret'), expected: false },
  { id: 'truncated signature', body: RAW_BODY, signature: sign(RAW_BODY).slice(0, -2), expected: false },
  { id: 'missing header', body: RAW_BODY, signature: undefined, expected: false },
  { id: 'null header', body: RAW_BODY, signature: null, expected: false },
  { id: 'empty header', body: RAW_BODY, signature: '', expected: false },
  { id: 'repeated header', body: RAW_BODY, signature: [sign(RAW_BODY)], expected: false },
];

for (const { id, body, signature, expected } of verifyCases) {
  test(`verifySignature: ${id}`, () => {
    assert.equal(webhooks.verifySignature(body, signature, SECRET), expected);
  });
}

test('constructEvent returns the parsed event for a valid signature', () => {
  assert.deepEqual(webhooks.constructEvent(Buffer.from(RAW_BODY), sign(RAW_BODY), SECRET), EVENT);
  assert.deepEqual(webhooks.constructEvent(RAW_BODY, sign(RAW_BODY), SECRET), EVENT);
});

const rejectedEventCases = [
  { id: 'tampered body', body: RAW_BODY.replace('48213', '48214'), signature: sign(RAW_BODY), message: /does not match/ },
  { id: 'missing header', body: RAW_BODY, signature: undefined, message: /no x-cytronic-hmac-sha256 header/ },
];

for (const { id, body, signature, message } of rejectedEventCases) {
  test(`constructEvent throws WebhookSignatureError: ${id}`, () => {
    assert.throws(() => webhooks.constructEvent(body, signature, SECRET), (error) => {
      assert.ok(error instanceof WebhookSignatureError);
      assert.match(error.message, message);
      return true;
    });
  });
}

const misuseCases = [
  { id: 'parsed JSON in place of the raw body', call: () => webhooks.verifySignature(EVENT, sign(RAW_BODY), SECRET) },
  { id: 'empty secret', call: () => webhooks.verifySignature(RAW_BODY, sign(RAW_BODY, ''), '') },
  { id: 'missing secret', call: () => webhooks.constructEvent(RAW_BODY, sign(RAW_BODY), undefined) },
];

for (const { id, call } of misuseCases) {
  test(`webhooks throw TypeError: ${id}`, () => {
    assert.throws(call, TypeError);
  });
}
