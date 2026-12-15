# PR package — M13 Dashboard

Branch `feature/dashboard`, stacked on `docs/week-3-report` (`5ad5c8a`). Two commits: API, then web.

## Purpose and scope

The dashboard of REQ Module 2 (US-61): asset figures and charts for every role, each within the caller's own scope. Decisions DSH-1 to DSH-3.

Out of scope: the 14 reports, export and the audit log viewer (M14).

## Acceptance criteria

- `GET /api/v1/dashboard` for any of `assets.read`, `assets.read.department` or `assets.read.own`, so every role has it (DSH-1). No new permission.
- Every figure is counted by the database inside the caller's asset scope, using the same filter as the asset list:
  - organization-wide for Super Admin, Asset Manager and IT Support;
  - the department and the assets its employees hold for a Department Manager;
  - own held assets for an Employee.

  A department scope with no department, or an own scope with no employee record, is refused with 403. Query parameters are ignored, so none can change the scope.

- Figures (DSH-2, DSH-3):
  - total, available, assigned, in maintenance, retired, lost or damaged (non-retired, status Lost or condition Damaged);
  - warranty nearing expiry (non-retired, ending from today up to the longest reminder interval) and expired (non-retired, ended before today), in the organization time zone;
  - a count for each of the seven statuses;
  - non-retired assets by category, department and location, largest first, with a "Not set" group;
  - non-retired warranties in bands: expired, 0–30, 31–60, 61–90 and over 90 days left, and not recorded;
  - assets bought in each of the last 12 months (retired ones included, as purchase history), with the total cost for organization-wide scope only; assets without a purchase date counted separately.
- A maintenance panel for holders of `maintenance.read` or `maintenance.read.department`, in the maintenance scope: open requests by status, plus "assigned to me" for holders of `maintenance.work`.
- Web: the home page (`/`) shows the summary tiles, the charts (each with a table view) and the panel. A failed load keeps the welcome and shows an error; an empty scope says so instead of drawing empty charts.

**Changes from the test-case list as first written:**

- DSH-S06 first expected unknown query parameters to be refused with 400. Doing that needs a validate-only parameter that the lint rule `no-unused-vars` refuses, and the project's other parameter-less endpoints (for example `GET /notifications/unread-count`) ignore unknown parameters. The test now checks the security property that matters for T133: a Department Manager adding `departmentId` and `scope` parameters gets exactly the same figures. No rule was disabled.
- The "Your access" and "Go to" cards on the home page were replaced by the dashboard; the navigation already lists the same pages. Their page tests were replaced.

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** medium. **Security-sensitive:** a new read endpoint over every asset, with scoped aggregation; the asset and maintenance scope filters are now shared with it (exported, unchanged).
- **Threat model:** T133–T138 in [module-05-reporting-threat-model.md](../security/module-05-reporting-threat-model.md). **ASVS:** the two M13 rows in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids are still for Security (SEC-10).
- **Scope from the session only:** both scopes are resolved from the trusted session; nothing in the request is read.
- **Cost:** procurement cost appears only for organization-wide scope (T134).
- **No per-asset data:** the response holds counts, sums and category, department and location names only; no asset names, tags, serials or people.
- **Load:** every figure is a grouped count or sum computed by the database; no per-asset rows are read. All queries run in one `REPEATABLE READ` transaction, giving a consistent snapshot and holding one pool connection per request (T137).
- **Logging and audit:** read only; not audited, like the other list views.

## Database

No migration. The dashboard reads existing tables.

## Dependencies

None added. Charts are design-system components built from HTML and Tailwind (no chart library).

## Evidence (2026-12-15, local)

| Layer                             | Command                                                                      | Result                                                                                                    |
| --------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Format, lint, typecheck, build    | `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run build` | Clean                                                                                                     |
| 1–4 Database, unit, API, security | `npm run test:coverage --workspace @it-asset-management/api`                 | 1,695 / 1,695; 99.4% lines, 96.4% branches; `src/dashboard` 100% lines and branches against its 90% floor |
| 5 Frontend                        | `npx vitest run --coverage` (apps/web)                                       | 577 / 577; 99.1% lines, 95.7% branches                                                                    |
| 6 End-to-end                      | `npm run e2e` (developer consent for the throwaway-database reset)           | 262 / 262, first run; each role's dashboard total equals what that role can list                          |
| 7 Regression                      | the same runs                                                                | Every earlier test and end-to-end check passes                                                            |
| CI scripts                        | `node --test scripts/ci/instruction-files.test.mjs`                          | 24 / 24                                                                                                   |
| Production audit                  | `npm audit --omit=dev`                                                       | 0 vulnerabilities                                                                                         |

Failures found and fixed during the module, none in the shipped dashboard logic:

- The integration test's fixture created an active assignment without an acknowledgement time, which the database correctly refuses (`ck_asset_assignments_acknowledgement`). Fixed in the test.
- The department variable in the new integration test was first named `it`, hiding Jest's `it`; renamed before the first run.
- Unreachable fallback branches in the first draft of the rules were removed, so coverage measures real paths.
- The lint rule `no-unused-vars` refused the validate-only query parameter; see DSH-S06 above.

Noted, not changed: the API test log prints a `pg` deprecation warning about overlapping queries. It appeared in the M11 and M12 runs as well, and not in the dashboard-only run, so it predates this module.

## Existing tests and code changed

- `asset.repository.ts`: the scope filter is exported as `assetScopeWhere` (behaviour unchanged).
- `maintenance.repository.ts`: the scope filter is exported as `maintenanceScopeWhere` (behaviour unchanged).
- `warranty-rules.ts`: `windowDays` is exported (behaviour unchanged).
- `apps/api/package.json`: a 90% line and branch floor for `src/dashboard/`.
- Web:
  - design system: `StatTile`, `StatGrid` and `BarChart` in `charts.tsx`;
  - the home page and its tests (see above).
- `scripts/e2e`: the dashboard scenario after notifications.

## Self-review (CG §13.2)

Authorization and scope before any read; scope built from the session only; stable error codes; synthetic `example.test` data only; strict TypeScript with no `any`, non-null `!` or `@ts-ignore`; no `as` in production code; no new dependency; no rule, scanner or test weakened.

## Open items (people, not code)

Codex review (PRC-10); reviewers and `CODEOWNERS` (PRC-12); secret scanning and SAST (PRC-13); ASVS level (SEC-10); deployment target (SEC-11); the upload scanner (SEC-12).
