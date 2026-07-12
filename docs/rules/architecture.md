# Architecture

## Folder Map

```
src/
  app.module.ts           — root module; wires filters, guards, middleware
  main.ts                 — bootstrap only; raw ConfigService ok here
  common/                 — generic, dependency-free reusable code
  core/                   — reusable infrastructure modules (wired once in AppModule)
  auth/                   — authentication domain
  modules/                — product feature modules
```

## WHERE-DOES-CODE-GO

| Layer | Path | Rule |
|-------|------|------|
| Generic utils, typings, constants, errors, filters, middleware | `src/common/` | Nothing domain-specific; never imports from `@auth/`, `@core/`, `@modules/` |
| Infrastructure modules (config, database, redis, health) | `src/core/` | Wired once in AppModule; exported for consumption across all domains |
| Product features (properties, payments, tenants...) | `src/modules/<feature>/` | Follow `users/` layout — see checklist below |
| Authentication domain | `src/auth/` | controllers / guards / decorators / mappers / providers / services/<name> / utils / typings / interfaces |

### `src/common/`

- `constants/` — `regex.const.ts` (PASSWORD_RULE, CURRENCY_RULE, REQUEST_ID_RULE)
- `errors/` — `AppException` + `ErrorCodes` const (the only error taxonomy)
- `filters/` — `AppExceptionFilter` (catch-all `@Catch()`) + `TypeOrmExceptionFilter`
- `middleware/` — `RequestIdMiddleware`

### `src/core/`

- `config/` — `AppConfigModule`; `env.validation.ts` validates all env at boot; `configs/` holds `registerAs` namespaces: `auth.config`, `database.config`, `keycloak.config`, `redis.config`
- `database/` — `DatabaseModule`, `DataSource` for CLI (`data-source.ts`), `migrations/`, `run-migrations.ts` (TypeORM CLI bypassed — ESM-broken in v1)
- `health/` — terminus health controller + service
- `redis/` — global `RedisModule` exporting `RedisService`

### Adding a new feature module

1. Create `src/modules/<feature>/` with sub-folders: `controllers/`, `services/`, `dto/`, `entities/`, `enums/`, `<feature>.module.ts`
2. Register in `AppModule` imports
3. Add `TypeOrmModule.forFeature([<Entity>])` in the feature module
4. Create a migration in `src/core/database/migrations/` — filename format: `<timestamp>-<description>.ts` (use current Unix ms as prefix, e.g. `1783641600000-init-users-table.ts`)
5. Colocate specs: `<file>.spec.ts` next to the source file
6. Protect routes: `@UseGuards(AuthGuard)` + `@UseGuards(RolesGuard)` + `@Roles(UserRole.X)`

## Path Aliases

| Alias | Resolves to |
|-------|-------------|
| `@auth/*` | `src/auth/*` |
| `@common/*` | `src/common/*` |
| `@core/*` | `src/core/*` |
| `@modules/*` | `src/modules/*` |

**When adding an alias:** update `tsconfig.json` paths AND `jest.moduleNameMapper` in `package.json` AND `moduleNameMapper` in `test/jest-e2e.json` — all three must stay in sync.

## Config Pattern

New env vars require both:
1. An entry in `src/core/config/env.validation.ts` (`EnvironmentVariables` class) — validated, typed, defaulted via `class-validator` + `@Transform`
2. Exposure through a `registerAs` namespace in `src/core/config/configs/`

Consume via `@Inject(xConfig.KEY) cfg: ConfigType<typeof xConfig>` — never `ConfigService.get()` in domain code. `main.ts` bootstrap (port, trust-proxy) is the only valid exception.

## Import Boundaries (eslint-enforced)

Violations are lint errors (`boundaries/dependencies` rule with `default: 'disallow'`). The boundary matrix:

| From zone | May import from |
|-----------|----------------|
| `common` | `common` only |
| `core` | `core` only |
| `auth` | `auth`, `common`, `core`, `modules/users` (no other module) |
| `modules/<feature>` | `auth`, `common`, `core`, same `modules/<feature>` only |

**Composition-root exemption:** `src/main.ts` and `src/app.module.ts` are exempt — they wire everything together.

**Spec files** follow the same rules as their zone (they live beside source files).

**Enforcement covers both alias imports** (`@auth/`, `@common/`, `@core/`, `@modules/`) **and relative cross-zone imports**.

> **Adding a new feature module:** It may import from `auth`, `common`, and `core`. It may NOT import from another `modules/<feature>`. `auth` may NOT import from the new module (only `modules/users` is carved out). If `auth` needs something from another module, promote it to `common` or `core`.
