# PR package — M10 Lifecycle and retirement

Branch `feature/asset-retirement`, stacked on `feature/maintenance-requests` (`5e99c9c`). Two commits: API, then web.

## Purpose and scope

Retiring an asset with a reason, recording its disposal now or later, freezing a retired asset, and showing the lifecycle stages each asset has reached (REQ Module 11, US-53; BR-34 to BR-36). Decisions FUN-22, RTR-1 to RTR-5.

Out of scope: depreciation (M11), notifications (M12), the retired-assets report (Week 4).

## Acceptance criteria

- `POST /api/v1/assets/:assetId/retirement` (`assets.retire`) retires an Available, Pending Inspection, Maintenance or Lost asset with a reason and a retirement date (not in the future), and optional disposal method, date (from the retirement date to today), value and notes. A held or reserved asset answers 409 `ASSET_HELD` (BR-36); a retired one `ASSET_RETIRED`; a stale copy `STALE_UPDATE`. Of two simultaneous retirements exactly one wins.
- In the same serializable transaction: the asset becomes Retired with a lifecycle row ("Retired: <reason>"); a return waiting for inspection is completed with outcome `retired`, the condition reported at return and the retirer as inspector (RTR-1); an open maintenance request is cancelled with the reason "Asset retired" and a CANCELLED event (RTR-5); the retirement record and one `asset.retire` audit row are written. A failed audit write rolls everything back.
- `PATCH /api/v1/assets/:assetId/retirement` (`assets.retire`) records or changes the disposal later (RTR-2): every field sent, null clears, `expectedUpdatedAt` required; one `asset.disposal` audit row naming the changed fields; no row when nothing changed.
- A retired asset (RTR-3, BR-34): edits, AMC contract changes and location and department transfers answer 409 `ASSET_RETIRED`; allocation, the manual status change and maintenance keep their existing refusals; documents can still be uploaded; history, documents, warranty, retirement and lifecycle stay readable.
- `GET /api/v1/assets/:assetId/lifecycle` returns the nine REQ stages, when each was first reached, and the current stage (none while Lost), derived from the status history on read (RTR-4). `GET .../retirement` returns the record. Both follow the asset read scope: outside it, 404.
- Audit rows carry ids, the previous status, whether disposal was recorded, and the closed return or cancelled request id; never the reason, notes or value (T119).
- Web: a Retire card (reason, date, optional disposal and notes) for `assets.retire` on a retirable asset, and an explanation on a held one; a Retirement card with a later-disposal form on a retired asset; a Lifecycle card with the stages and the current one; a retired asset hides its edit, status, allocation, transfer, report-a-problem and contract forms but keeps document upload; a return closed by retirement is labelled "Retired".

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** high. **Security-sensitive:** a new permission and its grants; new input validation; new guards in the asset, AMC and transfer use cases; a status write that also changes returns and maintenance requests.
- **Threat model:** T114–T120 in [module-04-lifecycle-threat-model.md](../security/module-04-lifecycle-threat-model.md). **ASVS:** the three M10 rows in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids are still for Security (SEC-10).
- **New permission,** pinned by `role-definitions.spec.ts` and `users.integration.spec.ts`: `assets.retire` (Super Admin, Asset Manager).
- **Out-of-scope reads** answer 404 and log `authz.denied` through the existing asset scope check; scope comes only from the trusted session.
- **No raw SQL.** The asset write is conditional on `updatedAt` and a retirable status; the return and request writes are conditional on their current status; all in one serializable transaction with the audit row.

## Database

Migration `20261214160000_add_asset_retirements`: enum `disposal_method`; `retired` added to `inspection_outcome`; table `asset_retirements` with `uq_asset_retirements_asset_id`, `fk_asset_retirements_asset_id`, `fk_asset_retirements_retired_by_id`, indexes on retirement date and retirer, and checks `ck_asset_retirements_dates`, `_value` and `_text`. Recovery: before any asset is retired, drop the table and the enum (the added outcome value stays, unused). Afterwards roll forward only.

## Dependencies

None added.

## Evidence (2026-12-15, local)

| Layer                             | Command                                                                      | Result                                                                                                                                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format, lint, typecheck, build    | `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run build` | Clean                                                                                                                                                                                          |
| 1–4 Database, unit, API, security | `npm run test:coverage --workspace @it-asset-management/api`                 | 1,564 / 1,564 (the users suite rerun after its pinned list gained `assets.retire`: 120 / 120); 99.3% lines, 96.2% branches; `src/retirements` 100% lines, 95.5% branches against its 90% floor |
| 5 Frontend                        | `npx vitest run --coverage` (apps/web)                                       | 533 / 533; 99.1% lines, 95.6% branches                                                                                                                                                         |
| 6 End-to-end                      | `npm run e2e` (developer consent for the throwaway-database reset)           | 245 / 245, first run; `asset.retire` and `asset.disposal` audited exactly once                                                                                                                 |
| 7 Regression                      | the same runs                                                                | Every earlier test and end-to-end check passes                                                                                                                                                 |
| CI scripts                        | `node --test scripts/ci/instruction-files.test.mjs`                          | 24 / 24                                                                                                                                                                                        |
| Production audit                  | `npm audit --omit=dev`                                                       | 0 vulnerabilities                                                                                                                                                                              |

## Existing tests and code changed

- `role-definitions.spec.ts`, `users.integration.spec.ts`: the pinned grants include `assets.retire`. No check was removed.
- `database-schema.integration.spec.ts`: an M10 block and a completed return with outcome `retired`. `test/support/test-database.ts`: the new table in the reset list.
- `assets` (update), `warranty` (AMC create and update) and `transfers` (request): an `ASSET_RETIRED` guard. `AssetsModule` also exports `AssetQueriesUseCase`, so retirement reuses the asset read scope. The warranty repository returns the asset status.
- `returns`: the `retired` outcome is mapped for output only; inspectors still choose from available, maintenance and lost.
- `docs/test-cases/m10-retirement.md`: the closed return records the condition reported at return, not the asset's stored condition, because processing a return does not update the stored condition. RTR-E04 uses a Department Manager and an Employee as the refused callers, since the e2e IT Support users are created inside other scenarios.
- Web: the asset page reads the lifecycle and, for a retired asset, the retirement; its tests cover the new cards. `InspectionOutcome` gains `retired` with the label "Retired".
- `scripts/e2e`: the retirement scenario, run after maintenance on the "E2E monitor", and exact audit counts for `asset.retire` and `asset.disposal`.

## Self-review (CG §13.2)

Validation before authorization before action in every use case; object checks in the use case (404 outside scope); stable error codes; synthetic `example.test` data only; one transaction per write with its audit row; strict TypeScript with no `any`, non-null `!` or suppressions in production code; design-system-only UI; tests mirror source names.

## Open items (people, not code)

Codex review (PRC-10); reviewers and `CODEOWNERS` (PRC-12); secret scanning and SAST (PRC-13); ASVS level (SEC-10); deployment target (SEC-11); the upload scanner, which blocks downloading documents (SEC-12).
