# Auth Server

A NestJS authentication server backed by Keycloak. Built primarily for mobile clients using the PKCE authorization code flow, with web app support planned.

## What it does

- **Register / sign-in** — creates users in Keycloak and mirrors a profile in PostgreSQL
- **Mobile PKCE exchange** — validates and exchanges an authorization code + PKCE verifier for tokens, without embedding a client secret in the app
- **Token refresh** — exchanges a refresh token for a new access token
- **Logout** — revokes the refresh token in Keycloak and blocklists the access token in Redis so it cannot be reused before it expires
- **Profile** — returns the authenticated user's profile from PostgreSQL
- **Web flow (scaffolded)** — browser redirect to Keycloak and callback handler; intended for future web client support

Swagger UI is available at `/docs` when the server is running.

## Tech stack

| Layer | Technology |
|---|---|
| Framework | NestJS 11 |
| Identity provider | Keycloak 26 |
| Database | PostgreSQL 16 + TypeORM |
| Cache / token store | Redis 7 |
| Auth strategy | passport-jwt (RS256, JWKS) |

## Prerequisites

- Node.js `24.16.0` (use `nvm use` to switch automatically)
- [pnpm](https://pnpm.io)
- Docker + Docker Compose

## Getting started

### 1. Start infrastructure

```bash
docker compose up -d
```

This starts PostgreSQL on `5433`, Redis on `6379`, and Keycloak on `8080`. Keycloak imports the realm from `docker/keycloak/realm.json` on first boot.

### 2. Install dependencies

```bash
pnpm install
```

### 3. Configure environment

Create `.env.development` in the project root:

```env
# Server
PORT=3000
API_URL=http://localhost:3000
ALLOWED_ORIGINS=http://localhost:3000

# Keycloak
KEYCLOAK_BASE_URL=http://localhost:8080
KEYCLOAK_REALM=your-realm
KEYCLOAK_CLIENT_ID=your-client-id
KEYCLOAK_CLIENT_SECRET=your-client-secret

# Database
DB_HOST=localhost
DB_PORT=5433
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_NAME=auth_demo

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379
```

`KEYCLOAK_REALM`, `KEYCLOAK_CLIENT_ID`, and `KEYCLOAK_CLIENT_SECRET` are required — the server will refuse to start without them. The rest have sensible defaults that match the Docker Compose setup above.

### 4. Run the server

```bash
# development (watch mode)
pnpm start:dev

# development (single run)
pnpm start

# production
pnpm build && pnpm start:prod
```

The server listens on `http://localhost:3000` by default. Swagger UI is at `http://localhost:3000/docs`.

## API endpoints

| Method | Path | Description |
|---|---|---|
| `POST` | `/auth/register` | Create a new account |
| `POST` | `/auth/sign-in` | Sign in with email + password |
| `POST` | `/auth/mobile/exchange` | Exchange PKCE code for tokens (mobile flow) |
| `POST` | `/auth/refresh` | Refresh an access token |
| `POST` | `/auth/logout` | Revoke tokens |
| `GET` | `/auth/me` | Get current user profile (requires Bearer token) |
| `GET` | `/auth/login` | Redirect to Keycloak login (web flow) |
| `GET` | `/auth/callback` | Keycloak redirect callback (web flow) |
| `GET` | `/health` | Health check |

## Mobile authentication flow

Mobile clients use PKCE so no client secret needs to be embedded in the app binary:

1. App generates a random `code_verifier` and computes `code_challenge = SHA256(code_verifier)`
2. App opens a browser pointed at Keycloak with `code_challenge` in the query string
3. Keycloak redirects back to the app via deep link with an authorization `code`
4. App calls `POST /auth/mobile/exchange` with `{ code, code_verifier, redirect_uri }`
5. Server exchanges the code with Keycloak and returns `access_token` + `refresh_token`

## Running tests

```bash
# unit tests
pnpm test

# unit tests in watch mode
pnpm test:watch

# e2e tests
pnpm test:e2e

# coverage
pnpm test:cov
```
