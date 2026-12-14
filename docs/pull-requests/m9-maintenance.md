# PR package — M9 Maintenance and repair

Branch `feature/maintenance-requests`, stacked on `feature/warranty-amc` (`f30f0d2`). Two commits: API, then web.

## Purpose and scope

Raising, assigning and working maintenance requests, with the asset in Maintenance while repair runs and restored afterwards (REQ Module 10, US-51, US-52; BR-29 to BR-31, BR-33). Decisions FUN-18, MNT-1 to MNT-6.

Out of scope: retirement of an asset under repair (M10), maintenance notifications (M12), the maintenance report (Week 4).

## Acceptance criteria

- `POST /api/v1/maintenance-requests` raises a request (asset, issue, priority). A caller with only `maintenance.request` must hold the asset, otherwise 404 (MNT-1); IT Support and Asset Managers may raise for any serviceable asset (MNT-5). Lost, retired, reserved and pending-inspection assets are refused (`ASSET_NOT_SERVICEABLE`). At most one open request per asset, enforced by a partial unique index (`MAINTENANCE_OPEN`, MNT-4), including concurrent attempts.
- Workflow (BR-29): open → assigned (assign, `maintenance.manage`, from a narrow list of active technicians) → in progress (start) ⇄ pending parts (pause with a note, resume) → completed (date, notes, optional cost, provider and asset condition). Cancel with a reason: managers any open request, the requester only while Open (MNT-6). Anything else → `INVALID_MAINTENANCE_STATE`.
- Only the assigned technician (or a manager) works a ticket (BR-31, MNT-5); others get 404.
- Starting work records the asset's status and moves it to Maintenance, keeping the allocation open (FUN-18). Completing or cancelling restores it: Assigned only if the allocation is still active, otherwise Available; an asset already in Maintenance from a return inspection becomes Available on completion and stays in Maintenance on cancellation (MNT-2). Each asset move writes a lifecycle row (BR-33).
- While repair is In Progress or Pending Parts, processing a return and requesting or acknowledging an employee transfer answer 409 `MAINTENANCE_IN_PROGRESS`, checked inside the existing transactions (MNT-3). Location transfers continue and keep the Maintenance status.
- Service reports and invoices upload to the ticket with the existing file checks, storage and quarantine; listing and downloading follow ticket scope, also through the asset document routes; downloads still need a clean scan (SEC-12).
- Audit: one `maintenance.<step>` row per step with ids and statuses only; never the issue text or notes (T109).
- Web: `/maintenance` queue with status, priority and "assigned to me" filters; `/maintenance/[id]` with the record, the actions the caller may take, service reports and history; a Maintenance card with "Report a problem" on the asset page; "My maintenance requests" and a report form on My assets; a Maintenance link for queue readers and technicians.

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** high. **Security-sensitive:** five new permissions and grants for all five roles; object-level authorization on tickets; changes to the returns and transfers use cases (MNT-3); a change to who may list and download asset documents (MNT-6); new input validation; a new upload route.
- **Threat model:** T104–T113 in [module-04-lifecycle-threat-model.md](../security/module-04-lifecycle-threat-model.md). **ASVS:** the four M9 rows in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids are still for Security (SEC-10).
- **New permissions,** pinned by `role-definitions.spec.ts`, `users.integration.spec.ts` and `seed-database.integration.spec.ts`: `maintenance.request` (all roles), `maintenance.read` (SA, AM, IT), `maintenance.read.department` (SA, DM), `maintenance.manage` (SA, AM), `maintenance.work` (SA, IT).
- **Out-of-scope reads** answer 404 and log `authz.denied`; scope comes only from the trusted session (`userId`, `departmentId`, `employeeId`).
- **No raw SQL.** Every status write is conditional on the expected status and `updatedAt`, in a serializable transaction with its audit row.
- **Bounded:** lists use the shared page-size cap; uploads keep the M3 limits and rate limit.

## Database

Migration `20261214140000_add_maintenance`: enums `maintenance_priority` and `maintenance_status`; tables `asset_maintenance_requests` and `asset_maintenance_events` with named foreign keys, indexes, checks (`ck_asset_maintenance_requests_cost`, `_dates`, `_completion`, `_assignee`, `_started`, `_text`; `ck_asset_maintenance_events_note`) and the partial unique index `uq_asset_maintenance_requests_open_asset`; `service_report` added to `asset_document_kind`; nullable `asset_documents.maintenance_request_id` with `fk_asset_documents_maintenance_request_id` and `idx_asset_documents_maintenance_request_id`. Recovery: before any request exists, drop the two tables, the column and the two enums (the added enum value stays, unused). Afterwards roll forward only.

## Dependencies

None added.

## Evidence (2026-12-14, local)

| Layer                             | Command                                                      | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format, lint, typecheck           | `npm run format:check`, `npm run lint`, `npm run typecheck`  | clean                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Build                             | `npm run build`                                              | pass                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 1–4 Database, unit, API, security | `npm run test:coverage --workspace @it-asset-management/api` | 1,527 / 1,527                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 5 Frontend                        | `npx vitest run --coverage` (web)                            | 517 / 517; web 98.2% statements, 95.6% branches; `features/maintenance` 97.7% / 97.7%, `/maintenance` pages 95.0% / 100%                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| CI scripts                        | `node --test scripts/ci/instruction-files.test.mjs`          | 24 / 24                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 6 E2E                             | `npm run e2e`                                                | 238 / 238 on the first run, including: a non-holder refused; the holder raising a request; the duplicate refused (MNT-4); assignment to a new technician; the requester unable to start work; the asset moving to Maintenance with its allocation open; a return during repair refused (MNT-3); pause, resume and complete restoring the asset to its holder with the new condition; six history entries; the queue, ticket and My assets pages; an Employee refused; `/maintenance` answering 200 and unknown or malformed tickets 404; exactly one audit row per step |
| 7 Regression                      | all earlier suites and e2e checks in the runs above          | pass                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 8 Coverage                        | same as layers 1–4                                           | API 99.4% lines, 96.4% branches; `src/maintenance-requests` 98.4% / 96.1%, its use cases 99.3% / 98.5%, DTOs 100% / 100%, against the 90% floor                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Audit                             | `npm audit --omit=dev`                                       | 0 vulnerabilities                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

**Failures found and fixed:**

- Two integration expectations in my new spec were wrong, not the code: a mark-lost call lacked `expectedUpdatedAt`, and the technician list also includes the seeded Super Admin (who holds `maintenance.work`).
- Five lint findings in my new tests (void-returning arrow shorthands, and an `expect.stringMatching` inside `toMatchObject`); fixed without disabling any rule.
- The full API run failed three existing specs, as expected from the approved changes: the returns and transfers use-case fakes had no `isInRepair` method (now a fake returning false), and the seed test's pinned Employee grants lacked the approved `maintenance.request`.
- Coverage showed the maintenance use cases at 88% branches, below the 90% I hold security code to on its own: the race guards and three object checks had no direct test. A new `manage-maintenance.use-case.spec.ts` (8 tests) and two integration tests (upload without a file, the `assignedToMe` values) cover them.
- Two web tests matched text that appears both in a filter option and in a table cell; they now look inside the table.

Test cases: [docs/test-cases/m9-maintenance.md](../test-cases/m9-maintenance.md). The tests were written first and run red.

## Existing tests and code changed

- `role-definitions.spec.ts`, `users.integration.spec.ts`, `seed-database.integration.spec.ts`: the pinned grant lists include the new maintenance permissions. No check was removed.
- `manage-return.use-case.spec.ts`, `manage-transfer.use-case.spec.ts`: the repository fakes gain `isInRepair` (false), because the use cases now check it (MNT-3). New `manage-maintenance.use-case.spec.ts` covers the race guards.
- `returns` and `transfers` repositories and use cases: the MNT-3 check inside their transactions.
- `assets/documents`: shared upload and download paths for ticket documents; asset routes hide ticket documents from callers who cannot read maintenance. `AssetsModule` exports `ManageDocumentsUseCase`.
- `test/support/test-database.ts`: the two new tables in the reset list.
- Web: the asset page and My assets read maintenance requests; their tests mock the new reads and cover the new cards. `AssetDocuments` gains `basePath`, `canUpload` and `uploadKinds`.
- `scripts/e2e`: the maintenance scenario, exact audit counts for every step, and `/maintenance` in the page-status checks.

## Self-review (CG §13.2)

Validation before authorization before action in every use case; object checks in the use case (404 outside scope); stable error codes; synthetic `example.test` data only; bounded lists; one transaction per write with its audit row; strict TypeScript with no `any`, non-null `!` or suppressions in production code; design-system-only UI; tests mirror source names.

## Open items (people, not code)

Codex review (PRC-10); reviewers and `CODEOWNERS` (PRC-12); secret scanning and SAST (PRC-13); ASVS level (SEC-10); deployment target (SEC-11); the upload scanner, which blocks downloading service reports as it does M3 documents (SEC-12).
