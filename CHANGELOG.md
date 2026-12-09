# Changelog

## 0.1.0

First release.

- `Cytronic` client for the Cytronic API v1: production and development environments, `baseUrl` override, token from `CYTRONIC_TOKEN`.
- Products, variants, orders and inventory: `list` (async iterator over every page), `listPage`, `create`, `retrieve`, `update` (PATCH), `replace` (PUT), `delete` (alias `del`).
- Orders: `find`, `cancel`, `uploadAttachment`, `testFulfillment`. Inventory: `find`.
- Errors: `CytronicError`, `APIError`, `BadRequestError`, `AuthenticationError`, `PermissionDeniedError`, `NotFoundError`, `UnsupportedMediaTypeError`, `ServerError`, `APIConnectionError`, `WebhookSignatureError`.
- GET requests retried on connection errors and 429, 502, 503 and 504. Writes never retried.
- `next` links followed only on the base URL's origin. Redirects not followed.
- `webhooks.verifySignature` and `webhooks.constructEvent` for `fulfillment.completed` events.
- TypeScript declarations for every method and record.
