# PR package — M14a Reports and export

Branch `feature/reports`, stacked on `feature/dashboard` (`3620de1`). Two commits: API, then web.

## Purpose and scope

The 14 reports of REQ Module 14 (US-62), each with filters, an on-screen view, a print view and CSV and Excel downloads. Decisions RPT-1 to RPT-3 and XLS-1.

Out of scope: the Super Admin audit log viewer (M14b, RPT-3).

## Acceptance criteria

- Three new permissions (RPT-1):
  - `reports.read` (Super Admin, Asset Manager): all 14 reports, organization-wide;
  - `reports.read.department` (Department Manager): all 14, for the department's assets and those its people hold, money columns included (RPT-2); refused with 403 when the manager has no department;
  - `reports.maintenance` (IT Support): the maintenance history only, organization-wide.

  Employees have none. The Super Admin also holds all three, keeping the rule that the Super Admin holds every permission; `reports.read` takes precedence.

- `GET /reports` lists the reports the caller may run, in REQ order. `GET /reports/:reportId` returns one page (at most 100 rows) with the report's columns and their types. An unknown id is 404 for everyone; a report the caller may not run is 403.
- Filters, each optional and each narrowing only: from and to dates (inclusive, on the report's own date, which the response names), category, department, location and asset status. A start after the end is refused with 400 `INVALID_DATE_RANGE`; unknown fields and malformed values with 400.
- `GET /reports/:reportId/export?format=csv|xlsx` downloads every filtered row in the same scope.
  - Counted first: more than 5,000 rows is refused with 409 `EXPORT_TOO_LARGE`, and nothing is audited.
  - CSV is UTF-8 with a byte-order mark. Excel is one sheet with inline strings and numbers, written by a small built-in writer (XLS-1). Neither ever holds a formula: text a spreadsheet would run as one is prefixed with an apostrophe.
  - The file name is built from the report id and today's date only.
  - One `report.export` audit row per download: report id, format, row count and the names of the filters used, never their values.
- Web:
  - `/reports` lists the reports the user may run; a **Reports** navigation link appears for any report permission;
  - `/reports/[reportId]` has the filters, the table with dates and money formatted, pagination, **Download CSV** and **Download Excel** carrying the same filters (replaced by a hint over 5,000 rows, absent when nothing matches), and **Print**;
  - a report the user may not run is not found; reversed dates are explained without calling the API; a filter with nothing to choose (for example departments for IT Support) is left out;
  - navigation, filters, paging and header actions are hidden when the page is printed.

**Changes from the test-case list as first written:**

- RPT-S07 no longer lists a cross-origin export: the export is a `GET`, which the origin check does not cover, and it changes nothing.
- RPT-U06 now expects blank cells, not the words "Not configured", for an asset whose depreciation is not set up, so the cell stays empty in CSV and Excel.

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** medium. **Security-sensitive:**
  - three new permissions and their role grants (`role-definitions.ts`, pinned by `role-definitions.spec.ts` and the users integration test);
  - new input validation;
  - bulk data export, with a new audit action;
  - a new file format written by the API.
- **Threat model:** T139–T145 in [module-05-reporting-threat-model.md](../security/module-05-reporting-threat-model.md). **ASVS:** the four M14a rows in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids are still for Security (SEC-10).
- **Scope from the session only (T139, T140):** which reports and which assets come from the session's permissions and department; a department filter is combined with the scope by AND, so it can narrow but never widen it (T141).
- **Allow-lists (T145):** report ids, formats and asset statuses are fixed lists; ids such as `constructor` or `../etc/passwd` are not reports.
- **Formula injection (T142):** both formats neutralise text starting with `=`, `+`, `-`, `@`, tab or carriage return, using the asset export's rule, now shared as `neutraliseFormula` (behaviour unchanged).
- **Size (T143, T144):** pages are at most 100 rows; exports at most 5,000, refused before any rows are read.
- **Logging and audit:** viewing is not audited, like the other lists; each download is.

## Database

No migration. Reports read existing tables.

## Dependencies

None added. The Excel writer uses Node's own `zlib` (`deflateRawSync`, `crc32`), as decided in XLS-1.

## Evidence (2026-12-15, local)

| Layer                             | Command                                                                      | Result                                                                                                        |
| --------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Format, lint, typecheck, build    | `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run build` | Clean                                                                                                         |
| 1–4 Database, unit, API, security | `npm run test:coverage --workspace @it-asset-management/api`                 | 1,749 / 1,749; 99.4% lines, 96.6% branches; `src/reports` 100% lines and 98.5% branches against its 90% floor |
| 5 Frontend                        | `npx vitest run --coverage` (apps/web)                                       | 592 / 592; 99.1% lines, 95.9% branches                                                                        |
| 6 End-to-end                      | `npm run e2e` (developer consent for the throwaway-database reset)           | 272 / 272 on the third run (see below); `report.export` audited exactly twice                                 |
| 7 Regression                      | the same runs                                                                | Every earlier test and end-to-end check passes                                                                |
| CI scripts                        | `node --test scripts/ci/instruction-files.test.mjs`                          | Pass                                                                                                          |
| Production audit                  | `npm audit --omit=dev`                                                       | 0 vulnerabilities                                                                                             |

Failures found and fixed during the module:

- **Excel over HTTP:** the first version returned the workbook as a `Buffer`, which Nest sends as JSON, so the integration tests could not open the file. It is now sent as a `StreamableFile`, as the document downloads already are.
- **Super Admin permissions:** the first grant gave the Super Admin only `reports.read`. The existing test that the Super Admin holds every permission caught it; the Super Admin now holds all three.
- **Coverage:** the row mapping first measured 80% branches in its own file (the folder was above its floor). Unit tests were added for a pending return, employee and location transfers, an unassigned technician and one without an employee record, and a retired asset's depreciation; and integration checks for an end-date-only filter on a timestamp column.
- **Duplicate component:** a new design-system print button duplicated the existing one in the assignments feature, which the returns page already reuses. The duplicate was removed and the existing button reused.
- **Interrupted API run:** the first full API run stalled for about four hours (the sign-in suite's start-up hook then timed out) and one allocation test got a 503 "database busy"; the session ended with the run still hanging. The database was healthy, the stalled process was stopped, and the rerun with nothing else running passed in full. No code changed for it.
- **End-to-end scenario, first run (268 / 272):** CSV: `fetch().text()` drops the byte-order mark the check looked for (the integration test still checks it). Pages: the filtered page had no available assets, so no download links; the check now opens the unfiltered register. IT Support: the cause was not clear, so the scenario now reports each step's status.
- **End-to-end scenario, second run (270 / 272):** the step statuses showed creating the technician returned 409, because the maintenance scenario already registers that email. The reports scenario now uses its own address. Third run: 272 / 272.
- **Type inference:** the report table's row type was not inferred from the mapped columns; the row type is now named.

## Existing tests and code changed

- `auth/permission-definitions.ts`, `roles/role-definitions.ts`: the three permissions and their grants (security-sensitive).
- `test/users.integration.spec.ts`: the pinned Asset Manager permission list now includes `reports.read` (a deliberate change; no assertion weakened).
- `assets/asset-csv.ts`: the formula rule is exported as `neutraliseFormula` (behaviour unchanged).
- `apps/api/package.json`: a 90% line and branch floor for `src/reports/`.
- `test/support/zip-reader.ts`: a test-only zip reader that checks signatures, sizes and CRC-32.
- Web:
  - design system: `print:` styles on the app shell, filter bar, pagination and page-header actions;
  - `lib/navigation.ts`: the Reports link;
  - `lib/api-types.ts`: the report types.
- `scripts/e2e`: the reports scenario after the dashboard, and an audit check for `report.export`.

## Self-review (CG §13.2)

Authorization and scope before any read; scope built from the session only; allow-listed ids and formats; stable error codes; synthetic `example.test` data only; strict TypeScript with no `any`, non-null `!` or `@ts-ignore`; no `as` in production code apart from `as const`; no new dependency; no rule, scanner or test weakened.

## Open items (people, not code)

Codex review (PRC-10); reviewers and `CODEOWNERS` (PRC-12); secret scanning and SAST (PRC-13); ASVS level (SEC-10); deployment target (SEC-11); the upload scanner (SEC-12).
