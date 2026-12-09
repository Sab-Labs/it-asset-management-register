# Arivar Coding Guidelines — v1.0 (applied to YSERP-DTM)

Organization-wide standard for secure, reviewable, AI-assisted delivery.
**Owner:** Chief Technology Officer · **Classification:** Internal · **Effective:** 17 August 2026

**Source of truth:** `Arivar coding guidelines - V1.0.pdf` (102 pp). This file is the
machine-readable projection of that document for the delivery agents, plus a
section recording where **this repository currently differs** from the standard.

> Objective: code that is **Consistent · Understandable · Secure · Human Verified**.

---

## 0. Repository reality vs the standard (READ FIRST)

The guidelines describe the Arivar target state. This repo is not fully there.
Agents must respect the **local** column for existing code and the **standard**
column for new code, and must never "fix" a delta as a drive-by change.

| Area | Standard (v1.0) | This repo today | Rule for new code |
|---|---|---|---|
| Node.js | 24 LTS | — | do not upgrade as part of a story |
| TypeScript | 6.x | 5.3.3 (api + web) | write 5.3-compatible TS |
| Next.js | 16.x LTS | **14.1** | App Router is already in use — keep it |
| NestJS | 11.x | 11.0 ✅ | — |
| Tailwind | 4.3.x | **3.4.1** | v3 syntax only; no v4-only features |
| PostgreSQL | 18.x | via Prisma | — |
| `strict` (web) | required | **`strict: true`** ✅ | keep it |
| `strict` (api) | required | **`strictNullChecks: false`, `noImplicitAny: false`** ⚠️ | new files must still be null-safe and fully typed — do **not** rely on the loose setting, and do **not** flip the flag globally |
| API layering | controller → use case → repository | mostly controller → service | follow the existing module's shape; do not introduce a competing pattern mid-story |

**Deltas are out of scope.** If a story cannot be delivered without changing one
of the above, stop and raise it at the gate. Do not bundle an upgrade with a feature.

---

## 1. Core principles

1. **Secure by default** — check the input, then the permission, then do the work.
   `schema.parse(body)` → `authorize(user, 'x.create')` → act.
2. **Server owns security** — hiding a button is not a permission check.
   `{isAdmin && <DeleteButton/>}` alone is a defect.
3. **Validate every trust boundary** — anything from outside is untrusted until checked.
4. **Keep code reviewable** — one outcome per PR.
5. **Automate repeatable rules** — if a machine can catch it, it should.
6. **Humans own AI code** — you are accountable for every line, whoever wrote it.

**Deny by default.** When access cannot be established confidently, refuse rather
than infer permission.

---

## 2. Development process

Eleven stages; these guidelines apply from **07 onward**.

Before code: `01 Requirement · 02 I/O · 03 Architecture · 04 Design · 05 User Stories · 06 Test Suite`
Build/verify/release: `07 Development · 08 Testing (Dev) · 09 UAT · 10 Testing (QA) · 11 Production`

**Stage 07/08 "done" means all six are true:**
story developed · code comments complete · lint and types clean ·
test coverage met · all tests green · build passes.

A change after QA sign-off is a **new build** and re-enters Verify from the start.

---

## 3. Secure coding baseline

### 3.1 Trust boundaries and input
- Validate **all** external input: bodies, params, headers, cookies, files, webhooks, queues, **and AI output** — type, format, length, range.
- Normalize before business logic (trim, case, Unicode) before comparing or storing.
- **Reject unexpected fields** — strict DTO/schema; never pass the body through.
- Validate **business** rules too, not just shape (e.g. cannot approve own request).

### 3.2 Output and injection
- Context-aware encoding — the right encoder for HTML, URL, CSV, headers, logs. Not one for all.
- **Parameterize** every interpreter input. Never concatenate into SQL, shell, templates.
- No dynamic execution — never `eval(input)` or untrusted module paths.
- Prevent log injection — structured logging, normalize untrusted text.

### 3.3 Authentication and authorization
- Authenticate **centrally** (middleware/guard), with rate limits and generic failure messages. No per-route auth logic.
- Secure + HttpOnly cookies. **Never a token in `localStorage`.** Never log a token.
- Authorize **the action and the object**: permission + tenant + ownership + resource state. A permission check alone is not enough.
- Deny by default — 403 on uncertain scope.
- Admin actions need explicit privilege (`admin.users.manage`), never a UI flag.

### 3.4 Secrets, files, outbound, failure
- Approved secret stores only. Never hard-code, commit, log or screenshot a secret.
- Minimize sensitive data — collect/display/log/cache/export/retain only what's needed; mask + retention rule.
- Files: allow-list format and size, validate content, isolate parsing, **rename on storage** (`uuid.pdf`, never the uploaded name).
- Outbound: allow-list destinations, validate redirects, block internal/metadata targets (SSRF), set timeouts.
- Fail securely: generic 500 + trace id. **Never a stack trace to the client.** Roll back partial state.

### 3.5 Multi-tenancy
Tenant isolation is a **system property**, not a query convention.
- Derive tenant context from **trusted authentication**, never from supplied input.
- Propagate across HTTP, queues, jobs, caches, search, files.
- Scope every object by tenant **and** resource. **A unique UUID is not a tenant check.**
- Cross-tenant access needs privilege, a reason and an audit event.
- Test: wrong tenant, missing context, forged input, cross-tenant cache.
- Row-level security is defence in depth, **not** authorization.

```ts
const tenantId = session.tenantId;               // trusted auth context
const order = await orderRepository.findOne({ tenantId, orderId: input.orderId });
if (!order) throw new NotFoundError('Order not found');  // not-found, not forbidden
```

### 3.6 Observability
Structured logs with timestamp, severity, service, environment, version, `traceId`.
Operation, outcome and error code on every event — never secrets.
Correlation context propagated across HTTP, queues, jobs, integrations.
Baseline metrics: max users, max concurrent, error rate, latency, saturation, queue lag, DB pool pressure.
Readiness/liveness checks that don't expose topology.

### 3.7 APIs, flags, dependencies
- Version public APIs explicitly; major version in the URI path. Breaking → new major.
- ≥ 90 days deprecation notice for external APIs.
- Stable machine-readable error codes + correlation id on every error response.
- Every feature flag has an owner, purpose, rollout plan, **expiry date**. Remove temporary flags within 30 days of full rollout.
- **Authorization must never depend on a client-controlled flag.**
- New dependencies need a license check, maintenance review, committed lockfile.

### 3.8 Testing and accessibility thresholds — the merge floor
- New/changed code: **≥ 80% line, ≥ 70% branch** coverage.
- Security-critical logic: **≥ 90% branch** + explicit negative tests.
- Coverage exclusions limited to generated code and visible in repo config.
- Coverage is a floor, not proof — meaningful assertions and failure paths still required.
- Web targets **WCAG 2.2 Level AA**; serious automated a11y violations block release.

---

## 4. AI-assisted coding

Treat AI output as **untrusted third-party code**.

- Approved tools only; minimize prompt context (one function or one error, not the repo).
- **Never send** secrets, production data, client material or credentials. Use synthetic/redacted values.
- Verify APIs, versions, dependencies, licences, types and error handling before trusting generated code.
- The author must be able to **explain the behaviour and the failure modes**.
- AI-written tests are not independent evidence — add negative and abuse cases (e.g. wrong role must fail).
- Declare material AI assistance in the PR: tool, scope, data supplied, human verification performed.
- In AI features: schema-validate structured output and tool arguments; use a tool allow-list. Never execute model text.

> **AI must never independently merge, deploy or delete.** A human approval gate
> stands in front of every irreversible action.

---

## 5. Naming

| Style | Used for | Example |
|---|---|---|
| `camelCase` | TS values, functions, methods, properties, hooks | `customerId`, `createOrder()`, `hasAccess` |
| `PascalCase` | TS types, classes, components; Dart types/widgets | `CustomerProfile`, `UserCard` |
| `kebab-case` | web source files, routes, repo names, branch descriptions | `user-card.tsx`, `order-history` |
| `snake_case` | PostgreSQL objects; Dart files/libraries | `order_items`, `created_at` |
| `UPPER_SNAKE_CASE` | env vars, secret names, cross-module constants | `DATABASE_URL`, `MAX_RETRY_COUNT` |
| Framework-defined | anything the framework looks up by name | `page.tsx`, `layout.tsx` |

**Universal rules**
- Descriptive names — `calculateInvoiceTotal()`, not `calcTot()`.
- Acronyms as words — `customerId`, `httpUrl`; not `customerID`.
- Booleans read as a question — `isActive`, `hasAccess`; not `activeFlag`.
- Functions start with a verb — `createOrder()`, not `orderData()`.
- **Do not encode types in names** — `customerName`, not `strCustomerName`, `arrUsers`, `IUser`.
- Avoid unclear abbreviations — `customerId`, not `cstmrId`.
- Singular = one entity, plural = a collection.

---

## 6. TypeScript

**Naming.** Types/classes PascalCase, never `I`-prefixed. Functions verb-first.
`UPPER_SNAKE_CASE` constants **only** when shared across modules — local stays camelCase.
Source files kebab-case naming their one responsibility (never `utils.ts`/`helpers.ts`).
Tests mirror the source name exactly (`order-calculator.spec.ts`).
Generics named after their role — `Cache<Key, Value>`, not `Cache<T, U>`.

**Type safety.**
- `"strict": true`. Never disable strict to make something compile.
- `const` by default; `let` only for intentional reassignment; **never `var`**.
- Avoid `any` — use a precise type, or `unknown` and narrow after runtime validation.
- Prefer `interface` for object contracts; `type` for unions/intersections/tuples.
- **Named exports** (no default export for utilities).
- `import type` for erased symbols — **but NestJS DTOs stay normal imports** (runtime metadata must not be erased).
- Strict equality `===` always.
- Avoid `as`, non-null `!`, `@ts-ignore` — they hide missing validation.
- Model absence explicitly: `User | undefined`.

**Type-safe boundary — unknown enters, a validated type leaves:**
```ts
function parseOrder(value: unknown): CreateOrderInput {
  const result = createOrderSchema.safeParse(value);
  if (!result.success) throw new ValidationError('Invalid order input');
  return result.data;
}
```

**Functions and modules.**
One responsibility per function. Explicit return types on exports.
Every promise awaited, returned, or discarded **with a written reason** — no floating promises.
Bound all external I/O with timeouts and controlled retries.
Throw `Error` objects (or typed domain errors), never strings.
ES modules only. Path aliases (`@/features/orders`) over deep relatives.
**Comment intent, not syntax** — `// retry safe: idempotent`, not `// increment the counter`.

---

## 7. Next.js (App Router)

| Construct | Rule | Example |
|---|---|---|
| Route folders | business kebab-case | `/order-history/` |
| Dynamic segments | meaningful camelCase in brackets | `[orderId]` |
| Route groups | short lowercase in parens | `(admin)` |
| Private folders | `_` prefix | `_components`, `_lib` |
| Reserved files | exact framework name/casing | `page.tsx`, `route.ts` |
| Components | PascalCase symbol, kebab-case file | `user-card.tsx` |
| Hooks | camelCase, start with `use` | `useOrderFilters()` |

- **Server Components stay the default.** No `use client` until interactivity requires it.
- Place `use client` at the **smallest** boundary — the filter component, not the whole page.
- Never import server secrets (DB clients, private SDKs, fs) into client code.
- Only browser-safe values get `NEXT_PUBLIC_`. Secrets never do.
- **Validate every mutation on the server:** authenticate → parse → authorize the specific resource → execute.
- Treat route/query params as untrusted — validate ids, sorts, filters, pagination.
- Make caching/freshness explicit (`revalidate`, `no-store`).
- URL state for shareable filters (`?status=open&page=2`).
- Provide route states: loading, empty, error, forbidden, not-found. Never a blank screen on failure.
- Render untrusted text **as text** — avoid `dangerouslySetInnerHTML`.
- Semantic accessible HTML: real `<button>`/`<label>`, heading order, keyboard access, visible focus. Never a clickable `<div>`.

```ts
export async function POST(request: Request) {
  const session = await requireSession();
  const input = createOrderSchema.parse(await request.json());
  await authorize(session, 'orders.create', input.customerId);
  const order = await orderService.create(input, session.userId);
  return Response.json(order, { status: 201 });
}
```

---

## 8. Tailwind CSS

> **Class names must be complete strings in the source.** Tailwind scans source
> text — a constructed class name may never be generated.

| Construct | Rule | Example |
|---|---|---|
| Framework utilities | exactly as defined | `px-4`, `md:grid-cols-2` |
| Custom semantic CSS | kebab-case, only when needed | `rich-text`, `app-shell` |
| CSS variables | kebab-case, grouped by domain | `--color-brand-primary` |
| Variant keys | camelCase mapped to full classes | `toneClasses.primary` |
| Components | PascalCase symbol, kebab-case file | `button.tsx` |

### 8.1 Local rule — Tailwind is confined to the design system

`apps/web/src/design-system` is the governed component library (36 components).
Its own `index.ts` sets four binding rules:

1. **Tailwind classes exist ONLY inside `design-system/`**
2. Modules import UI **ONLY** from `@/design-system`
3. No direct Flowbite imports outside `design-system`
4. No business logic in `design-system`

So in a page or feature file: no Tailwind utilities, no `flowbite-react` import,
no deep import into `adapters/next/*`. The app uses exactly two paths —
`@/design-system` and `@/design-system/cells`. Do not add a third.

A genuinely new shared component belongs **inside** `design-system/` with its
`.styles.ts` / `.types.ts` and a barrel export — never inlined in a page.

Legacy pages (`app/auth/*`, `audit-logs`, the report routes) still carry raw
Tailwind. That is legacy, not a licence, and not a drive-by refactor either.

See `DESIGN.md` for the component inventory and the prototype→component mapping.

### 8.2 General rules

- Colour, spacing, type, radii, shadow, motion come from **approved tokens**. Never invent a brand shade.
- `tone === "danger" ? "bg-red-700" : "bg-blue-700"` — **never** `bg-${tone}-700`.
- Map variants explicitly with a static map. **Never** let user/API values flow into `className`.
- Extract repeated utility sets with behaviour into a component.
- Arbitrary values sparingly, with a reason.
- Avoid large `@apply` abstractions — keep utilities visible.
- Use the approved class sorter (`prettier-plugin-tailwindcss`).

---

## 10. NestJS

| Construct | Rule | Example |
|---|---|---|
| Feature folder | plural noun, kebab-case | `orders/` |
| Module | Feature + Module | `orders.module.ts` |
| Controller | Feature + Controller | `orders.controller.ts` |
| Use case | role + use-case suffix | `create-order.use-case.ts` |
| DTO | action/entity + Dto | `create-order.dto.ts` |
| Guard | purpose + Guard | `permission.guard.ts` |
| Repository | domain + DI token | `ORDER_REPOSITORY` |

- Organize by **business feature** — a feature owns its controllers, providers, DTOs, policies, adapters.
- **Thin controllers**: validate and translate transport, then delegate.
- Constructor injection always. Never `new Repository()` inside.
- Keep business logic transport-independent — don't pass `Request` down.
- Avoid circular dependencies; extract a shared contract instead of routine `forwardRef`.
- Request scope only when justified — prefer singletons.

**Validation and authorization.**
- Concrete **DTO classes**, never an interface as a DTO (runtime metadata lives on classes).
- Global validation with `whitelist` + `forbidNonWhitelisted`.
- **A guard is not authorization on its own.** Guards handle coarse access; object and tenant ownership is enforced in the use case.
- Map entities to **response DTOs** — never return the entity.
- Standardize errors via a global exception filter — never expose SQL, stack traces or paths.
- Validate configuration **at startup**, not at first request.
- Explicit transaction boundaries; bound external integrations; log structured events with `requestId`/`actorId`, never tokens.

---

## 11. PostgreSQL

> Application validation is not a substitute for schema constraints.

| Construct | Rule | Example |
|---|---|---|
| Table | plural lowercase snake_case | `customers`, `order_items` |
| Primary key | `id` unless a domain key fits | `id uuid PRIMARY KEY` |
| Foreign key column | singular entity + `_id` | `customer_id`, `tenant_id` |
| Boolean column | `is_` / `has_` / `can_` prefix | `is_active`, `has_consent` |
| Timestamp / date | `_at` instants, `_date` dates | `created_at`, `due_date` |
| Amount / count | semantic suffix and units | `total_amount`, `retry_count` |
| PK constraint | `pk_` + table | `pk_orders` |
| FK constraint | `fk_` + table + column | `fk_orders_customer_id` |
| Unique constraint | `uq_` + table + columns | `uq_users_tenant_id_email` |
| Check constraint | `ck_` + table + rule | `ck_orders_total_nonnegative` |
| Index | `idx_` + table + columns | `idx_orders_tenant_created_at` |
| Identifier length | 63 bytes or it truncates | keep names concise |

- Unquoted lowercase identifiers — `order_items`, never `"orderItems"`.
- Encode integrity in the schema: `NOT NULL`, `UNIQUE`, `CHECK`, PK/FK — alongside app validation.
- **`timestamptz`** for instants, never `timestamp without zone`.
- **`numeric(14,2)`** for money — never `float`/`double`.
- `jsonb` only for genuinely variable data; stable queried fields get typed columns.

**Queries.**
- Parameterize every value — `WHERE tenant_id = $1`.
- Allow-list dynamic identifiers (sort columns/directions can't be parameterized).
- `SELECT` explicit columns, never `SELECT *`.
- Every multi-tenant query carries the authorized tenant key.
- Short explicit transactions — never a transaction around an HTTP call.
- Retryable writes idempotent — `UNIQUE (tenant_id, idem_key)`.
- Bound result sets with pagination and maximum limits.
- Index observed access paths with EXPLAIN evidence; account for write cost.

**Migrations.** Version every schema change; reviewed, reproducible, deployed through
approved paths — never a manual production edit. Prefer **expand and contract**:
add → backfill → switch → remove. Never a breaking drop in one release.

---

## 12. GitHub and source control

**Branches:** `feature/` `fix/` `hotfix/` `refactor/` `chore/` `docs/` `release/`
e.g. `feature/order-export`, `fix/tenant-filter`.

**Conventional Commits:** `type(scope): imperative subject`
Types: `feat, fix, refactor, perf, test, docs, build, ci, chore, revert, security`.
Subject imperative, no trailing period, ≤ 72 chars.
Breaking: `!` after type/scope **plus** a `BREAKING CHANGE:` footer.

```
feat(orders): add tenant-scoped export
fix(auth): reject revoked refresh tokens
security(api): block internal SSRF destinations
feat(api)!: remove legacy v1 order endpoint
```

**Controls.** Protect `dev`, `uat`, `main` (changes flow dev → uat → main): require PRs,
approvals, checks, no force push. Dismiss stale approvals on a material change.
CODEOWNERS on auth, payments, infrastructure, migrations.
One package manager and lockfile. **Rotate any credential that reaches Git history.**

---

## 13. Code review

### 13.1 Pre-PR local verification (adapt script names, run all)
```
npm run format:check   # no formatting noise in the diff
npm run lint           # no banned, unused or unsafe patterns
npm run typecheck      # types hold across the change
npm test               # behaviour and negative cases pass
npm run build          # compiles the way CI will build it
```

### 13.2 Self-review checklist — all 14, against the final diff
1. Re-read the user story, acceptance criteria, design and security requirements.
2. Review every changed file; remove debug code, dead code, accidental files.
3. Confirm naming, folder structure, architectural boundaries and stack rules.
4. Run formatter, lint, type checking, unit + integration tests, and the build.
5. Confirm external input is validated and protected actions authorized **server-side**.
6. Check tenant, ownership, RBAC, permission and resource-state restrictions.
7. Check queries are parameterized and bounded, and migrations reviewed.
8. Check errors and logs leak no secrets, SQL, stack traces, personal data or paths.
9. Check no secret, token or production data is committed, logged or sent to an AI tool.
10. Check configuration, dependency, infrastructure and permission changes are intentional.
11. Check tests cover negative, boundary, authorization, tenant and regression cases.
12. Check documentation, API specs, screenshots and migrations are updated.
13. Check AI-generated code is understood, verified, tested and disclosed where material.
14. Confirm the branch is current enough that the diff and tests remain meaningful.

### 13.3 PR description — every section filled, never a meaningless `N/A`
**Summary and scope** (what changed, why, what was left out) ·
**Verification** (commands run, tests added, evidence) ·
**Risk and impact** (schema, dependencies, flags, contracts, rollback) ·
**Authorization impact** (permissions, tenancy, ownership — states impact **or** explicitly "No impact").

### 13.4 PR rules
One primary purpose. Keep the diff reviewable — vertical slices, not a 4000-line PR.
Attach evidence (screenshots, test output, API examples, migration dry runs, query plans) —
never "tested locally". Blocking findings are fixed and re-reviewed.

### 13.5 Review roles
**Peer Reviewer (L1)** — requirement alignment, correctness, naming, validation, logging, meaningful tests.
**Team Lead (L2)** — architecture fit, business rules, data integrity, API compatibility, rollout supportability.
**Technical Head** — new technology, auth architecture, payments, crypto, multi-tenancy, AI agents, exceptions.
**Security Reviewer** — threats, trust boundaries, isolation, injection, secrets, crypto, scan findings.
Security, Privacy, client and CODEOWNERS approvals are independently mandatory.

### 13.6 Comment convention
- **BLOCKER** — correctness, security, data-integrity, privacy or release risk. Must be fixed before merge.
- **REQUIRED** — mandatory quality/maintainability correction before approval.
- **QUESTION** — clarification needed; the answer may turn it into a blocker.
- **SUGGESTION** — optional; explicitly does not block.

### 13.10 Override governance
Only when two-level review cannot reasonably be completed. **No self-override.**
Covers only the exact approved commit — any new commit voids it. Record reason, approver,
time, commit, residual risk. Retrospective within 2 business days. Max 5 per team per month.
**An override never suppresses a Security approval or an unresolved BLOCKER.**

---

## 14. CI and CD

**Order:** Fast CI on every push (format, lint, type check, fast unit tests, secret scan,
dependency check, SAST) → full pre-merge CI (complete tests, coverage + a11y gates, SBOM,
container and migration checks) → human approval (Peer, then Team Lead) → merge + one
immutable artifact carried forward.

> A required failure stops the merge or the promotion. Mandatory gates must
> **never** use `continue-on-error`.

**Actions security.** Explicit least-privilege `permissions:` (read by default).
Pin third-party actions to a **commit SHA**, never a movable tag. Prefer OIDC over
static cloud keys. Never give fork/external PR jobs privileged credentials — avoid
`pull_request_target`. Serialize risky deployments with `concurrency:`.
Cancel superseded runs.