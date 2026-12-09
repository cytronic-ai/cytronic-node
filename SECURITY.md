# Security

Report security issues privately through GitHub: open the repository's Security tab and choose "Report a vulnerability". Do not open a public issue for them.

Include what you found, how to reproduce it and the version or commit you tested. Do not include a working API token.

## Using this package safely

- The API token can create and cancel orders. Use it in server code only, never in browser code, a mobile app or a public repository.
- Read the token from the environment (`CYTRONIC_TOKEN`) or a secrets store, not from source code.
- Verify every webhook with `webhooks.constructEvent` or `webhooks.verifySignature` against the raw request body, and reject a request that fails with a 401.
