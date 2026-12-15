# PR package — M11 Depreciation

Branch `feature/asset-depreciation`, stacked on `feature/asset-retirement` (`9ae8006`). Two commits: API, then web.

## Purpose and scope

Straight-line depreciation of each asset, calculated when read, with a book value and a yearly schedule (REQ Module 12, US-54; BR-37 to BR-39). Decisions FUN-14, DEP-1, DPR-1 to DPR-4.

Out of scope: notifications (M12), the depreciation report and its export (Week 4).

## Acceptance criteria

- `GET /api/v1/assets/:assetId/depreciation` (`depreciation.read`, then the asset read scope) always returns the asset's useful life, residual value, version, `configured` and `missing`. With a purchase cost, purchase date and useful life it adds the start and end dates, the as-of date, full months elapsed, annual and accumulated depreciation, book value, whether fully depreciated, and the yearly schedule.
- The figures (DPR-4): whole calendar months; whole-cent BigInt arithmetic, rounded half up once; accumulated depreciation stops at the useful life, so book value never falls below the residual (BR-39); a missing residual counts as zero; each schedule year is the change in the rounded running total, so the years add up exactly to cost minus residual; dates clamp to the month end (29 February plus one year is 28 February); the as-of date is today in the organization time zone, or the retirement date if earlier.
- `PATCH /api/v1/assets/:assetId/depreciation` (`depreciation.manage`, DPR-1) sets `usefulLifeYears` (whole years 1–50, or null) and `residualValue` (money, or null), both sent, with `expectedUpdatedAt`. A residual with no purchase cost, or above it, answers 400 `INVALID_RESIDUAL_VALUE` (BR-38); a retired asset 409 `ASSET_RETIRED`; a stale copy 409 `STALE_UPDATE`. One `asset.depreciation` audit row names the changed fields, never the values; no row when nothing changed.
- An asset edit that lowers or clears the cost below an existing residual answers 400 `INVALID_RESIDUAL_VALUE` (DPR-2). The database enforces it too (`ck_assets_residual_value`).
- Categories take optional `defaultUsefulLifeYears` (1–50) and `defaultResidualPercent` (0–100, two decimals) on create and edit (DPR-3). Left out of an edit they stay unchanged; null clears them. They are applied when an asset is registered: the life as is, the residual as the percent of the cost (none without a cost). Existing assets keep their own values. Category writes stay with `admin.categories.manage`.
- Web: a Depreciation card on the asset page for `depreciation.read`, with the figures and schedule, or what is missing; a settings form for `depreciation.manage`, hidden on a retired asset; no request at all without `depreciation.read`. The category page shows the defaults, and the category form edits them.

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** medium. **Security-sensitive:** two new permissions and their grants; new input validation; a new rule in the existing asset edit.
- **Threat model:** T121–T126 in [module-04-lifecycle-threat-model.md](../security/module-04-lifecycle-threat-model.md). **ASVS:** the three M11 rows in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids are still for Security (SEC-10).
- **New permissions,** pinned by `role-definitions.spec.ts` and `users.integration.spec.ts`: `depreciation.read` and `depreciation.manage` (Super Admin, Asset Manager).
- **No derived value is stored,** so nothing can drift or be tampered with; figures come from the stored cost, date, life and residual.
- **No raw SQL.** The settings write is conditional on `updatedAt` and a non-retired status, in a serializable transaction with its audit row.

## Database

Migration `20261215090000_add_depreciation`: `useful_life_years` and `residual_value` on `assets`; `default_useful_life_years` and `default_residual_percent` on `asset_categories`; checks `ck_assets_useful_life`, `ck_assets_residual_value`, `ck_asset_categories_default_life` and `ck_asset_categories_default_residual`. Recovery: drop the four checks and four columns (nothing refers to them, and the figures are derived), or restore the pre-migration backup to keep the settings.

## Dependencies

None added.

## Evidence (2026-12-15, local)

| Layer                             | Command                                                                      | Result                                                                                                          |
| --------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Format, lint, typecheck, build    | `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run build` | Clean                                                                                                           |
| 1–4 Database, unit, API, security | `npm run test:coverage --workspace @it-asset-management/api`                 | 1,604 / 1,604; 99.4% lines, 96.3% branches; `src/depreciation` 100% lines, 97.6% branches against its 90% floor |
| 5 Frontend                        | `npx vitest run --coverage` (apps/web)                                       | 551 / 551; 99.1% lines, 95.7% branches                                                                          |
| 6 End-to-end                      | `npm run e2e` (developer consent for the throwaway-database reset)           | 251 / 251, first run; `asset.depreciation` audited exactly once                                                 |
| 7 Regression                      | the same runs                                                                | Every earlier test and end-to-end check passes                                                                  |
| CI scripts                        | `node --test scripts/ci/instruction-files.test.mjs`                          | 24 / 24                                                                                                         |
| Production audit                  | `npm audit --omit=dev`                                                       | 0 vulnerabilities                                                                                               |

The first full API run had one failure: a returns test received 503 (database timeout) while other checks were running at the same time. The returns suite then passed three times on its own, and the full rerun above passed with nothing else running. No code was changed for it.

The first coverage run also put `src/depreciation` at 87.5% branches. Two unreachable branches in the rules (negative amounts, destructuring defaults) were removed, and a use-case unit spec plus a simultaneous-edit integration test were added; the floor was not changed.

## Existing tests and code changed

- `role-definitions.spec.ts`, `users.integration.spec.ts`: the pinned grants include the two new permissions. No check was removed.
- `database-schema.integration.spec.ts`: an M11 block for the four new checks.
- `assets`: registration applies the category defaults; edit checks the residual (DPR-2); the response carries `usefulLifeYears` and `residualValue`. The fixtures in `asset-csv.spec.ts` and `export-assets.use-case.spec.ts` gained the two fields.
- `asset-categories`: the DTOs, repository and response carry the two defaults.
- Web: `AssetCategory` and `Asset` types gained the new fields, and the test fixtures with them. The category form now always sends both defaults, so its existing test expects them (null when empty). The category page labels empty defaults "Not set".
- `scripts/e2e`: the depreciation scenario, after retirement, on the "E2E allocated monitor" (its cost and purchase date are recorded first with an ordinary edit), and an exact audit count for `asset.depreciation`.

## Self-review (CG §13.2)

Validation before authorization before action in every use case; object checks in the use case (404 outside scope); stable error codes; synthetic `example.test` data only; one transaction per write with its audit row; strict TypeScript with no `any`, non-null `!` or suppressions in production code; design-system-only UI; tests mirror source names.

## Open items (people, not code)

Codex review (PRC-10); reviewers and `CODEOWNERS` (PRC-12); secret scanning and SAST (PRC-13); ASVS level (SEC-10); deployment target (SEC-11); the upload scanner (SEC-12).
