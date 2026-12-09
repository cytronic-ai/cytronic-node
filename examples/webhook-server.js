// Receives fulfillment.completed webhooks on POST /cytronic/webhooks and checks their signature.
// Run: CYTRONIC_WEBHOOK_SECRET='<your-webhook-secret>' node examples/webhook-server.js
import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';

import { WebhookSignatureError, webhooks } from 'cytronic';

const MAX_BODY_BYTES = 1024 * 1024;

const secret = process.env.CYTRONIC_WEBHOOK_SECRET;
if (!secret) {
  throw new Error('Set CYTRONIC_WEBHOOK_SECRET to your webhook endpoint signing secret.');
}
const port = Number(process.env.PORT ?? 3000);
// Delivery is at least once. A real receiver keeps these ids in its database.
const processedDeliveryIds = new Set();

async function readRawBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      return null;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function handleEvent(deliveryId, event) {
  if (processedDeliveryIds.has(deliveryId)) {
    return;
  }
  processedDeliveryIds.add(deliveryId);
  const { order } = event;
  for (const fulfillment of order.fulfillments) {
    for (const shipment of fulfillment.shipments) {
      console.log(`${event.event}: order ${order.public_id}, ${shipment.carrier} ${shipment.tracking_number}`);
    }
  }
}

const server = createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/cytronic/webhooks') {
    res.writeHead(404).end();
    return;
  }
  const rawBody = await readRawBody(req);
  if (rawBody === null) {
    res.writeHead(413).end();
    return;
  }
  let event;
  try {
    event = webhooks.constructEvent(rawBody, req.headers[webhooks.SIGNATURE_HEADER], secret);
  } catch (error) {
    res.writeHead(error instanceof WebhookSignatureError ? 401 : 400).end();
    return;
  }
  // Answer within 30 seconds; do slow work after responding.
  res.writeHead(200).end();
  handleEvent(req.headers[webhooks.DELIVERY_ID_HEADER], event);
});

server.listen(port, () => {
  console.log(`Listening on http://localhost:${port}/cytronic/webhooks`);
});
