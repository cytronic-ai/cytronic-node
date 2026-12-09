import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';

const RECORD_ID_PATTERN = /^\d+$/;

function describeValue(value) {
  return typeof value === 'string' ? JSON.stringify(value) : String(value);
}

// URLs take Cytronic's integer id. Anything else would build a wrong path, so it fails here instead of at the API.
function idSegment(id, argumentName) {
  const text = typeof id === 'number' ? String(id) : id;
  if (typeof text !== 'string' || !RECORD_ID_PATTERN.test(text)) {
    throw new TypeError(`${argumentName} must be Cytronic's integer id, got ${describeValue(id)}.`);
  }
  return text;
}

function requireData(data) {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new TypeError(`data must be an object, got ${describeValue(data)}.`);
  }
  return data;
}

// An empty filter value is ignored by the API, which would turn a lookup into a list of everything.
function requireLookupValue(value, argumentName) {
  if (typeof value !== 'string' || value === '') {
    throw new TypeError(`${argumentName} must be a non-empty string, got ${describeValue(value)}.`);
  }
  return value;
}

function productPath(id) {
  return `products/${idSegment(id, 'id')}/`;
}

function variantsPath(productId) {
  return `products/${idSegment(productId, 'productId')}/variants/`;
}

function variantPath(productId, id) {
  return `${variantsPath(productId)}${idSegment(id, 'id')}/`;
}

function orderPath(id) {
  return `orders/${idSegment(id, 'id')}/`;
}

function contentTypeFor(filename) {
  return /\.pdf$/i.test(filename) ? 'application/pdf' : 'application/octet-stream';
}

function requireFilename(filename) {
  if (typeof filename !== 'string' || filename === '') {
    throw new TypeError('filename is required when file is a Buffer, Uint8Array or Blob without a name.');
  }
  return filename;
}

async function attachmentPart(file, filename) {
  if (typeof file === 'string') {
    const name = filename ?? basename(file);
    const bytes = await readFile(file);
    return { blob: new Blob([bytes], { type: contentTypeFor(name) }), name };
  }
  if (file instanceof Blob) {
    const name = requireFilename(filename ?? file.name);
    const blob = file.type ? file : new Blob([file], { type: contentTypeFor(name) });
    return { blob, name };
  }
  if (file instanceof Uint8Array) {
    const name = requireFilename(filename);
    return { blob: new Blob([file], { type: contentTypeFor(name) }), name };
  }
  throw new TypeError(`file must be a Blob, a Buffer or Uint8Array, or a file path, got ${describeValue(file)}.`);
}

export class ProductsResource {
  #transport;

  constructor(transport) {
    this.#transport = transport;
  }

  list(filters) {
    return this.#transport.paginate('products/', filters);
  }

  async listPage(params) {
    return this.#transport.request('GET', 'products/', { query: params });
  }

  async create(data) {
    return this.#transport.request('POST', 'products/', { json: requireData(data) });
  }

  async retrieve(id) {
    return this.#transport.request('GET', productPath(id));
  }

  async update(id, data) {
    return this.#transport.request('PATCH', productPath(id), { json: requireData(data) });
  }

  async replace(id, data) {
    return this.#transport.request('PUT', productPath(id), { json: requireData(data) });
  }

  async delete(id) {
    await this.#transport.request('DELETE', productPath(id));
  }

  async del(id) {
    return this.delete(id);
  }
}

export class VariantsResource {
  #transport;

  constructor(transport) {
    this.#transport = transport;
  }

  list(productId, filters) {
    return this.#transport.paginate(variantsPath(productId), filters);
  }

  async listPage(productId, params) {
    return this.#transport.request('GET', variantsPath(productId), { query: params });
  }

  async create(productId, data) {
    return this.#transport.request('POST', variantsPath(productId), { json: requireData(data) });
  }

  async retrieve(productId, id) {
    return this.#transport.request('GET', variantPath(productId, id));
  }

  async update(productId, id, data) {
    return this.#transport.request('PATCH', variantPath(productId, id), { json: requireData(data) });
  }

  async replace(productId, id, data) {
    return this.#transport.request('PUT', variantPath(productId, id), { json: requireData(data) });
  }

  async delete(productId, id) {
    await this.#transport.request('DELETE', variantPath(productId, id));
  }

  async del(productId, id) {
    return this.delete(productId, id);
  }
}

export class OrdersResource {
  #transport;

  constructor(transport) {
    this.#transport = transport;
  }

  list(filters) {
    return this.#transport.paginate('orders/', filters);
  }

  async listPage(params) {
    return this.#transport.request('GET', 'orders/', { query: params });
  }

  async find(publicId) {
    requireLookupValue(publicId, 'publicId');
    const page = await this.#transport.request('GET', 'orders/', { query: { public_id: publicId } });
    return page.results.find((order) => order.public_id === publicId) ?? null;
  }

  async create(data) {
    return this.#transport.request('POST', 'orders/', { json: requireData(data) });
  }

  async retrieve(id) {
    return this.#transport.request('GET', orderPath(id));
  }

  async update(id, data) {
    return this.#transport.request('PATCH', orderPath(id), { json: requireData(data) });
  }

  async replace(id, data) {
    return this.#transport.request('PUT', orderPath(id), { json: requireData(data) });
  }

  async delete(id) {
    await this.#transport.request('DELETE', orderPath(id));
  }

  async del(id) {
    return this.delete(id);
  }

  async cancel(id) {
    return this.#transport.request('POST', `${orderPath(id)}cancel/`);
  }

  async uploadAttachment(id, file, options = {}) {
    const path = `${orderPath(id)}attachments/`;
    const { blob, name } = await attachmentPart(file, options.filename);
    const form = new FormData();
    form.append('file', blob, name);
    return this.#transport.request('POST', path, { form });
  }

  async testFulfillment(id) {
    return this.#transport.request('POST', `${orderPath(id)}test-fulfillment/`);
  }
}

export class InventoryResource {
  #transport;

  constructor(transport) {
    this.#transport = transport;
  }

  list(filters) {
    return this.#transport.paginate('inventory/', filters);
  }

  async listPage(params) {
    return this.#transport.request('GET', 'inventory/', { query: params });
  }

  async find(sku) {
    requireLookupValue(sku, 'sku');
    const page = await this.#transport.request('GET', 'inventory/', { query: { sku } });
    return page.results.find((row) => row.sku === sku) ?? null;
  }
}
