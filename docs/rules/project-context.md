# Project Context — state, decisions, gotchas

Living document: update when a decision is made or a gotcha is discovered. Dense one-liners only — this file is LLM context on every request.

## Current state (2026-07-14)

- Full rebuild of the original auth-demo into the RentKeeper API is complete: sign-up / sign-in / refresh / logout, `/api/me` + preferences, health, Swagger, CI. 128 unit + 18 e2e tests.
- Implemented product surface is auth + user profile only. No feature modules (properties, payments, tenants) exist yet — they go under `src/modules/` per architecture.md.

## Key decisions and WHY (do not re-litigate without reason)

- **ROPC / Direct Access Grants** deliberately chosen over browser PKCE: native mobile UX, app never sees Keycloak. Tradeoffs documented in authentication.md.
- **Two Keycloak clients** (`rentkeeper-backend-auth` grant-only / `rentkeeper-admin` service account): compromise of one secret must not grant both token issuance and user management.
- **App DB is the source of truth** for active users: a Keycloak identity without an ACTIVE local row cannot sign in or use tokens (403 `APP_USER_NOT_FOUND` / `USER_BLOCKED`).
- **Realm import embeds a `declarative-user-profile` component** making firstName/lastName optional — Keycloak 26's default profile otherwise breaks ROPC for nameless users ("Account is not fully set up"). Never remove it.
- **Migrations run via `src/core/database/run-migrations.ts`** (DataSource API): typeorm v1's own CLI crashes on ESM (`yargs`). Also auto-run at boot (`migrationsRun: true`).
- **Filter registration order is load-bearing**: Nest reverses global filters, so `TypeOrmExceptionFilter` must stay the LAST `APP_FILTER` provider to win over the catch-all (comment in `app.module.ts` cites Nest source).
- **jose@6 is ESM-only** (via jwks-rsa): runtime needs Node ≥22.12 (`engines` + `.nvmrc`); jest needs `transformIgnorePatterns`; `jwks-rsa` is file-scope mocked in `auth.guard.spec.ts` only. Nest CLI rewrites tsconfig aliases in `dist`, so production is unaffected.
- **`pnpm-workspace.yaml` is settings-only** (no `packages:` field) — requires pnpm 10 (`packageManager` field pins it; pnpm 9 fails with "packages field missing or empty").
- **Guard splits 401 vs 503**: bad/expired token → 401; JWKS/Keycloak outage → 503 (a Keycloak outage must not mass-logout mobile clients).
- **Refresh endpoint has no side effects**: no lockout counters, no `lastLoginAt`, no session writes; blocked/missing users get revoked + 403.
- **CORS is fail-closed** and Swagger works regardless (same-origin). `TRUST_PROXY=false` default — enabling it while directly exposed lets clients spoof IPs past rate limits.
- **Nest Logger is silenced under jest** (`jest.setup.ts`) — specs intentionally drive error paths; assertions never read logs.

## Open follow-ups (ticket-worthy, not blockers)

1. Orphaned Keycloak identities: `RECONCILE:` log lines have no consumer; add a reconciliation job. Also consider a partial unique email index before any soft-delete flow ships.
2. Exception filter maps only 400/401/403/404/429 for non-AppExceptions — other 4xx fall through with code `INTERNAL_SERVER_ERROR`.
3. E2E runs accumulate users in the dev Keycloak realm — add admin-API cleanup in `afterAll`.
4. Password lifecycle missing: change/forgot/reset; `PENDING_VERIFICATION` status exists but nothing sets it.
5. Social providers are placeholders (`NativeAuthProvider` scaffolding); Keycloak refresh-token rotation not enabled in the realm (old refresh tokens stay valid until expiry).
6. Production logging is Nest default — consider nestjs-pino (would pick up request IDs automatically) + `app.enableShutdownHooks()`.
