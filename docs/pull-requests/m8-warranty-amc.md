# PR package — M8 Warranty and AMC

Branch `feature/warranty-amc`, stacked on `fix/review-findings` (`baa0f93`). Two commits: API, then web.

## Purpose and scope

Recording each asset's warranty and AMC contracts, and showing what is nearing expiry or expired against the organization's reminder intervals (REQ Module 9, US-50; BR-26). Decision WAR-1.

Out of scope: the reminder notifications themselves (M12, BR-27), maintenance (M9), retirement (M10).

## Acceptance criteria

- Assets gain `warrantyProvider` (≤ 200) and `warrantyReference` (≤ 100), saved on create and edit. An edit sends them like every other nullable field: left out → 400, null clears them.
- `POST /api/v1/assets/:assetId/amc-contracts` records a contract (vendor, reference, start and end dates, optional cost and notes); `PATCH .../amc-contracts/:contractId` replaces it with `expectedUpdatedAt`. Contracts are never deleted. One asset's contracts never overlap (`AMC_OVERLAP`), checked in a serializable transaction so two racing writes cannot both pass. End before start → `INVALID_CONTRACT_DATES`.
- `GET /assets/:assetId/warranty` returns the warranty and every contract, each with an expiry: `state` (`active`, `expiring`, `expired`), `daysLeft` and `reminderDay`, counted from today in the organization's time zone against `warrantyReminderDays` (BR-26).
- `GET /warranties/expiring?state=expiring|expired` and `GET /amc/expiring?state=due|expired` page through assets whose warranty, or whose latest contract, is within the largest interval or past its end.
- Reads need `assets.read` (Super Admin, Asset Manager, IT Support); writes need the new `warranty.manage` (Super Admin, Asset Manager). Department Managers and Employees get 403.
- Audit: `amc.create` and `amc.update` with the contract id and dates only; never the notes or cost (T102).
- Web: warranty provider and reference on the asset form and asset page; a "Warranty and AMC" card on the asset page with the contract history, and add and edit forms for `warranty.manage`; a `/warranty` page with four views (warranties expiring, warranties expired, AMC renewals due, AMC expired); a "Warranty and AMC" link for `assets.read`.

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** medium. **Security-sensitive:** a new permission and grants for two roles; new input validation; one parameterized raw query; a change to the seed transaction's time limit.
- **Threat model:** T97–T103 in [module-04-lifecycle-threat-model.md](../security/module-04-lifecycle-threat-model.md). **ASVS:** rows V2, V8 and V16 for M8 in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids are still for Security (SEC-10).
- **New permission,** pinned by `role-definitions.spec.ts` and `users.integration.spec.ts`: `warranty.manage` for Super Admin and Asset Manager.
- **Raw SQL:** "latest contract per asset" uses `SELECT DISTINCT ON` through `Prisma.sql` tagged templates in `warranty.repository.ts`. Every value is a bound parameter; the sort direction is chosen from two fixed fragments, never from input.
- **Bounded:** both views use the shared page-size cap (100).
- **Unknown fields are refused**; `assetId` comes only from the path.

## Database

Migration `20261214120000_add_warranty_amc`: columns `warranty_provider` and `warranty_reference` on `assets`, with `idx_assets_warranty_end_date`; table `asset_amc_contracts` with `fk_asset_amc_contracts_asset_id`, `fk_asset_amc_contracts_created_by_id`, checks `ck_asset_amc_contracts_dates`, `ck_asset_amc_contracts_cost` and `ck_asset_amc_contracts_text`, and indexes on asset and end date. Recovery: drop the table and the two columns (nothing else refers to them), or restore the pre-migration backup to keep the data.

## Dependencies

None added.

## Evidence (2026-12-14, local)

| Layer                             | Command                                                      | Result                                                                                                                                                                                                                                                         |
| --------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format, lint, typecheck           | `npm run format:check`, `npm run lint`, `npm run typecheck`  | clean                                                                                                                                                                                                                                                          |
| Build                             | `npm run build`                                              | pass                                                                                                                                                                                                                                                           |
| 1–4 Database, unit, API, security | `npm run test:coverage --workspace @it-asset-management/api` | 1,404 / 1,404                                                                                                                                                                                                                                                  |
| 5 Frontend                        | `npx vitest run --coverage` (web)                            | 485 / 485; web 98.3% statements, 95.2% branches; `features/warranty` 97.6% / 93.9%, `/warranty` page 100% / 93.8%                                                                                                                                              |
| CI scripts                        | `node --test scripts/ci/instruction-files.test.mjs`          | 24 / 24                                                                                                                                                                                                                                                        |
| 6 E2E                             | `npm run e2e`                                                | 224 / 224, including the warranty recorded with 20 days left at its reminder interval, the AMC contract, the refused overlap, IT Support read-only, Department Manager and Employee refused, `/warranty` answering 200, and exactly one `amc.create` audit row |
| 7 Regression                      | all earlier suites and e2e checks in the runs above          | pass                                                                                                                                                                                                                                                           |
| 8 Coverage                        | same as layers 1–4                                           | API 99.5% lines, 96.4% branches; `src/warranty` 100% / 93.5%, `src/warranty/use-cases` and `dto` 100% / 100%, against a new 90% floor                                                                                                                          |
| Audit                             | `npm audit --omit=dev`                                       | 0 vulnerabilities                                                                                                                                                                                                                                              |

**Failures found and fixed:**

- Lint flagged an unsafe `expect.objectContaining` in a new rules test; it now uses the project's `thrown()` helper.
- My test case WAR-A08 said the warranty fields are cleared when left out of an asset edit; the approved design is that an edit sends every field. The case and the test now say left out → 400 and null clears; the existing asset edit fixture sends the two new fields.
- One full API run failed 1 of 1,403 tests in setup, not in an assertion: the test-reset seed ran past Prisma's hidden 5-second transaction limit on a busy machine. The seed transaction now has an explicit 30-second limit with a unit test; the rerun passed 1,404 / 1,404.
- The first e2e run failed 3 of 224 checks, all from one mistake in the new e2e script: it sent `categoryId` in an asset edit, which the API correctly refuses as an unknown field. Fixed in the script; with the developer's consent for a second reset, the rerun passed 224 / 224.

Test cases: [docs/test-cases/m8-warranty-amc.md](../test-cases/m8-warranty-amc.md). The tests were written first and run red.

## Existing tests and code changed

- `users.integration.spec.ts` and `role-definitions.spec.ts`: the pinned grant lists include `warranty.manage`. No check was removed.
- `assets.integration.spec.ts`, `asset-csv.spec.ts`, `export-assets.use-case.spec.ts` and the web asset fixtures: the asset shape gains the two warranty fields. The asset edit body in `assets.integration.spec.ts` sends them, because an edit sends every field.
- `test/support/test-database.ts`: `asset_amc_contracts` added to the reset list.
- `src/database/seed/seed-database.ts`: the seed transaction now has an explicit 30-second limit (`SEED_TRANSACTION_OPTIONS`, matching the idle-in-transaction limit) instead of Prisma's hidden 5-second default, with a new unit test `seed-database.spec.ts`.
- `scripts/e2e/run.mjs` and `page-status.mjs`: the warranty scenario, an exact `amc.create` audit count, and `/warranty` among the pages that must answer 200.

## Self-review (CG §13.2)

Validation before authorization before action in every use case; object checks in the use case (404 for an unknown asset or a contract on another asset); one parameterized raw query, explained above; stable error codes; synthetic `example.test` data only; bounded lists; one transaction per write with its audit row; strict TypeScript with no `any`, non-null `!` or suppressions; design-system-only UI; tests mirror source names.

## Open items (people, not code)

Codex review (PRC-10); reviewers and `CODEOWNERS` (PRC-12); secret scanning and SAST (PRC-13); ASVS level (SEC-10); deployment target (SEC-11).
