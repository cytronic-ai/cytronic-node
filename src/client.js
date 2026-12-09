import { CytronicError } from './errors.js';
import { InventoryResource, OrdersResource, ProductsResource, VariantsResource } from './resources.js';
import { Transport } from './transport.js';

const BASE_URLS = {
  production: 'https://api.cytronic.ai/v1/',
  development: 'https://api.cytronic.dev/v1/',
};

function isLoopbackHost(hostname) {
  return (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname === '[::1]' ||
    /^127(\.\d{1,3}){3}$/.test(hostname)
  );
}

function resolveBaseUrl(environment, baseUrl) {
  if (baseUrl === undefined) {
    if (!Object.hasOwn(BASE_URLS, environment)) {
      throw new CytronicError(`environment must be 'production' or 'development', got ${JSON.stringify(environment)}.`);
    }
    return BASE_URLS[environment];
  }
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new CytronicError(`baseUrl must be an absolute URL, got ${JSON.stringify(baseUrl)}.`);
  }
  // Plain http would send the token in cleartext, so it is allowed only for a server on this machine.
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopbackHost(url.hostname))) {
    throw new CytronicError(`baseUrl must be an https URL, or http on localhost, got ${JSON.stringify(baseUrl)}.`);
  }
  if (url.search || url.hash) {
    throw new CytronicError(`baseUrl must not have a query or fragment, got ${JSON.stringify(baseUrl)}.`);
  }
  // Paths are resolved against the base URL, so it needs its trailing "/" to keep the /v1/ segment.
  if (!url.pathname.endsWith('/')) {
    url.pathname = `${url.pathname}/`;
  }
  return url.href;
}

export class Cytronic {
  constructor({
    token = process.env.CYTRONIC_TOKEN,
    environment = 'production',
    baseUrl,
    timeoutMs = 30000,
    maxRetries = 2,
  } = {}) {
    if (typeof token !== 'string' || token === '') {
      throw new CytronicError('No Cytronic API token. Pass { token } or set the CYTRONIC_TOKEN environment variable.');
    }
    if (!(Number.isFinite(timeoutMs) && timeoutMs > 0)) {
      throw new CytronicError(`timeoutMs must be a positive number, got ${JSON.stringify(timeoutMs)}.`);
    }
    if (!(Number.isInteger(maxRetries) && maxRetries >= 0)) {
      throw new CytronicError(`maxRetries must be a whole number of 0 or more, got ${JSON.stringify(maxRetries)}.`);
    }
    this.baseUrl = resolveBaseUrl(environment, baseUrl);
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
    const transport = new Transport({ token, baseUrl: this.baseUrl, timeoutMs, maxRetries });
    this.products = new ProductsResource(transport);
    this.variants = new VariantsResource(transport);
    this.orders = new OrdersResource(transport);
    this.inventory = new InventoryResource(transport);
  }
}
