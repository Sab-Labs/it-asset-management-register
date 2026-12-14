# PR package — M7 Asset transfers

Branch `feature/asset-transfers`, stacked on `docs/week-2-close` (`71464a9`). Two commits: API, then web.

## Purpose and scope

Moving an asset to another employee, department or location, with full history (REQ Module 8, US-44, US-45; BR-22 to BR-24). Decisions TRF-1 and TRF-2.

Out of scope: maintenance, warranty and retirement (M8–M10), notifications (M12).

## Acceptance criteria

- `POST /api/v1/transfers` takes `kind` and exactly the matching target. Department and location transfers complete at once and move the asset; an asset someone holds changes department only by an employee transfer (TRF-1, `TRANSFER_FOLLOWS_HOLDER`).
- An employee transfer needs an active (held) assignment. It waits for the receiving Department Manager's approval when approval is on and the department changes (`NO_APPROVER` if there is nobody to approve), then for the receiver's acknowledgement.
- **Hand-over on acknowledgement (TRF-2):** the holder keeps the asset until the receiver acknowledges. Then, in one serializable transaction, the old assignment becomes `transferred`, the receiver's assignment is created active, the asset takes the receiver's department, and a lifecycle event and audit row are written. Reject or cancel changes nothing.
- One pending transfer per asset, enforced by a partial unique index; a return of an asset with a pending transfer is refused (`TRANSFER_PENDING`).
- Separation of duties: nobody transfers an asset to themselves (SOD-1, `SELF_TRANSFER`) or approves a transfer to themselves (SOD-2, `SELF_APPROVAL`). Approval only for the receiving department; acknowledgement only by the receiver; otherwise 404 and `authz.denied` is logged.
- Reads: all, department (from or to) or own (sender or receiver); outside the scope 404.
- Web: a Transfer card and a Transfers history card on the asset page, `/transfers` with status and kind filters (the approval queue), the transfer record with its workflow buttons, an Incoming transfers card on My assets, and a Transfers link for its readers.

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** high. **Security-sensitive:** four new permissions and new grants for four roles, and a changed rule in the returns use case.
- **Threat model:** T90–T96 in [module-04-lifecycle-threat-model.md](../security/module-04-lifecycle-threat-model.md). **ASVS:** §1b rows V2, V8 and V16 in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids are still for Security (SEC-10).
- **New permissions and grants,** pinned by `role-definitions.spec.ts`: Super Admin all four; Asset Manager `transfers.read` and `transfers.manage`; IT Support `transfers.read`; Department Manager `transfers.read.department` and `transfers.approve`. Acknowledgement reuses `assignments.acknowledge`.
- **No client-controlled authorization:** status, requester, decision and completion fields are never accepted; unknown fields are refused.
- **Audit rows** carry ids, kind and statuses only, never the reason text (T96).

## Database

Migration `20261214100000_add_asset_transfers`: enums `transfer_kind` and `transfer_status`; `transferred` added to `assignment_status`, and `ck_asset_assignments_acknowledgement` recreated to allow it; table `asset_transfers` with foreign keys, `uq_asset_transfers_to_assignment_id`, partial unique `uq_asset_transfers_open_asset`, five named checks and indexes. Recovery: restore the pre-migration backup. An enum value cannot be dropped in place, so a rollback without the backup needs a new type and a column swap after closing every open transfer.

## Dependencies

None added.

## Evidence (2026-12-14, local)

| Layer                             | Command                                                      | Result                                                                                                                                                                                                     |
| --------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format, lint, typecheck           | `npm run format:check`, `npm run lint`, `npm run typecheck`  | clean                                                                                                                                                                                                      |
| Build                             | `npm run build`                                              | pass                                                                                                                                                                                                       |
| 1–4 Database, unit, API, security | `npm run test:coverage --workspace @it-asset-management/api` | 1,272 / 1,272                                                                                                                                                                                              |
| 5 Frontend                        | `npm test` (web, with coverage)                              | 255 / 255; web 96.3% lines, 87.1% branches                                                                                                                                                                 |
| CI scripts                        | `node --test scripts/ci/instruction-files.test.mjs`          | 24 / 24                                                                                                                                                                                                    |
| 6 E2E                             | `npm run e2e`                                                | 177 / 177, including the location move, the refused department move of a held asset, hand-over on acknowledgement, the refused second transfer, the sender refused as acknowledger, and exact audit counts |
| 7 Regression                      | all earlier suites and e2e checks in the runs above          | pass                                                                                                                                                                                                       |
| 8 Coverage                        | same as layers 1–4                                           | API 99.4% lines, 96.4% branches; `src/transfers` 98.6% / 95.7%, `src/transfers/use-cases` 99.2% / 98.7%, against a new 90% floor                                                                           |
| Audit                             | `npm audit --omit=dev`                                       | 0 vulnerabilities                                                                                                                                                                                          |

**Failures found and fixed:** the first e2e run failed 3 of 177 checks, all in the new e2e script: it read the employee department as `departmentId` (the API returns a `department` object), and its second-transfer check used the location the asset was already at, which the app correctly refused with `SAME_LOCATION` first. Fixed in the script; the rerun passed 177 / 177. Lint during development also caught three findings in the new code (a void expression in a test, async closures without await, a possibly-null template value), fixed before the gate.

Test cases: [docs/test-cases/m7-asset-transfers.md](../test-cases/m7-asset-transfers.md). The tests were written first and run red.

## Existing tests changed

- `users.integration.spec.ts` and `role-definitions.spec.ts`: the pinned grant lists include the new permissions. No check was removed.
- `manage-return.use-case.spec.ts`: its fake repository gained `hasOpenTransfer` (returns false), for the new `TRANSFER_PENDING` rule.
- `scripts/e2e/run.mjs`: the allocation audit check now expects two allocations, because the transfer scenario allocates the monitor again.

## Self-review (CG §13.2)

Validation before authorization before action in every use case; object-level checks in the use case; no raw SQL outside the migration; errors carry stable codes; no secrets or personal data in tests (synthetic `example.test` values only); bounded lists (page size cap); one transaction per state change with its audit row; strict TypeScript with no `any`, non-null `!` or suppressions; design-system-only UI; tests mirror source names.

## Open items (people, not code)

Codex review (PRC-10); reviewers and `CODEOWNERS` (PRC-12); secret scanning and SAST (PRC-13); ASVS level (SEC-10); deployment target (SEC-11).
