# PR package — M4 Asset allocation

Branch `feature/asset-allocation`, stacked on `feature/asset-documents` (`242e617`). Two commits: API, then web.

## Purpose and scope

Allocating assets to employees, with optional Department Manager approval and employee acknowledgement (REQ Module 6), the employee's own assets and an employee's assignment history (REQ Module 5, §3.5), and the rule that an employee holding assets cannot be deactivated (FUN-21). Decisions FUN-12, FUN-13, FUN-21, SOD-1, SOD-2, AST-3 and ALC-1 to ALC-6.

Out of scope: returns and inspection (M5, which sets `returned`), transfers (Week 3), and a separate printable handover document page; the record page prints through the browser.

## Acceptance criteria

- `POST /api/v1/assignments` allocates an Available asset in an active category to an active employee. The asset becomes Reserved. With approval on, the assignment starts `pending_approval`; otherwise `pending_acknowledgement`.
- Only one open assignment per asset, also under concurrency (BR-14): the database has a partial unique index, and the asset moves only by a conditional update in a serializable transaction.
- The allocation date is not in the future in the organization's time zone and not before the purchase date (ALC-2).
- A Department Manager of the assignee's department approves or rejects (ALC-3). With approval on, an employee with no department is refused (`NO_APPROVER`) rather than left unapprovable.
- The assignee acknowledges; the asset becomes Assigned (FUN-12). Rejection and cancellation need a reason and free the asset. Every step writes one lifecycle event and one audit row in the same transaction.
- Separation of duties: nobody allocates to themselves (SOD-1) or decides on an allocation made to them (SOD-2).
- Reads follow scopes: all, the caller's department, or their own. Outside the scope the answer is 404 and `authz.denied` is logged. Assets carry `currentAssignment`. A Department Manager also sees assets held by their employees (ALC-6); an employee sees the assets they hold, but not their documents (ALC-4).
- Deactivating an employee with an open assignment is refused with `EMPLOYEE_HOLDS_ASSETS` (FUN-21).
- Web: an Allocate card on the asset page, `/assignments` with a status filter, the assignment record with its actions and a Print button, `/my-assets`, and an Assets card on the employee page.

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** high. **Security-sensitive:** six new permissions, new grants for all five roles, and a change to the asset read scope.
- **Threat model:** T44–T48 and T79–T84 in [module-03-assets-threat-model.md](../security/module-03-assets-threat-model.md). **ASVS:** §1a row V8 in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids are still for Security (SEC-10).
- **New permissions and grants** (plan B.1), pinned by `role-definitions.spec.ts`:
  - `assets.read.own` and `assignments.acknowledge`: all five roles.
  - `assignments.read`: Super Admin, Asset Manager, IT Support.
  - `assignments.read.department` and `assignments.approve`: Super Admin, Department Manager.
  - `assignments.manage`: Super Admin, Asset Manager.
  - The Super Admin holds `assignments.approve` because it must hold the whole catalogue; the object check still lets it decide only for employees of its own department.
- **Scope change (ALC-6):** a Department Manager's asset scope now includes assets held by employees of its department, so its CSV export can include such assets too. The export unit tests were rewritten to test the scope mechanism.
- **No client-controlled authorization:** status, allocator and decision fields are never accepted; unknown fields are refused.

## Database

Migration `20261211210000_add_asset_assignments`: enum `assignment_status`; table `asset_assignments` with five foreign keys, four named checks (decision, cancellation, acknowledgement, non-blank text), the partial unique index `uq_asset_assignments_open_asset`, and six indexes. Recovery: restore the pre-migration backup, or drop the table and enum after moving every Reserved or Assigned asset back to Available.

## Dependencies

None added.

## Evidence (2026-12-11, local)

| Layer                             | Command                                                      | Result                                                                                       |
| --------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Format, lint, typecheck           | `npm run format:check`, `npm run lint`, `npm run typecheck`  | clean                                                                                        |
| Build                             | `npm run build`                                              | pass                                                                                         |
| 1–4 Database, unit, API, security | `npm run test:coverage --workspace @it-asset-management/api` | 1,143 / 1,143                                                                                |
| 5 Frontend                        | `npm test` (web)                                             | 229 / 229                                                                                    |
| CI scripts                        | `node --test scripts/ci/instruction-files.test.mjs`          | 24 / 24                                                                                      |
| 6 E2E                             | `npm run e2e`                                                | 158 / 158, including the `NO_APPROVER` refusal, allocate, double allocation, acknowledgement |
| 7 Regression                      | all earlier suites and e2e checks in the runs above          | pass                                                                                         |
| 8 Coverage                        | same as layers 1–4                                           | API 99.4% lines, 96.1% branches; `src/assignments` 99.2% / 95.7%, its use cases 100% / 100%  |
| Audit                             | `npm audit --omit=dev`                                       | 0 vulnerabilities                                                                            |

Test cases: [docs/test-cases/m4-asset-allocation.md](../test-cases/m4-asset-allocation.md). The tests were written first and run red.

## Existing tests changed

Each change follows an approved decision; none removes a check.

1. `role-definitions.spec.ts`: "no asset permission for the Employee until assignments exist" became "only the assets they hold" (`assets.read.own`), as AST-3 planned. New tests pin the assignment grants.
2. `asset-scope.spec.ts`: calls now pass the holder; own-scope tests added.
3. `export-assets.use-case.spec.ts`: the scope is now passed to the repository (ALC-6), so the two department tests check that the scope reaches the query instead of filtering rows in memory. The scope rule itself is tested in `asset-scope.spec.ts` and the integration suite.
4. `users.integration.spec.ts` and `seed-database.integration.spec.ts`: their pinned grant lists now include the new permissions.
5. `asset-csv.spec.ts` and the web `asset-form.test.tsx`: sample assets gained the new `assignments` / `currentAssignment` field.

## Failures found and fixed during the gate

1. Lint: an empty DTO class (acknowledge now takes no body), missing return types, and a void expression in a test.
2. Two type casts in new code were replaced with lookup maps.
3. Two web tests built error responses the wrong way.
4. The pinned grant lists in two older suites (see above).
5. Coverage showed two negative cases untested: an unknown assignment id on each step (404) and own-scope access by a user with no employee record (403). Tests added, plus unit tests for the three race guards.
6. E2E: my new scenario assumed approval was off, but the settings scenario leaves it on, so the API correctly answered `NO_APPROVER`. The scenario now checks that refusal, then turns approval off. The audit counts were updated to the run's real totals (two settings changes, two asset registrations).

## Unexpected files

None.

## Open items (human)

PRC-10 (Codex review), PRC-12 (reviewers and `CODEOWNERS`), PRC-13 (secret scanning and SAST), SEC-10 (ASVS level), SEC-11 (deployment target). SEC-12 still blocks the M3 merge beneath this branch.

## Self-review (CG §13.2)

Layering kept, with Prisma only in the repositories. Input is validated, then the permission and the object (department, assignee, SOD) are checked, then the state change runs as conditional updates in one serializable transaction with its lifecycle event and audit row. Lists are paged. Audit rows carry ids and statuses only. Errors carry a stable code and trace id; out-of-scope reads are 404 and logged. No secrets or personal data, no `any`, `!`, `@ts-ignore` or `eslint-disable`. No weakened tests or rules. Forms have labelled fields, and the reason forms are reached by keyboard.
