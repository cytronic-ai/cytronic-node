// Lists open orders with no completed fulfillment, and the available stock for each line's SKU.
// Run: CYTRONIC_TOKEN='<your-api-token>' node examples/list-unshipped-orders.js
import Cytronic from 'cytronic';

const client = new Cytronic({ environment: 'development' });
const stockBySku = new Map();

for await (const order of client.orders.list()) {
  const shipped = order.fulfillments.some((fulfillment) => fulfillment.completed_at);
  if (order.status !== 'open' || shipped) {
    continue;
  }
  console.log(`${order.public_id} (id ${order.id}): state ${order.state}`);
  for (const line of order.lines) {
    if (!stockBySku.has(line.sku)) {
      stockBySku.set(line.sku, await client.inventory.find(line.sku));
    }
    const stock = stockBySku.get(line.sku);
    const available = stock ? stock.available : 'no inventory row';
    console.log(`  ${line.sku} x ${line.quantity}, available: ${available}`);
  }
}
