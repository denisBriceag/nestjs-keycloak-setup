# Authentication

## Architecture

Mobile app talks only to NestJS. NestJS handles all Keycloak operations server-side. **The mobile app never sees Keycloak URLs, client secrets, or tokens issued by client-side flows.**

Two Keycloak clients:
- `rentkeeper-backend-auth` — confidential, Direct Access Grants (ROPC). Exchanges email/password for KC tokens on behalf of the app.
- `rentkeeper-admin` — service account with `manage-users` + `view-realm`. Used for user provisioning/deprovisioning.

ROPC is adopted deliberately (trusted first-party mobile, native forms). OAuth 2.1 deprecation acknowledged; mitigations: TLS-only, brute-force protection at both app and KC layers, no secret in the mobile binary, denylist on logout.

## Endpoints

| Method | Path | Guard | Description |
|--------|------|-------|-------------|
| POST | `/api/auth/sign-up` | none | Provision KC identity + create local user; no auto sign-in |
| POST | `/api/auth/sign-in` | none | Lockout checks → KC password grant → resolve local user → return tokens |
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

## Extension Points

- `NativeAuthProvider` interface (`src/auth/interfaces/native-auth-provider.interface.ts`) + `NormalizedIdentity` (`normalized-identity.interface.ts`) define the contract for future social providers (Apple, Google, Facebook)
- Placeholder stubs exist in `src/auth/providers/` — they are not yet wired to any endpoint
- **Never fabricate KC tokens** — any future provider must establish a real KC session via the KC API
- Refresh-token endpoint is intentionally not implemented yet
