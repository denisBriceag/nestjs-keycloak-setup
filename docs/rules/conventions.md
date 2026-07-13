# Conventions

## Error Handling

- **Only throw `AppException(code, message, HttpStatus.X)`** — ESLint `no-restricted-syntax` bans `new BadRequestException`, `new UnauthorizedException`, etc. in `src/**/*.ts` (specs are exempt). Import `HttpStatus` enum from `@nestjs/common`, never raw numbers.
- **`ErrorCodes`** (`src/common/errors/error-codes.ts`) is the single taxonomy. Add new codes there before using them.
- **Response envelope** (all error responses, always): `{ statusCode, code, message, requestId }` + optional `validationMessages` on constraint errors.
- **Filter registration order matters:** `AppExceptionFilter` is registered first (`APP_FILTER`), `TypeOrmExceptionFilter` second. NestJS reverses filter order at call time — the last-registered filter runs first. `TypeOrmExceptionFilter` must be last so it wins for TypeORM errors before the catch-all takes over. See the comment in `src/app.module.ts`.
- **Never leak internals:** Keycloak error bodies, pg `detail`/`constraint` fields, SQL, and stack traces must never appear in client-facing messages. Map to fixed strings (see `auth-error.mapper.ts`).
- **Logging pattern:** `${method} ${url} -> ${statusCode} ${code} requestId=${id}` — nothing else. No request bodies, headers, tokens, passwords, SQL, or pg detail values. 5xx logs include `exception.stack`; 4xx logs at warn level.

## Naming

- **Private members:** `_camelCase` prefix — enforced by `@typescript-eslint/naming-convention` (`leadingUnderscore: 'require'` on `memberLike` + `private`).
- **Files:** kebab-case with role suffix: `.service.ts`, `.controller.ts`, `.guard.ts`, `.dto.ts`, `.entity.ts`, `.module.ts`, `.spec.ts`, `.decorator.ts`, `.mapper.ts`, `.middleware.ts`, `.filter.ts`, `.enum.ts`, `.interface.ts`, `.type.ts`, `.const.ts`, `.util.ts`
- **Dirs under `src/auth/services/`:** one sub-folder per service (`auth/`, `keycloak-admin/`, `keycloak-token/`, `keycloak-user/`, `login-attempt/`, `token-denylist/`)

## Validation

- DTOs use `class-validator` decorators.
- `ValidationPipe` is configured globally in `main.ts` with `{ whitelist: true, forbidNonWhitelisted: true, transform: true }`.
- E2E test specs that bootstrap the full app must mirror this exact `ValidationPipe` config — keep them in sync.

## Testing

- **TDD expected.** Spec files colocated next to source files (`<file>.spec.ts`).
- **Unit tests:** mock at constructor boundaries — plain object mocks, `as never` casts. No external process required (`pnpm test`).
- **E2E tests:** require live Docker Compose infra + Node 24 (`pnpm test:e2e`).
- **CI** (`.github/workflows/ci.yml`): runs `pnpm lint:ci` (no `--fix` — CI must fail on findings, never auto-mutate), `build`, `test`, then compose-based e2e. Triggers: PRs to `main` (any branch) and pushes to `main`/`feat/**`. Keep the workflow's scripts/service names in sync with `package.json` and `docker-compose.yml`.
- **ESM/jose:** `transformIgnorePatterns` in both `package.json` (unit: `node_modules/(?!(jose)/)`) and `test/jest-e2e.json` (e2e: `node_modules/(?!.*jose.*|.*jwks-rsa.*)`) allow ts-jest to transform these ESM modules. `jwks-rsa` pulls in `jose@6` as a dependency.
- **`jwks-rsa` mock:** file-scope mocked in `src/auth/guards/auth.guard.spec.ts` only — never in `jest.setup.ts` or globally.

## Request Tracing

- `RequestIdMiddleware` is applied to all routes (`'{*path}'` in AppModule).
- Honors an incoming `x-request-id` header if it matches `REQUEST_ID_RULE` (`/^[\w-]{8,64}$/`); generates a `randomUUID()` otherwise.
- The `x-request-id` is echoed back in the response header and included in every log line and error envelope.
