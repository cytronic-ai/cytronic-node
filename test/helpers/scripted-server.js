import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';

import { Cytronic } from '../../src/index.js';

export const TEST_TOKEN = 'test-token-not-a-real-token';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// A real HTTP server on 127.0.0.1. Each request is recorded, then answered by `script`: an array of replies used in
// order, or a function of the recorded request. A reply is { status, json, text, headers, delayMs, dropConnection }.
export async function startScriptedServer(script = []) {
  const requests = [];
  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', async () => {
      const recorded = { method: req.method, path: req.url, headers: req.headers, body: Buffer.concat(chunks) };
      requests.push(recorded);
      const reply = typeof script === 'function' ? script(recorded) : script.shift();
      if (reply === undefined) {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ detail: 'No scripted reply left.' }));
        return;
      }
      if (reply.dropConnection) {
        req.socket.destroy();
        return;
      }
      if (reply.delayMs) {
        await sleep(reply.delayMs);
      }
      const isJson = reply.json !== undefined;
      res.writeHead(reply.status ?? 200, {
        ...(isJson ? { 'content-type': 'application/json' } : {}),
        ...reply.headers,
      });
      res.end(isJson ? JSON.stringify(reply.json) : (reply.text ?? ''));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    origin,
    baseUrl: `${origin}/v1/`,
    requests,
    close() {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

// Runs `body` against a fresh server and closes the server afterwards.
export async function withServer(script, body) {
  const server = await startScriptedServer(script);
  try {
    await body(server);
  } finally {
    await server.close();
  }
}

// A base URL on a port nothing listens on, for connection errors.
export async function closedPortBaseUrl() {
  const server = await startScriptedServer();
  await server.close();
  return server.baseUrl;
}

export function clientFor(server, options = {}) {
  return new Cytronic({ token: TEST_TOKEN, baseUrl: server.baseUrl, ...options });
}

export function jsonBody(request) {
  return JSON.parse(request.body.toString('utf8'));
}

export function page(results, { next = null, previous = null, count = results.length } = {}) {
  return { count, next, previous, results };
}
