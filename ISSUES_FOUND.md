# Critical Code Review — Issues Found

Repository: `des-mahmoud-said/Get-Mumm`
Reviewed by: Cline (AI Code Reviewer)
Date: 2026-12-02
Branch: `critical-review-fixes`

> **Note:** GitHub Issues are disabled for this repository, so issues are documented here and addressed in the accompanying PR.

## Summary

| Severity | Count | Areas |
|----------|-------|-------|
| Critical | 2 | Security (seed.mjs command injection), Reliability (db module throws at import) |
| High     | 5 | Data integrity (non-idempotent seed), Reliability (no error middleware, no tests), Type safety (lenient tsconfig) |
| Medium   | 8 | API consistency, Build config, Dead code, Unused frontend, CORS, Hardcoded stats |

---

## Critical Issues

### [SEC-01] Command Injection in `scripts/seed.mjs` — CRITICAL

**File:** `scripts/seed.mjs` (lines 11-12)

```js
function sql(query) {
  execSync(`psql "${db}" -c ${JSON.stringify(query)}`, { stdio: "inherit" });
}
```

**Problem:** `DATABASE_URL` (`db`) is interpolated into a shell command string in double quotes with **no shell escaping**. `JSON.stringify` is only applied to `query`, not `db`. Characters like `"`, `` ` ``, `$`, `;` in `DATABASE_URL` allow arbitrary shell command injection.

**Fix:** Escape `DATABASE_URL` for shell interpolation, or pass the connection string via `pg`/`libpq` options instead of a shell string. (CWE-78)

---

### [SEC-02] `lib/db` module throws at import time when `DATABASE_URL` is missing — CRITICAL

**Files:** `lib/db/src/index.ts` (lines 7-11), `lib/db/drizzle.config.ts` (lines 4-6)

**Problem:** Both files throw synchronously at module load if `DATABASE_URL` is unset:

```ts
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set...");
}
```

**Importing `@workspace/db` crashes in tests, typechecking, CI, or local dev without a DB.** `drizzle-kit` cannot run even for dry-run/schema inspection. The module cannot be lazily initialized or mocked.

**Fix:** Lazy-initialize the `Pool` and `db` behind a getter function; defer the env check until first use. In `drizzle.config.ts`, validate only when the config function is invoked.

---

## High Issues

### [DATA-01] Seed script is not idempotent — duplicates data on every run — HIGH

**File:** `scripts/seed.mjs`

**Problem:** Several `INSERT ... ON CONFLICT DO NOTHING` statements lack a proper conflict target or target tables with no unique constraint besides the auto-incrementing `id` primary key:

| Table | Conflict clause | Result |
|-------|----------------|--------|
| `categories` | `ON CONFLICT (slug) DO NOTHING` | Safe (slug is unique) |
| `chefs` | `ON CONFLICT DO NOTHING` | Always inserts (no unique non-id constraint) |
| `menu_items` | None | Always inserts |
| `testimonials` | `ON CONFLICT DO NOTHING` | Always inserts (no unique constraint) |
| `subscription_plans` | `ON CONFLICT DO NOTHING` | Always inserts (no unique constraint on `name`) |
| `blog_posts` | `ON CONFLICT (slug) DO NOTHING` | Safe (slug is unique) |

**Impact:** Running `seed.mjs` more than once duplicates chefs, menu items, testimonials, and subscription plans, corrupting data and inflating counts used by `/stats/summary`.

**Fix:** Add proper `ON CONFLICT` conflict targets (e.g. `name` for chefs/subscription_plans) or use `DELETE` + `INSERT` for full re-seeding. Wrap in a transaction.

---

### [REL-01] No tests anywhere in the repository — HIGH

**Finding:** Zero `*.test.*`, `*.spec.*`, `vitest.config.*`, or `jest.config.*` files exist.

**Impact:** No automated verification of API routes, DB queries, Zod validation, or frontend components. Regressions can ship undetected.

**Fix:** Add unit/integration tests for API routes (contact form validation, DB seed idempotency, Zod schema parsing).

---

### [REL-02] API server has no central error-handling middleware — HIGH

**File:** `artifacts/api-server/src/app.ts`

**Problem:** Express route handlers perform async DB operations without try/catch. If any handler throws (DB connection loss, query error), Express has no error middleware to catch it, resulting in unhandled rejections, hanging requests, or process crashes.

**Fix:** Add a centralized error-handling middleware after routes that logs the error and returns JSON 500. Forward errors via `next(err)`.

---

### [TS-01] Lenient TypeScript config weakens type safety — HIGH

**File:** `tsconfig.base.json`

**Problem:** `"strictFunctionTypes": false`, `"noImplicitOverride": false`, and `"noUnusedLocals": false` weaken type checking and permit dead code.

**Fix:** Enable all three to `true` and fix resulting type errors across packages.

---

## Medium Issues

### [API-01] `publishedAt` column is `text` but stores timestamps — MEDIUM

**File:** `lib/db/src/schema/blog_posts.ts` (line 16)

```ts
publishedAt: text("published_at").notNull(),
```

**Problem:** The column is typed as `text`, but the seed inserts `NOW() - INTERVAL '7 days'` (a `timestamp`). A publication timestamp should be a `timestamp` column. The API type (`zod.string()`) also mismatches a real timestamp value.

**Fix:** Change to `timestamp("published_at", { withTimezone: true }).notNull().defaultNow()`.

---

### [BUILD-01] pnpm workspace filter pattern likely broken — MEDIUM

**File:** `package.json` (root, line 9)

```json
"typecheck": "pnpm run typecheck:libs && pnpm -r --filter \"./artifacts/**\" --filter \"./scripts\" --if-present run typecheck"
```

**Problem:** pnpm `--filter` accepts package name patterns (e.g. `@workspace/*`), not file glob paths like `./artifacts/**`. The filter may skip frontend packages.

**Fix:** Use `--filter @workspace/get-mumm --filter @workspace/api-server --filter @workspace/mockup-sandbox --filter @workspace/scripts`.

---

### [SEC-03] Overly permissive CORS, no rate limiting — MEDIUM

**File:** `artifacts/api-server/src/app.ts` (line 28)

**Problem:** `app.use(cors())` allows all origins. Contact and office-inquiry POST endpoints have no rate limiting, vulnerable to spam/abuse.

**Fix:** Restrict CORS to known origins. Add rate limiting (e.g. `express-rate-limit`) on POST endpoints.

---

### [FRONT-01] `mockup-sandbox` is non-functional — MEDIUM

**Files:** `artifacts/mockup-sandbox/src/App.tsx`, `src/.generated/mockup-components.ts`, `src/components.json`

**Problem:** `mockup-components.ts` exports an empty `modules` map. `src/components.json` does not exist. `App.tsx` loads from `./components/mockups/${componentPath}.tsx` which does not exist.

**Impact:** The preview server can never render a component.

**Fix:** Populate mockup components or remove the package if unused.

---

### [DATA-02] Hardcoded stats values in `/stats/summary` — MEDIUM

**File:** `artifacts/api-server/src/routes/stats.ts` (lines 13-18)

**Problem:** Most values (`mealsDelivered`, `happyCustomers`, `deliveryAreas`, `avgRating`, `yearsOfService`) are hardcoded literals instead of DB queries.

**Fix:** Compute stats from actual table counts or mark as placeholders.

---

### [CODE-01] Fragile query building in blog route — MEDIUM

**File:** `artifacts/api-server/src/routes/blog.ts` (lines 26-29)

**Problem:** Only `conditions[0]` is used. If more conditions are added, only the first is applied; the rest are silently ignored. `menu.ts` correctly uses `and(...conditions)`.

**Fix:** Use `and(...conditions)` for consistency.

---

### [DEP-01] Zod v4 (beta) used in DB schema — MEDIUM

**File:** `lib/db/src/schema/*.ts` (line 3: `import { z } from "zod/v4"`)

**Problem:** `zod/v4` is the beta/next channel, subject to breaking changes.

**Fix:** Pin to stable `zod` or explicitly lock the v4 beta version.

---

### [DEP-02] `minimumReleaseAge: 1440` may block urgent security patches — MEDIUM

**File:** `pnpm-workspace.yaml` (line 28)

**Problem:** A 1-day minimum release age can delay critical security updates for uncatalogued packages.

**Fix:** Reduce to a smaller value or expand exclusions for security-critical packages.

---

## Recommended Fixes (in PR)

1. `scripts/seed.mjs` — Fix command injection; make seed idempotent; wrap in transaction.
2. `lib/db/src/index.ts` — Lazy DB initialization.
3. `lib/db/drizzle.config.ts` — Defer DATABASE_URL validation.
4. `artifacts/api-server/src/app.ts` — Add error-handling middleware; restrict CORS.
5. `artifacts/api-server/src/routes/blog.ts` — Use `and(...conditions)`.
6. `artifacts/api-server/src/routes/stats.ts` — Replace hardcoded values with DB queries.
7. `lib/db/src/schema/blog_posts.ts` — Change `publishedAt` to `timestamp`.
8. `tsconfig.base.json` — Enable `strictFunctionTypes`, `noImplicitOverride`, `noUnusedLocals`.
9. `.github/workflows/ci.yml` — Add CI pipeline (typecheck + build).
10. `artifacts/mockup-sandbox` — Fix or remove broken preview app.
11. `package.json` (root) — Fix pnpm filter pattern.
12. `pnpm-workspace.yaml` — Reduce `minimumReleaseAge`.