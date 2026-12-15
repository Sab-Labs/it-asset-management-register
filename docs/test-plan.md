# Test Plan

Stage 06 of `CODING_GUIDELINES.md` §2, and REQ §11 and §12 item 12 (test cases and execution report). It states how the register is tested, maps the mandatory scenarios to tests, and records results.

## 1. Rules

- Write the failing test first; include negative, authorization and boundary cases (`CLAUDE.md`).
- Never delete, skip or weaken a test, scanner or lint rule to make a check pass (SEC §11).
- Tests use synthetic data only: `example.test` addresses and generated passwords. No real personal data or secrets.
- A change is done when format, lint, typecheck, tests and build all pass and coverage floors hold.

## 2. Test levels

| Level               | Tool                                       | Location                                            | What it proves                                                                                                                                                                    |
| ------------------- | ------------------------------------------ | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API unit            | Jest 30 (ESM, `ts-jest`)                   | `apps/api/src/**/*.spec.ts`                         | Pure rules and components: password policy and hashing, tokens, cookies, guards, exception filter, origin check, configuration, custom fields, reporting cycles, role definitions |
| API integration     | Jest + Supertest against a real PostgreSQL | `apps/api/test/*.integration.spec.ts`               | Whole requests through middleware, guards, validation, use cases and the database, including constraints and transactions                                                         |
| Database            | Jest against the migrated test database    | `apps/api/test/database-schema.integration.spec.ts` | Constraints, uniqueness, the append-only audit trigger                                                                                                                            |
| Web unit            | Vitest + Testing Library + jsdom           | `apps/web/src/**/*.test.ts(x)`                      | Navigation filtering, safe return paths, error mapping, query helpers, password rules, refresh-and-retry, forms                                                                   |
| End-to-end (manual) | Running app over HTTP                      | Steps in §7                                         | The Week 1 acceptance criteria across roles                                                                                                                                       |
| Accessibility       | Manual now; automated check planned        | —                                                   | WCAG 2.2 AA (CG §3.8)                                                                                                                                                             |

### Test database

API integration tests create and use a separate `<database>_test` database, rebuilt from the migrations on every run (`apps/api/test/support/`). The development database is never touched. The local PostgreSQL must be running (`docker compose up -d`).

## 3. Coverage floors

API floors are enforced by `coverageThreshold` in `apps/api/package.json`, web floors by `coverage.thresholds` in `apps/web/vitest.config.mts`; either run fails below them. Both count every source file; the only exclusion is generated code (CG §3, CC-05).

| Scope                                                                                                                                 | Lines | Branches |
| ------------------------------------------------------------------------------------------------------------------------------------- | ----: | -------: |
| Whole API                                                                                                                             |   80% |      70% |
| API `src/auth/`, `src/users/`, `src/employees/`, `src/settings/`, `src/assets/`, `src/assignments/`, `src/returns/`, `src/transfers/` |   90% |      90% |
| Whole web app (`apps/web/src`, pages and design system included)                                                                      |   80% |      70% |
| Web `src/lib/` (session, API access, error handling)                                                                                  |   90% |      90% |

Until 2026-12-14 the web run counted only `src/lib` and `src/features`; measured over all of `src` it was then 69% / 57%. Every page now has a `page.test.tsx` driven by `src/testing/page-harness.tsx`.

## 4. REQ §11 mandatory scenarios

| Scenario                             | Tests                                                                                                                                                                                                                                                                                                                                                                                                        | Status                                                                                                                                                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User login and authorization         | `auth.integration.spec.ts` (login, lockout, me, refresh, logout, change-password, forced change); `platform.integration.spec.ts` (deny by default, permissions); `users.integration.spec.ts` and `master-data.integration.spec.ts` ("who may call what" for every role and endpoint)                                                                                                                         | Built                                                                                                                                                                                                            |
| Asset registration                   | `assets.integration.spec.ts` (every field, generated tag, per-category numbering, settings prefix, custom values, scope); `database-schema.integration.spec.ts` (asset constraints); e2e `week-2-assets.mjs`                                                                                                                                                                                                 |
| Duplicate asset tag validation       | `assets.integration.spec.ts` ("gives 20 simultaneous registrations 20 different tags", serial number refused ignoring case: `SERIAL_TAKEN`); `database-schema.integration.spec.ts` (`uq_` tag and upper-case serial indexes)                                                                                                                                                                                 |
| Asset allocation                     | `assignments.integration.spec.ts` (allocate, approval, acknowledgement, cancel, scope, SOD-1/2, FUN-21); `manage-assignment.use-case.spec.ts`; e2e `week-2-allocation.mjs`                                                                                                                                                                                                                                   |
| Prevent allocating an assigned asset | `assignments.integration.spec.ts` ("lets only one of two simultaneous allocations win", `ASSET_NOT_AVAILABLE`); `database-schema.integration.spec.ts` (one open assignment per asset)                                                                                                                                                                                                                        |
| Asset return                         | `returns.integration.spec.ts` (process, inspection outcomes, acknowledgement, SOD-3, scope); `return-rules.spec.ts`; `manage-return.use-case.spec.ts`; e2e `week-2-returns.mjs`                                                                                                                                                                                                                              |
| Asset transfer                       | —                                                                                                                                                                                                                                                                                                                                                                                                            | Planned, Week 3                                                                                                                                                                                                  |
| Maintenance request creation         | `maintenance-requests.integration.spec.ts` (raise, holders only, one open request, state machine, own tickets, asset restore, MNT-3 races, ticket documents); `maintenance-rules.spec.ts`; `maintenance-scope.spec.ts`; `database-schema.integration.spec.ts` (M9 constraints); e2e `week-3-maintenance.mjs`                                                                                                 | Built, M9                                                                                                                                                                                                        |
| Warranty expiry calculation          | — (unit tests for interval boundaries)                                                                                                                                                                                                                                                                                                                                                                       | Planned, Week 3                                                                                                                                                                                                  |
| Depreciation calculation             | — (unit tests for first month, last year, fully depreciated)                                                                                                                                                                                                                                                                                                                                                 | Planned, Week 3                                                                                                                                                                                                  |
| Asset retirement                     | `retirements.integration.spec.ts` (retire from each status, closed return, cancelled repair, held and retired refusals, stale and race, rollback, later disposal, frozen asset, lifecycle, scope and audit); `retirement-rules.spec.ts`; `database-schema.integration.spec.ts` (M10 block); web `retire-form.test.tsx`, `disposal-form.test.tsx`, asset page RTR-F03 to RTR-F05; e2e `week-3-retirement.mjs` | Built, M10                                                                                                                                                                                                       |
| Report filtering and export          | Asset CSV export (Week 2): `asset-export.integration.spec.ts` (same filters as the list, formula cells neutralised, 5,000-row cap, audit row). Reports module: Week 4                                                                                                                                                                                                                                        |
| Audit log generation                 | Every write test in `users.integration.spec.ts` and `master-data.integration.spec.ts` checks one audit row and no secrets; `auth.integration.spec.ts` checks login, lockout, logout and password-change events; `database-schema.integration.spec.ts` checks the append-only trigger                                                                                                                         | Built for Week 1 actions; Week 2: every write in `settings`, `assets`, `asset-documents`, `asset-export`, `assignments` and `returns` integration specs checks its audit row; e2e checks exact counts per action |

## 5. Week 1 security and abuse cases

| Case                                                                            | Where                                                  |
| ------------------------------------------------------------------------------- | ------------------------------------------------------ |
| No session → 401 on every protected endpoint                                    | `platform`, `users`, `master-data` integration         |
| Each of the five roles against every endpoint → 403 or 2xx                      | "who may call what" blocks                             |
| Tampered, expired and `alg: none` tokens refused                                | `auth.integration`, `token.service.spec`               |
| Deactivated user or changed token version refused mid-session                   | `auth.integration`, `users.integration`                |
| Refresh token reuse revokes the family; concurrent refresh within grace allowed | `auth.integration`                                     |
| Generic login failure for unknown, wrong, locked and inactive                   | `auth.integration`                                     |
| Mass assignment: unknown fields rejected                                        | `platform`, `users`, `master-data` integration         |
| Cross-origin write refused                                                      | `platform.integration`, `origin-check.middleware.spec` |
| Error bodies never contain stack traces or SQL; oversized body → 413            | `platform.integration`, `all-exceptions.filter.spec`   |
| Rate limit → 429                                                                | `platform.integration`                                 |
| Last Super Admin under concurrent deactivation                                  | `users.integration`                                    |
| Self-deactivation and self role change refused                                  | `users.integration`                                    |
| Department Manager reads another department's employee → 404                    | `master-data.integration`                              |
| Stale update → 409                                                              | `users.integration`, `master-data.integration`         |
| Sign-in does not make an administrator's open copy stale                        | `auth.integration` (regression)                        |
| Audit rows hold no password, hash or token                                      | `users.integration`, `auth.integration`                |
| Open redirect through `?next=` refused (`//host`, backslashes)                  | `apps/web/src/lib/navigation.test.ts`                  |

## 6. Not yet covered

- Automated accessibility checks (axe) on the login, users and one master-data page. Planned before release; the package needs review under DEP-01.
- Browser end-to-end automation. Playwright is not installed; Week 1 runs §7 as an HTTP script (§8).
- Load and performance tests (Week 4).
- Restore and rollback drills (Week 4, with deployment).

## 7. Week 1 end-to-end run

1. `docker compose up -d`; `npm run db:migrate` and `npm run db:seed` in the API workspace; start the API and web app.
2. Sign in as the seeded Super Admin; the password change is forced; change it.
3. Create one user per role with a generated temporary password; sign in as each; the first sign-in forces a change.
4. For each role, check the navigation (`ui-design.md` §5) and that a direct call to a forbidden endpoint returns 403.
5. Create, edit and deactivate a department, location, employee and category. Confirm the refusals: a duplicate code, and deactivating a department that has employees.
6. From a second session, deactivate a signed-in user; their next request goes to sign-in.
7. Check `audit_logs`: one row per action, no secrets.

## 8. Execution report

Results from the full run at the end of each slice (Week 1) and each module gate (Week 2).

| Date       | Branch                          | Suite                                          | Result                                                  | Coverage                                                    |
| ---------- | ------------------------------- | ---------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------- |
| 2026-12-09 | `feature/master-data-api`       | API (unit + integration)                       | 602 passed, 0 failed                                    | Branches 95.41%; all floors met                             |
| 2026-12-10 | `feature/web-auth`              | Web unit                                       | 89 passed, 0 failed                                     | Lines 98.7%, branches 93.9%                                 |
| 2026-12-10 | `feature/web-master-data`       | Web unit                                       | 117 passed, 0 failed                                    | Lines 95.6%, branches 89.4%                                 |
| 2026-12-10 | `feature/web-master-data`       | API (unit + integration)                       | 602 passed, 0 failed (see note 1)                       | All floors met                                              |
| 2026-12-10 | `feature/web-master-data`       | End-to-end (§7), over HTTP                     | 116 of 116 checks passed                                | —                                                           |
| 2026-12-12 | `feature/organization-settings` | API / Web / End-to-end (M1)                    | 745 / 167 / 128 passed, 0 failed                        | API lines 99.5%, branches 95.9%; `src/settings` 100%        |
| 2026-12-13 | `feature/asset-register`        | API / Web / End-to-end (M2a)                   | All passed, 0 failed                                    | API lines 99.3%, branches 95.6%; `src/assets` 97.5% / 95.8% |
| 2026-12-13 | `feature/asset-export`          | API / Web / End-to-end (M2b)                   | 960 / 200 / all passed, 0 failed                        | API lines 99.3%, branches 95.5%                             |
| 2026-12-13 | `feature/asset-documents`       | API / Web / End-to-end (M3)                    | 1,040 / 213 / 147 passed, 0 failed                      | API lines 99.3%, branches 95.7%                             |
| 2026-12-14 | `feature/asset-allocation`      | API / Web / End-to-end (M4)                    | 1,143 / 229 / 158 passed, 0 failed                      | API lines 99.4%, branches 96.1%; `src/assignments` 100%     |
| 2026-12-14 | `feature/asset-returns`         | API / Web / End-to-end (M5)                    | 1,186 / 238 / 166 passed, 0 failed                      | API lines 99.4%, branches 96.2%; `src/returns` 100% / 97.1% |
| 2026-12-14 | `docs/week-2-close`             | End-to-end, Week 2 closing run (M6), all roles | 166 of 166 checks passed, including the audit-row check | —                                                           |

Format, lint, typecheck, build and `npm audit --omit=dev` (0 findings) passed on the same run.

**How the end-to-end run was done.** Browser automation is not available (§6), so a script drove the built web app and API over HTTP, through the same-origin `/api` rewrite. It used a throwaway database (`itam_e2e`) seeded with a synthetic Super Admin, so development data and `.env` secrets were not touched. It covered every step in §7:

- Sign-in, a refused foreign origin, the forced password change, and weak and old passwords refused.
- One user per role. For each role, the navigation links and the 200 or 403 on every list endpoint matched the permissions that `/auth/me` reports. Write attempts without permission returned 403. Pages a role cannot use showed the access-denied message.
- Master data: create, edit, duplicate code (`CODE_TAKEN`), duplicate custom field key, `REPORTING_CYCLE`, `STALE_UPDATE`, `DEPARTMENT_HAS_EMPLOYEES`, `EMPLOYEE_MANAGES_DEPARTMENT`, deactivation, the inactive filter, and an unknown request field refused with a trace id and no stack.
- Department Manager scope: only their own department's employees are listed; another department's employee returns 404.
- A signed-in user deactivated from a second session: their next request and their refresh both return 401. The admin cannot deactivate their own account.
- Pages render with the created data; logout ends the session.
- `audit_logs`: one success row per change (2 departments, 3 employees, 4 users and so on), 2 failed sign-ins, no row containing a password, and a trace id on every row except the seed's.

**Notes**

1. One API integration test failed once in a full run on 2026-12-10. M0 (2026-12-11) found it: two Super Admins deactivating each other at the same moment sometimes got a 500 instead of a 409. Fixed in `3584304`; 20 of 20 repeated runs passed afterwards.
2. Unknown records now return a real HTTP 404 (`31dbb95`, M0). A signed-out page visit still returns 200 with a redirect in the page payload; the developer accepted this as by design, because the refresh cookie is scoped to `/api/v1/auth` and the page server cannot tell an expired session from no session.
