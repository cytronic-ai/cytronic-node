// Compiled by `npm run typecheck`, never run. Checks that the declarations describe the documented usage.
import Cytronic, {
  APIConnectionError,
  BadRequestError,
  Cytronic as NamedCytronic,
  CytronicError,
  NotFoundError,
  VERSION,
  WebhookSignatureError,
  webhooks,
} from 'cytronic';
import type {
  Attachment,
  ErrorDetail,
  InventoryItem,
  Order,
  OrderState,
  Page,
  Product,
  Shipment,
  Variant,
  WebhookEvent,
} from 'cytronic';

export async function quickstart(): Promise<void> {
  const client = new Cytronic({ token: '<your-api-token>', environment: 'development' });
  const sameClass: typeof NamedCytronic = Cytronic;
  const local = new sameClass({ baseUrl: 'http://localhost:8000/v1/', timeoutMs: 5000, maxRetries: 0 });
  const baseUrl: string = local.baseUrl;

  const product: Product = await client.products.create({
    public_id: 'tee',
    name: 'Logo Tee',
    variants: [{ public_id: 'tee-red-m', name: 'Red / M', sku: 'TEE-RED-M' }],
  });
  const firstVariant: Variant | undefined = product.variants[0];

  const order: Order = await client.orders.create({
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

  const latest = await client.orders.retrieve(order.id);
  const state: OrderState = latest.state;
  const shipped = latest.fulfillments.filter((fulfillment) => fulfillment.completed_at !== null);
  const trackingNumbers: string[] = shipped.flatMap((fulfillment) =>
    fulfillment.shipments.map((shipment: Shipment) => shipment.tracking_number),
  );
  console.log(baseUrl, firstVariant?.sku, state, trackingNumbers, VERSION);
}

export async function everyMethod(): Promise<void> {
  const client = new Cytronic();

  for await (const product of client.products.list({ public_id: 'tee' })) {
    const name: string = product.name;
    console.log(name);
  }
  const productPage: Page<Product> = await client.products.listPage({ limit: 50, offset: 100 });
  await client.products.retrieve('12');
  await client.products.update(12, { name: 'Logo Tee', variants: [{ public_id: 'tee-red-l', sku: 'TEE-RED-L' }] });
  await client.products.replace(12, { variants: [{ public_id: 'tee-red-m', sku: 'TEE-RED-M' }] });
  const deleted: void = await client.products.delete(12);
  await client.products.del(12);

  for await (const variant of client.variants.list(12)) {
    console.log(variant.barcode);
  }
  await client.variants.listPage(12, { limit: 10 });
  await client.variants.create(12, { public_id: 'tee-blue-m', sku: 'TEE-BLUE-M' });
  await client.variants.retrieve(12, 30);
  await client.variants.update(12, 30, { barcode: '012345678905' });
  await client.variants.replace(12, 30, { sku: 'TEE-BLUE-M', name: 'Blue / M' });
  await client.variants.delete(12, 30);

  for await (const order of client.orders.list()) {
    console.log(order.status);
  }
  await client.orders.listPage({ public_id: '1001', limit: 1 });
  const found: Order | null = await client.orders.find('1001');
  await client.orders.update(48213, { address2: 'Suite 200', lines: [{ public_id: '1001-1', quantity: 3 }] });
  await client.orders.replace(48213, {
    address1: '1915 Mark Pl',
    city: 'Concord',
    province_code: 'CA',
    postal_code: '94520',
    country_code: 'US',
    lines: [{ public_id: '1001-1', variant: 'tee-red-m', quantity: 1, price: '19.99' }],
  });
  const cancelled: Order = await client.orders.cancel(48213);
  const fromPath: Attachment = await client.orders.uploadAttachment(48213, './note-1001.pdf');
  const size: number = (await client.orders.uploadAttachment(48213, new Uint8Array([37, 80, 68, 70]), { filename: 'note.pdf' })).size;
  await client.orders.uploadAttachment(48213, new Blob(['%PDF']), { filename: 'note.pdf' });
  await client.orders.testFulfillment(48213);
  await client.orders.del(48213);

  for await (const row of client.inventory.list({ sku: 'TEE-RED-M' })) {
    const available: number = row.available;
    console.log(available);
  }
  const stock: InventoryItem | null = await client.inventory.find('TEE-RED-M');
  await client.inventory.listPage({ offset: 100 });

  console.log(productPage.count, deleted, found?.id, cancelled.status, fromPath.filename, size, stock?.on_hand);
}

export async function errorHandling(client: Cytronic): Promise<void> {
  try {
    await client.orders.retrieve(48213);
  } catch (error) {
    if (error instanceof BadRequestError) {
      const lineErrors: ErrorDetail | undefined = error.errors['lines'];
      console.log(error.status, error.message, lineErrors);
    } else if (error instanceof NotFoundError) {
      const body: unknown = error.body;
      console.log(body);
    } else if (error instanceof APIConnectionError) {
      console.log(error.cause);
    } else if (error instanceof CytronicError) {
      console.log(error.name);
    }
  }
}

export function handleWebhook(rawBody: Uint8Array, headers: Record<string, string | string[] | undefined>): string {
  const secret = '<your-webhook-secret>';
  const signature = headers[webhooks.SIGNATURE_HEADER];
  const valid: boolean = webhooks.verifySignature(rawBody, signature, secret);
  try {
    const event: WebhookEvent = webhooks.constructEvent(rawBody, signature, secret);
    const deliveryId = headers[webhooks.DELIVERY_ID_HEADER];
    return `${valid} ${event.event} ${event.order.public_id} ${String(deliveryId)}`;
  } catch (error) {
    if (error instanceof WebhookSignatureError) {
      return 'rejected';
    }
    throw error;
  }
}

export async function misuse(client: Cytronic): Promise<void> {
  // @ts-expect-error A product needs its variants.
  await client.products.create({ public_id: 'tee' });
  // @ts-expect-error An order line needs a price.
  await client.orders.create({ public_id: '1', warehouse: 7, address1: 'a', city: 'b', country_code: 'US', lines: [{ public_id: '1-1', variant: 'v', quantity: 1 }] });
  // @ts-expect-error Prices are decimal strings.
  await client.orders.update(1, { lines: [{ public_id: '1-1', price: 19.99 }] });
  // @ts-expect-error Orders filter by public_id only.
  await client.orders.listPage({ sku: 'TEE-RED-M' });
  // @ts-expect-error Variants take the product id first.
  await client.variants.retrieve(30);
  // @ts-expect-error environment is production or development.
  new Cytronic({ environment: 'staging' });
}
