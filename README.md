# RentKeeper API

NestJS backend for the RentKeeper / Domly mobile app (React Native Expo). REST API with native mobile authentication mediated through Keycloak.

> **AI rules:** LLM-facing documentation (architecture decisions, naming conventions, error-handling rules, auth flow details) lives in [`CLAUDE.md`](./CLAUDE.md) and [`docs/rules/`](./docs/rules/). These files are auto-loaded by Claude Code on every session and imported into the model's context.

## Authentication

Native email/password auth for mobile, mediated server-side through Keycloak. The complete reference — endpoints, architecture, security tradeoffs, and the social-login roadmap — lives in [`docs/rules/authentication.md`](docs/rules/authentication.md).

---

## Running Locally

### Prerequisites

- **Node.js 24.16.0** (pinned in `.nvmrc`). Node 20 will crash with `ERR_REQUIRE_ESM` because `jose@6` is ESM-only. After installing Node 24 via nvm, run `nvm use` in the project root to activate the correct version automatically.
- [pnpm](https://pnpm.io) — the project uses pnpm workspaces
- Docker and Docker Compose

### Development setup (infra in Docker, API on host)

```bash
# 1. Start postgres-app (:5433), postgres-keycloak (internal), redis (:6379),
#    and keycloak (:8080, health :9000). Keycloak auto-imports the realm.
docker compose up -d

# 2. Copy environment defaults and install dependencies
cp .env.example .env
pnpm install

# 3. Run database migrations against the application PostgreSQL
pnpm migration:run

# 4. Start the API in watch mode
pnpm start:dev
```

The API is available at `http://localhost:3000`. Swagger UI is at `http://localhost:3000/api/docs`.

Verify the stack is healthy:
```bash
curl localhost:3000/api/health/ready
```

Keycloak admin console: `http://localhost:8080` — credentials `admin` / `admin` (development only, never use in production).

### Full stack in Docker (API + infra)

```bash
docker compose --profile full up -d --build
```

This adds the `api` service (only activated under the `full` profile) to the compose stack. The API container uses the same image built by the `Dockerfile` (`node:24-alpine`, multi-stage).

### Reverting the last migration

```bash
pnpm migration:revert
```

Both `migration:run` and `migration:revert` use `src/core/database/run-migrations.ts` directly via the TypeORM `DataSource` API. The TypeORM v1 CLI is not used because it has known ESM compatibility issues. The application also runs `migrationsRun: true` at boot, so pending migrations execute automatically — `pnpm migration:run` is only needed for the initial setup or when running outside the app process.

---

## Tests

Unit tests (128 tests, no external dependencies):

```bash
pnpm test
```

End-to-end tests (18 tests — require the Docker Compose infra to be running and Node 24):

```bash
docker compose up -d   # if not already running
pnpm test:e2e
```

Additional test commands:

```bash
pnpm test:watch    # unit tests in watch mode
pnpm test:cov      # unit tests with coverage report
pnpm lint:ci       # lint without --fix (what CI runs — fails instead of mutating files)
```

## Continuous Integration

`.github/workflows/ci.yml` runs two jobs:

1. **checks** — `pnpm lint:ci`, `pnpm build`, `pnpm test` (Node from `.nvmrc`, pnpm 9, frozen lockfile).
2. **e2e** — starts the repo's own Docker Compose stack (both Postgres instances, Redis, Keycloak with realm import), waits for Keycloak readiness, runs `pnpm migration:run`, then `pnpm test:e2e`. Tears the stack down afterwards.

Triggers: every **pull request to `main`** (any branch name), and **pushes** to `main` or `feat/**` branches. A plain push to a branch without the `feat/` prefix does not start CI on its own — open a PR to get a run. Concurrent runs on the same ref cancel the older one.

---

## Environment Variables

Copy `.env.example` to `.env` for local development. Variables marked with * have code-level defaults (see `src/core/config/env.validation.ts`) and are included in `.env.example` as commented-out entries — uncomment to tune. All other variables must be provided.

| Variable | Default | Required | Description |
|----------|---------|----------|-------------|
| `NODE_ENV` | `development` | No * | Runtime mode. Set to `production` for production deployments. |
| `PORT` | `3000` | No * | Port the API listens on. |
| `DATABASE_URL` | — | Yes | PostgreSQL connection URL for the application database. Example: `postgresql://app_user:app_password@localhost:5433/rentkeeper` |
| `REDIS_HOST` | — | Yes | Redis hostname. |
| `REDIS_PORT` | `6379` | No * | Redis port. |
| `REDIS_PASSWORD` | — | No | Redis password. Leave empty for development (no-auth Redis). |
| `KEYCLOAK_BASE_URL` | — | Yes | Base URL of the Keycloak server. Example: `http://localhost:8080` |
| `KEYCLOAK_ISSUER_URL` | — | Yes | Full issuer URL for the realm. Used for JWKS discovery and JWT issuer validation. Example: `http://localhost:8080/realms/rentkeeper` |
| `KEYCLOAK_REALM` | — | Yes | Keycloak realm name. Must be `rentkeeper` for the bundled realm import. |
| `KEYCLOAK_AUTH_CLIENT_ID` | — | Yes | Client ID for the Direct Access Grants client. Default realm value: `rentkeeper-backend-auth` |
| `KEYCLOAK_AUTH_CLIENT_SECRET` | — | Yes | Client secret for `KEYCLOAK_AUTH_CLIENT_ID`. **Rotate in production.** Dev value `dev-only-backend-auth-secret` is committed in the realm file for local bootstrap only. |
| `KEYCLOAK_ADMIN_CLIENT_ID` | — | Yes | Client ID for the service-account admin client. Default realm value: `rentkeeper-admin` |
| `KEYCLOAK_ADMIN_CLIENT_SECRET` | — | Yes | Client secret for `KEYCLOAK_ADMIN_CLIENT_ID`. **Rotate in production.** Dev value `dev-only-admin-secret` is committed in the realm file for local bootstrap only. |
| `KEYCLOAK_HEALTH_URL` | — | Yes | URL polled by the readiness probe to check Keycloak. Example: `http://localhost:9000/health/ready` (Keycloak management port) |
| `JWT_AUDIENCE` | — | Yes | Expected `aud` claim in incoming JWTs. Must match the audience mapper configured on `rentkeeper-backend-auth`. Value: `rentkeeper-api` |
| `AUTH_ACCESS_TOKEN_DENYLIST_ENABLED` | `true` | No * | When `true`, logout stores the access token's `jti` in Redis so it is rejected before expiry. Set to `false` to skip denylist checks; logout then only revokes the refresh token and access tokens remain valid until they expire. |
| `AUTH_USER_CONTEXT_CACHE_TTL_SECONDS` | `60` | No * | TTL for the per-user context cache (role, status). Blocking a user may take up to this many seconds to take effect on active requests. Set to `0` to disable caching. |
| `AUTH_ALLOW_ADMIN_PUBLIC_SIGNUP` | `false` | No * | When `true`, the public sign-up endpoint can create `ADMIN` role users. Keep `false` in production. |
| `AUTH_SIGN_IN_MAX_FAILURES` | `5` | No * | Maximum failed sign-in attempts per email before the account is locked out. |
| `AUTH_SIGN_IN_FAILURE_WINDOW_SECONDS` | `600` | No * | Rolling window (in seconds) in which `AUTH_SIGN_IN_MAX_FAILURES` are counted. |
| `AUTH_LOCKOUT_SECONDS` | `600` | No * | Duration (in seconds) of an email or IP lockout after the failure threshold is reached. |
| `AUTH_SIGN_IN_MAX_PER_IP_PER_MINUTE` | `10` | No * | Maximum sign-in requests from a single IP per minute. Exceeding this triggers a lockout for `AUTH_LOCKOUT_SECONDS`. |
| `AUTH_SIGN_UP_MAX_PER_IP_PER_MINUTE` | `3` | No * | Maximum sign-up requests from a single IP per minute. |
| `AUTH_SIGN_UP_MAX_PER_IP_PER_HOUR` | `10` | No * | Maximum sign-up requests from a single IP per hour. |
| `ALLOWED_ORIGINS` | _(empty)_ | No | Comma-separated list of browser origins permitted by CORS. Empty (the default) means CORS is fully disabled — no `Access-Control-Allow-Origin` header is sent, which is intentional for a mobile-native API. Revisit when web client support is added. |

---

## Keycloak Setup Notes

The `rentkeeper` realm is auto-imported at Keycloak startup from `docker/keycloak/rentkeeper-realm.json`. No manual realm configuration is needed in development.

Key realm details:

- **Realm:** `rentkeeper`
- **Keycloak version:** 26 (image `quay.io/keycloak/keycloak:26.3`)
- **`rentkeeper-backend-auth`:** confidential client, Direct Access Grants only, audience mapper adds `rentkeeper-api` to the `aud` claim of issued tokens.
- **`rentkeeper-admin`:** service account with `manage-users` and `view-realm` realm roles; used by `KeycloakAdminService` for user provisioning.
- **Declarative user profile:** the realm embeds a declarative-user-profile component that makes `firstName` and `lastName` optional. Without this, Keycloak 26 rejects ROPC token requests for users without those fields with `Account is not fully set up`, which would break sign-in for users who did not supply a name.
- **Brute-force protection:** enabled with `failureFactor: 5`.
- **Health endpoint:** `http://localhost:9000/health/ready` (Keycloak management port 9000, controlled by `KC_HEALTH_ENABLED=true`).

---

## Production Notes

Before deploying to any non-development environment:

1. **Rotate both Keycloak client secrets.** The realm import file (`docker/keycloak/rentkeeper-realm.json`) contains the dev-only values `dev-only-backend-auth-secret` and `dev-only-admin-secret` for local bootstrap convenience. Override them via `KEYCLOAK_AUTH_CLIENT_SECRET` and `KEYCLOAK_ADMIN_CLIENT_SECRET` environment variables and rotate the corresponding secrets inside Keycloak.

2. **Run Keycloak with `start` (not `start-dev`)** behind a TLS terminator. Keep `KC_HEALTH_ENABLED=true` so the readiness probe works.

3. **Set `NODE_ENV=production`.** The application validates all required environment variables at startup and will refuse to boot if any are missing.

4. **Migrations run automatically at boot** (`migrationsRun: true` in `DatabaseModule`). There is no separate migration step required in a container deployment, but ensure the database is reachable before the app container starts (use a health-check `depends_on` condition as shown in `docker-compose.yml`).

5. **CORS stays closed by default.** Only set `ALLOWED_ORIGINS` if you are adding a web client. Mobile clients do not use CORS.

6. **Keep `AUTH_ACCESS_TOKEN_DENYLIST_ENABLED=true`** (the default) unless you have a specific reason to trade security for Redis independence at logout.

7. **`TRUST_PROXY` is `false` by default.** Set it to `true` only when the application runs behind a trusted reverse proxy or load balancer that sets `X-Forwarded-For`. Leaving it `true` when the application is directly Internet-exposed lets clients spoof arbitrary source IPs and bypass IP-based rate limits.

8. **Require Redis AUTH and TLS in production.** Set `REDIS_PASSWORD` to a strong secret. Redis holds the admin token cache and the access-token denylist — unauthenticated access lets an attacker inspect or clear either.
