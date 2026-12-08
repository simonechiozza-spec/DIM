# Destiny Vault Control — Bungie authorization

Official references:
- https://github.com/Bungie-net/api/wiki/OAuth-Documentation
- https://bungie-net.github.io/
- https://www.bungie.net/en/Application

Register a separate application for DVC; do not reuse or revoke existing V18 or DIM credentials. Choose Confidential for unattended refresh. Request ReadDestinyInventoryAndVault and MoveEquipDestinyItems; do not request unrelated permissions. Register the exact HTTPS callback and origin once the hosting architecture is selected. Never commit actual credentials.

Use authorization code flow with random single-use state bound to the session. Do not send scope in authorization or token requests. Exchange code server-side at https://www.bungie.net/Platform/App/OAuth/token/ with form encoding and confidential client authentication. Use the associated X-API-Key and Bearer access token for protected resources. Keep the client secret and refresh token server-side, encrypted at rest; serialize refreshes and persist replacement tokens atomically. Stop scheduled sync on revoked authorization or expired refresh token and request reauthorization. Do not log secrets or tokens.

Keep profile reads separate from explicitly confirmed transfer/equip operations. Pin selected Destiny membership and verify live ownership before writes. Do not expose a public inventory endpoint. Respect throttling and backoff; never retry ambiguous writes blindly.

DIM browser authentication is not yet integrated with this proposed background service. Do not run independent refresh loops against the same token. A backend must be implemented and deployed before unattended sync is available. Hosting, callback, token storage, session management and integration tests remain open. No credentials are required at this development stage.
