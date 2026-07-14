# RentKeeper API — AI Rules

RentKeeper API is a NestJS backend for a **mobile-only** React Native Expo app. It implements native email/password authentication mediated through Keycloak 26 via Direct Access Grants. PostgreSQL (app DB) is the source of truth for users, roles, and preferences. Redis handles rate-limit counters, lockouts, access-token denylist, admin-token cache, and user-context cache.

## Commands

```bash
docker compose up -d        # spin up postgres-app (:5433), redis, keycloak (:8080)
pnpm install
cp .env.example .env
pnpm migration:run          # run pending TypeORM migrations
pnpm start:dev              # watch mode (NODE_ENV=development)
pnpm test                   # unit tests (no infra required)
pnpm test:e2e               # REQUIRES compose infra running
pnpm lint                   # eslint --fix
pnpm build                  # nest build
```

> **Node >= 22.12 required** (`nvm use` — `.nvmrc` pins 24.16.0).
> `jwks-rsa` pulls in `jose@6` (ESM-only); Node 20 crashes with `ERR_REQUIRE_ESM`.

## AI Rule Files

@docs/rules/architecture.md
@docs/rules/conventions.md
@docs/rules/authentication.md
@docs/rules/project-context.md

## Non-Negotiables

- **Error class:** `AppException(code, message, HttpStatus.X)` only. ESLint bans NestJS built-in `*Exception` constructors in `src/**/*.ts` (specs exempt). Use `HttpStatus` enum, never raw numbers.
- **Error envelope:** `{ statusCode, code, message, requestId }` (+ optional `validationMessages`). Never leak Keycloak/pg internals into client messages.
- **Private members:** `_` prefix enforced by ESLint `@typescript-eslint/naming-convention` on all `memberLike` + `private` selectors.
- **Global prefix:** `/api` — never `/api/v1` or any version segment.
- **Keycloak HTTP:** all calls via `HttpService` wrappers in `@auth/services/*`. Never raw `fetch`, `axios`, or `HttpService` calls outside those wrappers.
- **Path aliases:** `@auth/`, `@common/`, `@core/`, `@modules/` — never deep relative imports across top-level folders.
- **Logging:** method/url/status/code/requestId only — never bodies, tokens, passwords, SQL, or pg `detail` values.
- **Architecture boundaries:** Zone imports are eslint-enforced (`boundaries/dependencies`). Feature modules are independent — never import one `modules/<feature>` from another. `auth` may only import `modules/users`; all other modules are off-limits to `auth`. Violations are lint errors.
