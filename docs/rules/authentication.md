# Authentication

## Architecture

Mobile app talks only to NestJS. NestJS handles all Keycloak operations server-side. **The mobile app never sees Keycloak URLs, client secrets, or tokens issued by client-side flows.**

Two Keycloak clients:
- `rentkeeper-backend-auth` — confidential, Direct Access Grants (ROPC). Exchanges email/password for KC tokens on behalf of the app.
- `rentkeeper-admin` — service account with `manage-users` + `view-realm`. Used for user provisioning/deprovisioning.

**Two sources of truth, both required:** Keycloak (backed by its own PostgreSQL instance) stores identities and credentials. The application PostgreSQL stores product users, their roles, and preferences. A Keycloak identity without a matching ACTIVE record in the application database cannot sign in or call any protected endpoint.

**Roles:** `ADMIN`, `LANDLORD` (default for new sign-ups at MVP), `TENANT`. RBAC uses the application database role, not Keycloak roles.

**API style:** global `/api` prefix; no versioned path segment (`/api/v1` is intentionally absent).

**Redis is used for:** login attempt counters and email/IP lockouts, access-token denylist on logout, Keycloak admin-token cache, optional user-context cache, session metadata per device.

## Endpoints

| Method | Path | Guard | Description |
|--------|------|-------|-------------|
| POST | `/api/auth/sign-up` | none | Provision KC identity + create local user; no auto sign-in |
| POST | `/api/auth/sign-in` | none | Lockout checks → KC password grant → resolve local user → return tokens |
| POST | `/api/auth/refresh` | none | KC refresh grant → new token set; no lockout/lastLogin/session side effects; blocked/missing users revoked + 403; invalid token → 401 `UNAUTHORIZED` |
| POST | `/api/auth/logout` | `AuthGuard` | Denylist access token jti, revoke refresh token in KC, clear context + session cache |

## Sign-Up Flow

1. `LoginAttemptService.assertSignUpAllowed(ip)` — rate limits
2. Local duplicate-email check
3. `KeycloakUserService.provisionUser` → `createUser` (KC Admin API) + `assignRealmRole`
4. `UsersService.create` (local DB record)
5. On DB failure: compensating cleanup — `deprovisionUser(keycloakSub)`. If cleanup also fails, logs `RECONCILE:` for manual intervention.
6. Returns `{ user }` — no tokens. App must sign in separately.

## Sign-In Flow

1. `LoginAttemptService.assertSignInAllowed(email, ip, deviceId)` — lockout + rate limit checks
2. `KeycloakTokenService.passwordGrant(email, password)` — KC ROPC; on `INVALID_CREDENTIALS` records failed attempt
3. Decode access token, resolve local user via `keycloakSub`
4. Local user must exist (`APP_USER_NOT_FOUND` → 403) and be `ACTIVE` (`USER_BLOCKED` → 403); if not, revoke refresh token in KC immediately
5. `updateLastLogin`, `resetSignIn` counters
6. If `deviceId` provided: store session metadata at `auth:session:{userId}:{deviceId}` (TTL = refresh token expiry)
7. Returns `{ accessToken, refreshToken, expiresIn, refreshExpiresIn, tokenType, user }`

## Refresh Flow

1. `KeycloakTokenService.refreshGrant(refreshToken)` — KC token endpoint with `grant_type=refresh_token`; `invalid_grant` → 401 `UNAUTHORIZED` 'Invalid or expired refresh token.' (never `INVALID_CREDENTIALS` — a credentials message would mislead mobile retry logic); 503/config errors pass through unchanged
2. Decode new access token, resolve local user via `keycloakSub`
3. Local user must exist (`APP_USER_NOT_FOUND` → 403) and be `ACTIVE` (`USER_BLOCKED` → 403); if not, revoke the new refresh token in KC immediately (same pattern as sign-in)
4. Returns the same `SignInResponse` shape as sign-in: `{ accessToken, refreshToken, expiresIn, refreshExpiresIn, tokenType, user }`
5. **No side effects** — refresh is not a login: no `updateLastLogin`, no lockout counter resets, no session metadata writes

## Logout Flow

1. `TokenDenylistService.denylistAccessToken` — stores `auth:denylist:access:{jti}` in Redis (TTL = token remaining lifetime)
2. `KeycloakTokenService.logout(refreshToken)` — revokes in KC; never throws (idempotent)
3. Redis DEL: `auth:context:{keycloakSub}` + `auth:session:{userId}:{deviceId}` (if deviceId provided)

## AuthGuard Chain (order is load-bearing)

Source: `src/auth/guards/auth.guard.ts`

1. Extract `Bearer` token from `Authorization` header → missing = 401 `UNAUTHORIZED`
2. JWKS RS256 verify (issuer = `KEYCLOAK_ISSUER_URL`, audience = `JWT_AUDIENCE` = `rentkeeper-api`)
   - `jwt.JsonWebTokenError` (includes `TokenExpiredError`, `NotBeforeError`) → 401 `UNAUTHORIZED`
   - JWKS/network failure → 503 `AUTH_SERVICE_UNAVAILABLE`
3. Denylist check: `TokenDenylistService.isDenylisted(jti)` → 401 `TOKEN_REVOKED`
4. Resolve local user via `UsersService.findByKeycloakSub(sub)`:
   - Not found → 403 `APP_USER_NOT_FOUND`
   - Not `ACTIVE` → 403 `USER_BLOCKED`
5. Context cache: write to `auth:context:{sub}` with TTL `AUTH_USER_CONTEXT_CACHE_TTL_SECONDS` (default 60 s); blocked users are never cached

`RolesGuard` runs after `AuthGuard` and authorizes using the **local DB role** — not Keycloak realm roles.

## Redis Key Contract

| Key | Service | TTL | Purpose |
|-----|---------|-----|---------|
| `auth:sign-in:email:{email}` | LoginAttemptService | `AUTH_SIGN_IN_FAILURE_WINDOW_SECONDS` | Failed sign-in counter per email |
| `auth:sign-in:ip:{ip}` | LoginAttemptService | 60 s | Sign-in request counter per IP/minute |
| `auth:sign-in:device:{deviceId}` | LoginAttemptService | 600 s | Sign-in counter per device (10 min window) |
| `auth:sign-up:ip:{ip}:minute` | LoginAttemptService | 60 s | Sign-up counter per IP/minute |
| `auth:sign-up:ip:{ip}:hour` | LoginAttemptService | 3600 s | Sign-up counter per IP/hour |
| `auth:lockout:email:{email}` | LoginAttemptService | `AUTH_LOCKOUT_SECONDS` | Email lockout flag |
| `auth:lockout:ip:{ip}` | LoginAttemptService | `AUTH_LOCKOUT_SECONDS` | IP lockout flag |
| `auth:denylist:access:{jti}` | TokenDenylistService | Token remaining TTL | Revoked access token |
| `auth:kc:admin-token` | KeycloakAdminService | KC token TTL - 30 s | Cached admin service-account token |
| `auth:context:{keycloakSub}` | AuthGuard | `AUTH_USER_CONTEXT_CACHE_TTL_SECONDS` | User context cache |
| `auth:session:{userId}:{deviceId}` | AuthService | Refresh token expiry | Device session metadata |

## Rate Limits

| Layer | Scope | Limit | Window | Response |
|-------|-------|-------|--------|----------|
| Redis counter | Failed sign-ins per email | `AUTH_SIGN_IN_MAX_FAILURES` (default 5) | `AUTH_SIGN_IN_FAILURE_WINDOW_SECONDS` (default 600 s) | 423 `ACCOUNT_TEMPORARILY_LOCKED` |
| Redis counter | Sign-in requests per IP | `AUTH_SIGN_IN_MAX_PER_IP_PER_MINUTE` (default 10) | 60 s | 423 `ACCOUNT_TEMPORARILY_LOCKED` |
| Redis counter | Sign-in requests per device | 20 | 600 s | 429 `TOO_MANY_REQUESTS` |
| Redis counter | Sign-up per IP | `AUTH_SIGN_UP_MAX_PER_IP_PER_MINUTE` (default 3) | 60 s | 429 `TOO_MANY_REQUESTS` |
| Redis counter | Sign-up per IP | `AUTH_SIGN_UP_MAX_PER_IP_PER_HOUR` (default 10) | 3600 s | 429 `TOO_MANY_REQUESTS` |
| `@Throttle` | Sign-up | 10 req | 60 s per IP | 429 |
| `@Throttle` | Sign-in | 15 req | 60 s per IP | 429 |
| `@Throttle` | Refresh | 30 req | 60 s per IP | 429 |
| `@Throttle` | Logout | 30 req | 60 s per IP | 429 |
| Global ThrottlerGuard | All routes | 100 req | 60 s per IP | 429 |
| Keycloak brute-force | Per KC user | `failureFactor: 5` | KC-managed | 423 (mapped via `invalid_grant` + `locked`) |

## Keycloak Realm Facts

- Realm: `rentkeeper`; auto-imported from `docker/keycloak/rentkeeper-realm.json` at Keycloak startup (`--import-realm`)
- Keycloak version: 26 (image `quay.io/keycloak/keycloak:26.3`)
- `rentkeeper-backend-auth`: confidential, Direct Access Grants only; audience mapper adds `rentkeeper-api` to `aud` claim
- `rentkeeper-admin`: service account; `manage-users` + `view-realm` realm roles
- **Declarative user profile** component makes `firstName`/`lastName` optional — required because KC 26 default rejects ROPC requests for users lacking those fields with `Account is not fully set up`
- Dev client secrets (`dev-only-backend-auth-secret`, `dev-only-admin-secret`) are committed in the realm JSON for local bootstrap only — **rotate via env vars in production**
- Health endpoint: `http://localhost:9000/health/ready` (KC management port, `KC_HEALTH_ENABLED=true`)

## Security Tradeoffs

ROPC (Direct Access Grants) is deprecated in OAuth 2.1 because the application handles the user's raw credentials. Adopted deliberately as a **trusted first-party mobile architecture**: no browser redirect UX, no KC-hosted login pages, full native form control.

**Mitigations in place:**
- TLS-only in production — credentials never travel over plaintext
- Brute-force protection at both layers: Keycloak (failure factor 5) and Redis (configurable per-email failure windows and lockouts)
- Application-level per-IP and per-device rate limits
- No client secret embedded in the mobile app binary
- Access-token denylist on logout (`AUTH_ACCESS_TOKEN_DENYLIST_ENABLED`, default `true`)
- CORS fail-closed: `ALLOWED_ORIGINS` empty (the default) means no browser origin is permitted — deliberate for a mobile-native API

**Known costs:**
- No SSO or MFA through Keycloak login pages for this flow — password handling responsibility rests with this API
- `AUTH_ACCESS_TOKEN_DENYLIST_ENABLED=false`: logout then only revokes the refresh token; access tokens remain valid until their natural expiry (~5 minutes)
- `AUTH_USER_CONTEXT_CACHE_TTL_SECONDS` (default 60): blocking a user may take up to the TTL before it propagates to in-flight protected requests; set to `0` to make blocks immediate at the cost of a DB read on every request

## Extension Points

**Social providers (future):** `NativeAuthProvider` interface (`src/auth/interfaces/native-auth-provider.interface.ts`) + `NormalizedIdentity` (`normalized-identity.interface.ts`) define the contract. Placeholder stubs exist in `src/auth/providers/` (Apple, Google, Facebook) — not yet wired to any endpoint.

Intended future flow:
1. Mobile app obtains an Apple/Google/Facebook identity token natively.
2. Mobile app POSTs the token to this API.
3. The NestJS provider validates the token server-side and returns a `NormalizedIdentity`.
4. `AuthService` finds or creates the local app user, links or creates the Keycloak identity, and establishes a Keycloak-compatible session.

**Never fabricate KC tokens** — any future provider must establish a real KC session via the KC API, not by minting tokens manually.
