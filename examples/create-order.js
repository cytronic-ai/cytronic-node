// Creates a product and an order in the development environment, then reads the order until Cytronic accepts it.
// Run: CYTRONIC_TOKEN='<your-api-token>' CYTRONIC_WAREHOUSE_ID=<test warehouse id> node examples/create-order.js
import { setTimeout as sleep } from 'node:timers/promises';

import Cytronic, { BadRequestError } from 'cytronic';

const warehouseId = Number(process.env.CYTRONIC_WAREHOUSE_ID);
if (!Number.isInteger(warehouseId)) {
  throw new Error('Set CYTRONIC_WAREHOUSE_ID to your test warehouse id.');
}

const client = new Cytronic({ environment: 'development' });

// Every order line points at a variant, so the product comes first.
const products = await client.products.listPage({ public_id: 'tee' });
if (products.results.length === 0) {
  await client.products.create({
    public_id: 'tee',
    name: 'Logo Tee',
    variants: [{ public_id: 'tee-red-m', name: 'Red / M', sku: 'TEE-RED-M' }],
  });
}

const publicId = `example-${Date.now()}`;
let order;
try {
  order = await client.orders.create({
    public_id: publicId,
    warehouse: warehouseId,
    first_name: 'Jane',
    last_name: 'Doe',
    address1: '1915 Mark Pl',
    city: 'Concord',
    province_code: 'CA',
    postal_code: '94520',
    country_code: 'US',
    lines: [{ public_id: `${publicId}-1`, variant: 'tee-red-m', quantity: 2, price: '19.99', currency: 'USD' }],
  });
} catch (error) {
  if (error instanceof BadRequestError) {
    console.error(`Order refused: ${error.message}`, error.errors);
    process.exit(1);
  }
  throw error;
}
console.log(`Created order ${order.id} (${order.public_id}), state ${order.state}`);

// 'complete' means accepted for fulfillment, not shipped.
let latest = order;
for (let attempt = 0; attempt < 10 && latest.state !== 'complete'; attempt += 1) {
  await sleep(2000);
  latest = await client.orders.retrieve(order.id);
}
console.log(`State: ${latest.state}`);
