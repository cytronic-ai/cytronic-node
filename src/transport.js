import { APIConnectionError, APIError, CytronicError, errorFromResponse } from './errors.js';
import { VERSION } from './version.js';

const USER_AGENT = `cytronic-node/${VERSION}`;
const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);
const FIRST_RETRY_DELAY_MS = 500;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseBody(text) {
  if (text === '') {
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// Sends requests for one client. The token lives in a private field, so neither util.inspect nor JSON.stringify
// can reach it.
export class Transport {
  #token;
  #baseUrl;
  #timeoutMs;
  #maxRetries;

  constructor({ token, baseUrl, timeoutMs, maxRetries }) {
    this.#token = token;
    this.#baseUrl = baseUrl;
    this.#timeoutMs = timeoutMs;
    this.#maxRetries = maxRetries;
  }

  request(method, path, { query, json, form } = {}) {
    const url = new URL(path, this.#baseUrl);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }
    return this.#send(method, url, { json, form });
  }

  async *paginate(path, query) {
    let page = await this.request('GET', path, { query });
    yield* page.results;
    while (page.next) {
      page = await this.#send('GET', this.#sameOriginUrl(page.next), {});
      yield* page.results;
    }
  }

  // A next link is followed only on the base URL's origin, so the token never goes to another host.
  #sameOriginUrl(link) {
    const url = new URL(link, this.#baseUrl);
    const baseOrigin = new URL(this.#baseUrl).origin;
    if (url.origin !== baseOrigin) {
      throw new CytronicError(`Refusing to follow a next link to ${url.origin}: the client's base URL is on ${baseOrigin}.`);
    }
    return url;
  }

  async #send(method, url, { json, form }) {
    const headers = {
      Accept: 'application/json',
      Authorization: `Token ${this.#token}`,
      'User-Agent': USER_AGENT,
    };
    let body;
    if (json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(json);
    } else if (form !== undefined) {
      body = form;
    }
    // Only reads are retried: a write that timed out may have gone through.
    const retryable = method === 'GET';
    for (let attempt = 0; ; attempt += 1) {
      const canRetry = retryable && attempt < this.#maxRetries;
      let response;
      try {
        response = await this.#fetchOnce(method, url, headers, body);
      } catch (error) {
        if (error instanceof APIConnectionError && canRetry) {
          await sleep(FIRST_RETRY_DELAY_MS * 2 ** attempt);
          continue;
        }
        throw error;
      }
      if (RETRYABLE_STATUSES.has(response.status) && canRetry) {
        await sleep(FIRST_RETRY_DELAY_MS * 2 ** attempt);
        continue;
      }
      return this.#handleResponse(response);
    }
  }

  async #fetchOnce(method, url, headers, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.#timeoutMs);
    try {
      const response = await fetch(url, { method, headers, body, signal: controller.signal, redirect: 'manual' });
      const text = await response.text();
      return { status: response.status, location: response.headers.get('location'), text };
    } catch (error) {
      const target = `${method} ${url.origin}${url.pathname}`;
      if (controller.signal.aborted) {
        throw new APIConnectionError(`Request timed out after ${this.#timeoutMs} ms: ${target}`, { cause: error });
      }
      const reason = error?.cause?.message ?? error?.message ?? String(error);
      throw new APIConnectionError(`Could not reach the Cytronic API: ${target}: ${reason}`, { cause: error });
    } finally {
      clearTimeout(timer);
    }
  }

  #handleResponse({ status, location, text }) {
    const body = parseBody(text);
    // Redirects are not followed: every v1 path ends in "/", and following one could send the token elsewhere.
    if (status >= 300 && status < 400) {
      throw new APIError(status, body, `Redirect (HTTP ${status}) to ${location} not followed. Check the base URL.`);
    }
    if (status >= 400) {
      throw errorFromResponse(status, body);
    }
    if (typeof body === 'string') {
      throw new APIError(status, body, `Expected JSON from the Cytronic API, got a non-JSON body (HTTP ${status}).`);
    }
    return body;
  }
}
