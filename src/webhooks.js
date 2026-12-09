import { Buffer } from 'node:buffer';
import { createHmac, timingSafeEqual } from 'node:crypto';

import { WebhookSignatureError } from './errors.js';

// Lowercase, as node:http and Express store incoming header names.
export const SIGNATURE_HEADER = 'x-cytronic-hmac-sha256';
export const DELIVERY_ID_HEADER = 'x-cytronic-delivery-id';

function rawBodyBytes(rawBody) {
  if (typeof rawBody === 'string') {
    return Buffer.from(rawBody, 'utf8');
  }
  if (rawBody instanceof Uint8Array) {
    return rawBody;
  }
  throw new TypeError(
    'rawBody must be the raw request body as a string, Buffer or Uint8Array. Verify the signature before parsing the JSON.',
  );
}

function requireSecret(secret) {
  if (typeof secret !== 'string' || secret === '') {
    throw new TypeError("secret must be the webhook endpoint's signing secret, a non-empty string.");
  }
}

export function verifySignature(rawBody, signature, secret) {
  requireSecret(secret);
  const bodyBytes = rawBodyBytes(rawBody);
  if (typeof signature !== 'string' || signature === '') {
    return false;
  }
  const expected = Buffer.from(createHmac('sha256', secret).update(bodyBytes).digest('base64'));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function constructEvent(rawBody, signature, secret) {
  if (!verifySignature(rawBody, signature, secret)) {
    if (typeof signature !== 'string' || signature === '') {
      throw new WebhookSignatureError(`The request has no ${SIGNATURE_HEADER} header.`);
    }
    throw new WebhookSignatureError(
      "Webhook signature does not match. Hash the raw request body with this endpoint's signing secret.",
    );
  }
  const text = typeof rawBody === 'string' ? rawBody : new TextDecoder().decode(rawBody);
  return JSON.parse(text);
}
