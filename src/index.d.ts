// Type declarations for the cytronic package. Field names match the API's JSON (snake_case).
// Reference: https://docs.cytronic.ai

/** Cytronic's integer id for a record: a number, or a string of digits. URLs take it. */
export type RecordId = number | string;

export type Environment = 'production' | 'development';

export interface ClientOptions {
  /** API token. Defaults to the CYTRONIC_TOKEN environment variable. */
  token?: string;
  /** Selects the base URL. Defaults to 'production'. */
  environment?: Environment;
  /** Overrides environment. https, or http on localhost only. A trailing "/" is added when missing. */
  baseUrl?: string;
  /** Timeout per request attempt, in milliseconds. Defaults to 30000. */
  timeoutMs?: number;
  /** Retries for GET requests after a connection error or a 429, 502, 503 or 504. Defaults to 2. */
  maxRetries?: number;
}

export interface Page<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface PageParams {
  /** Page size. The API defaults to 100. */
  limit?: number;
  offset?: number;
}

// Records

export interface Variant {
  id: number;
  public_id: string;
  name: string;
  sku: string;
  barcode: string;
}

export interface Product {
  id: number;
  public_id: string;
  name: string;
  variants: Variant[];
}

/** Whether you cancelled the order. */
export type OrderStatus = 'open' | 'cancelled';

/** Whether Cytronic accepted the order. 'complete' means accepted, not shipped. */
export type OrderState = 'complete' | 'warning' | 'failed' | 'cancelled';

export interface OrderLine {
  id: number;
  public_id: string;
  /** The variant's public_id. */
  variant: string;
  /** The variant's SKU. */
  sku: string;
  quantity: number;
  /** Unit price as a decimal string, such as "19.99". */
  price: string;
  /** ISO 4217 code, or "" when not given. */
  currency: string;
}

export interface Shipment {
  tracking_number: string;
  tracking_url: string;
  carrier: string;
  service: string;
  /** Cytronic tracking page, safe to send to the recipient. Blank until the label has a tracking number. */
  public_tracking_url?: string;
}

export interface Fulfillment {
  id: number;
  /** Set once every box is labelled and packed. The order has shipped when this is set. */
  completed_at: string | null;
  shipments: Shipment[];
}

export type AttachmentKind = 'packing_slip' | 'shipping_label';

export interface Attachment {
  id: number;
  /** The name Cytronic gave the file. */
  filename: string;
  kind: AttachmentKind;
  /** Bytes. Present on the upload response only. */
  size?: number;
  created_at: string;
}

export interface Order {
  id: number;
  public_id: string;
  status: OrderStatus;
  state: OrderState;
  email: string;
  phone: string;
  first_name: string;
  last_name: string;
  company: string;
  address1: string;
  address2: string;
  city: string;
  province_code: string;
  postal_code: string;
  country_code: string;
  shipping_method: string;
  warehouse: number;
  created_at: string;
  updated_at: string;
  lines: OrderLine[];
  fulfillments: Fulfillment[];
  attachments: Attachment[];
}

export interface InventoryItem {
  id: number;
  sku: string;
  barcode: string;
  image_url: string;
  /** Decimal string. Set by Cytronic at receiving. */
  length: string | null;
  width: string | null;
  height: string | null;
  dimensional_units: string;
  /** Decimal string. Set by Cytronic at receiving. */
  weight: string | null;
  weight_units: string;
  hs_tariff_number: string;
  origin_country: string;
  product_name: string | null;
  variant_name: string | null;
  /** Units physically in the warehouse. */
  on_hand: number;
  /** Units held for orders being picked. */
  allocated: number;
  /** Units held back by Cytronic operations. */
  reserved: number;
  /** on_hand minus allocated minus reserved: what new orders can draw on. */
  available: number;
  /** Units on a presale inbound not yet received. */
  presale: number;
  /** Units on open inbound shipments not yet received. */
  pending_inbound_qty: number;
}

export type WebhookEventName = 'fulfillment.completed';

export interface WebhookEvent {
  event: WebhookEventName;
  /** The order as GET /v1/orders/{id}/ returned it when the fulfillment completed. */
  order: Order;
}

// Request bodies

export interface VariantCreateParams {
  public_id: string;
  sku: string;
  name?: string;
  barcode?: string;
}

export interface VariantReplaceParams {
  sku: string;
  name?: string;
  barcode?: string;
}

export interface VariantUpdateParams {
  sku?: string;
  name?: string;
  barcode?: string;
}

export interface ProductCreateParams {
  public_id: string;
  name?: string;
  variants: VariantCreateParams[];
}

/** PUT: variants left out are deleted. */
export interface ProductReplaceParams {
  name?: string;
  variants: VariantCreateParams[];
}

/** A variant in a PATCH, matched by public_id. A new one needs sku. */
export interface ProductVariantUpdateParams extends VariantUpdateParams {
  public_id: string;
}

/** PATCH: variants named by public_id are updated, new ones added, none removed. */
export interface ProductUpdateParams {
  name?: string;
  variants?: ProductVariantUpdateParams[];
}

export interface OrderLineCreateParams {
  public_id: string;
  /** The variant's public_id. */
  variant: string;
  quantity: number;
  /** Unit price as a decimal string, such as "19.99". */
  price: string;
  currency?: string;
}

/** A line in a PATCH, matched by public_id. A new one needs variant, quantity and price. */
export interface OrderLineUpdateParams {
  public_id: string;
  variant?: string;
  quantity?: number;
  price?: string;
  currency?: string;
}

export interface OrderContactFields {
  email?: string;
  phone?: string;
  first_name?: string;
  last_name?: string;
  company?: string;
  address2?: string;
  /** Required for US addresses. */
  province_code?: string;
  /** Required for US addresses. */
  postal_code?: string;
  /** A method name agreed with Cytronic at setup. */
  shipping_method?: string;
}

export interface OrderCreateParams extends OrderContactFields {
  public_id: string;
  /** Cytronic warehouse id, given to you at setup. */
  warehouse: number;
  address1: string;
  city: string;
  /** ISO 3166-1 alpha-2. */
  country_code: string;
  lines: OrderLineCreateParams[];
}

/** PUT: fields left out go blank and lines left out are removed. public_id and warehouse cannot change. */
export interface OrderReplaceParams extends OrderContactFields {
  address1: string;
  city: string;
  country_code: string;
  lines: OrderLineCreateParams[];
}

/** PATCH: changes only the fields named. Lines named by public_id are updated, new ones added, none removed. */
export interface OrderUpdateParams extends OrderContactFields {
  address1?: string;
  city?: string;
  country_code?: string;
  lines?: OrderLineUpdateParams[];
}

export interface UploadAttachmentOptions {
  /** Required for a Buffer, Uint8Array or unnamed Blob. Defaults to the file's name for a path or File. */
  filename?: string;
}

// Filters

export interface ProductListFilters {
  public_id?: string;
}

export interface OrderListFilters {
  public_id?: string;
}

export interface InventoryListFilters {
  sku?: string;
}

/** The API documents no variant filters. Keys given here are sent as query parameters. */
export type VariantListFilters = Record<string, string | number | boolean | undefined>;

export interface ProductListPageParams extends PageParams, ProductListFilters {}

export interface OrderListPageParams extends PageParams, OrderListFilters {}

export interface InventoryListPageParams extends PageParams, InventoryListFilters {}

export type VariantListPageParams = PageParams & VariantListFilters;

// Resources

export interface ProductsResource {
  /** Every product in id order, following next links. Use with for await. */
  list(filters?: ProductListFilters): AsyncGenerator<Product, void, undefined>;
  listPage(params?: ProductListPageParams): Promise<Page<Product>>;
  create(data: ProductCreateParams): Promise<Product>;
  retrieve(id: RecordId): Promise<Product>;
  /** PATCH. */
  update(id: RecordId, data: ProductUpdateParams): Promise<Product>;
  /** PUT. */
  replace(id: RecordId, data: ProductReplaceParams): Promise<Product>;
  delete(id: RecordId): Promise<void>;
  /** Same as delete. */
  del(id: RecordId): Promise<void>;
}

export interface VariantsResource {
  list(productId: RecordId, filters?: VariantListFilters): AsyncGenerator<Variant, void, undefined>;
  listPage(productId: RecordId, params?: VariantListPageParams): Promise<Page<Variant>>;
  create(productId: RecordId, data: VariantCreateParams): Promise<Variant>;
  retrieve(productId: RecordId, id: RecordId): Promise<Variant>;
  /** PATCH. */
  update(productId: RecordId, id: RecordId, data: VariantUpdateParams): Promise<Variant>;
  /** PUT. */
  replace(productId: RecordId, id: RecordId, data: VariantReplaceParams): Promise<Variant>;
  delete(productId: RecordId, id: RecordId): Promise<void>;
  /** Same as delete. */
  del(productId: RecordId, id: RecordId): Promise<void>;
}

export interface OrdersResource {
  /** Every order in id order (oldest first), following next links. Use with for await. */
  list(filters?: OrderListFilters): AsyncGenerator<Order, void, undefined>;
  listPage(params?: OrderListPageParams): Promise<Page<Order>>;
  /** The order with this public_id, or null. */
  find(publicId: string): Promise<Order | null>;
  create(data: OrderCreateParams): Promise<Order>;
  retrieve(id: RecordId): Promise<Order>;
  /** PATCH. */
  update(id: RecordId, data: OrderUpdateParams): Promise<Order>;
  /** PUT. */
  replace(id: RecordId, data: OrderReplaceParams): Promise<Order>;
  delete(id: RecordId): Promise<void>;
  /** Same as delete. */
  del(id: RecordId): Promise<void>;
  /** Cancels until picking starts. Cancelling twice is safe. */
  cancel(id: RecordId): Promise<Order>;
  /** Uploads a packing slip. file is a Blob, a Buffer or Uint8Array, or a path read from disk. */
  uploadAttachment(
    id: RecordId,
    file: Blob | Uint8Array | string,
    options?: UploadAttachmentOptions,
  ): Promise<Attachment & { size: number }>;
  /** Development only: completes the order with fake tracking and sends the webhook. NotFoundError in production. */
  testFulfillment(id: RecordId): Promise<Order>;
}

export interface InventoryResource {
  /** Every inventory row in sku order, following next links. Use with for await. */
  list(filters?: InventoryListFilters): AsyncGenerator<InventoryItem, void, undefined>;
  listPage(params?: InventoryListPageParams): Promise<Page<InventoryItem>>;
  /** The row for this SKU, or null. */
  find(sku: string): Promise<InventoryItem | null>;
}

// Client

export declare class Cytronic {
  constructor(options?: ClientOptions);
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly maxRetries: number;
  readonly products: ProductsResource;
  readonly variants: VariantsResource;
  readonly orders: OrdersResource;
  readonly inventory: InventoryResource;
}

export default Cytronic;

export declare const VERSION: string;

// Errors

/** A field's errors: messages, or nested errors for lines and variants. */
export type ErrorDetail = string | ErrorDetail[] | { [key: string]: ErrorDetail };

/** A 400 body: {"field": ["msg"]}, {"non_field_errors": ["msg"]} or {"detail": "msg"}. */
export type ValidationErrors = { [field: string]: ErrorDetail };

export declare class CytronicError extends Error {
  constructor(message?: string, options?: { cause?: unknown });
}

export declare class APIError extends CytronicError {
  constructor(status: number, body: unknown, message: string);
  readonly status: number;
  /** The parsed JSON body, or the raw text when it was not JSON. */
  readonly body: unknown;
}

export declare class BadRequestError extends APIError {
  /** The 400 body as an object. */
  readonly errors: ValidationErrors;
}

export declare class AuthenticationError extends APIError {}

export declare class PermissionDeniedError extends APIError {}

export declare class NotFoundError extends APIError {}

export declare class UnsupportedMediaTypeError extends APIError {}

export declare class ServerError extends APIError {}

/** The request did not get a response: connection refused, DNS failure or timeout. */
export declare class APIConnectionError extends CytronicError {}

export declare class WebhookSignatureError extends CytronicError {}

// Webhooks

export declare namespace webhooks {
  /** Header carrying base64(HMAC-SHA256(secret, raw body)). Lowercase, as node:http stores it. */
  export const SIGNATURE_HEADER: 'x-cytronic-hmac-sha256';
  /** Header carrying the delivery id, the same on every retry. Lowercase, as node:http stores it. */
  export const DELIVERY_ID_HEADER: 'x-cytronic-delivery-id';
  /** True when signature matches the raw body. False when signature is missing. Compares in constant time. */
  export function verifySignature(
    rawBody: string | Uint8Array,
    signature: string | readonly string[] | null | undefined,
    secret: string,
  ): boolean;
  /** The parsed event. Throws WebhookSignatureError when the signature is missing or does not match. */
  export function constructEvent(
    rawBody: string | Uint8Array,
    signature: string | readonly string[] | null | undefined,
    secret: string,
  ): WebhookEvent;
}
