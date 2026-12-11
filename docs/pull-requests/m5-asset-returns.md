# PR package — M5 Asset returns

Branch `feature/asset-returns`, stacked on `feature/asset-allocation` (`59875fc`). Two commits: API, then web.

## Purpose and scope

Processing the return of an allocated asset, recording its condition, missing items and damage, and inspecting it before it can be used again (REQ Module 7, US-42, US-43; BR-18 to BR-21). The employee can acknowledge the return (REQ §3.5). Decisions FUN-20, SOD-3 and RET-1 to RET-5.

Out of scope: maintenance work orders for assets sent to maintenance (Week 3), notifications (Week 4), and approval of returns by a Department Manager (not required).

## Acceptance criteria

- `POST /api/v1/returns` returns an `active` assignment (BR-18). The assignment becomes `returned` and the asset Pending inspection, so it cannot be allocated (BR-19). One return per assignment, also under concurrency.
- The return date is not in the future in the organization's time zone and not before the allocation date (RET-2). Condition at return is required; missing items, damage and remarks are optional (BR-21).
- `POST /returns/:id/inspect` sets the outcome `available`, `maintenance` or `lost`, which becomes the asset's status, with the inspected condition (BR-20). A lost asset needs notes. A return is inspected once.
- The person who processed the return may inspect it (FUN-20); nobody processes or inspects the return of an asset they held (SOD-3, RET-4).
- The returning employee may acknowledge once; it never blocks inspection (RET-3).
- Reads follow the assignment scopes; outside the scope the answer is 404 and `authz.denied` is logged. `GET /me/returns` gives the caller's own.
- After a return the employee can be deactivated again (FUN-21 counts open assignments only).
- Web: a Return card on an active allocation record, `/returns` with a status filter (the inspection queue), the return record with the inspection form and Acknowledge button, and a My returns card on My assets.

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** high. **Security-sensitive:** two new permissions and grants for all five roles.
- **Threat model:** T45–T48 and T85–T89 in [module-03-assets-threat-model.md](../security/module-03-assets-threat-model.md). **ASVS:** §1a rows V8 and V16 in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids are still for Security (SEC-10).
- **New permissions and grants** (RET-5), pinned by `role-definitions.spec.ts`: `returns.manage` for Super Admin and Asset Manager; `returns.acknowledge` for all five roles. Reads reuse the assignment permissions; no new read permission.
- **No client-controlled authorization:** status, processor and inspection fields are never accepted; unknown fields are refused.
- **Audit rows** carry ids, statuses and the outcome only, never the free-text notes (T89).

## Database

Migration `20261211230000_add_asset_returns`: enums `return_status` and `inspection_outcome`; table `asset_returns` with three foreign keys, `uq_asset_returns_assignment_id`, two named checks (inspection fields together and tied to completion, lost needs notes; non-blank text) and four indexes. Recovery: restore the pre-migration backup, or drop the table and enums after inspecting every Pending inspection asset.

## Dependencies

None added.

## Evidence (2026-12-11, local)

| Layer                             | Command                                                      | Result                                                                                                                    |
| --------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Format, lint, typecheck           | `npm run format:check`, `npm run lint`, `npm run typecheck`  | clean                                                                                                                     |
| Build                             | `npm run build`                                              | pass                                                                                                                      |
| 1–4 Database, unit, API, security | `npm run test:coverage --workspace @it-asset-management/api` | 1,186 / 1,186                                                                                                             |
| 5 Frontend                        | `npm test` (web)                                             | 238 / 238                                                                                                                 |
| CI scripts                        | `node --test scripts/ci/instruction-files.test.mjs`          | 24 / 24                                                                                                                   |
| 6 E2E                             | `npm run e2e`                                                | 166 / 166, including return, refused re-allocation, acknowledgement, refused Employee inspection, inspection to Available |
| 7 Regression                      | all earlier suites and e2e checks in the runs above          | pass                                                                                                                      |
| 8 Coverage                        | same as layers 1–4                                           | API 99.4% lines, 96.2% branches; `src/returns` 100% / 97.1%                                                               |
| Audit                             | `npm audit --omit=dev`                                       | 0 vulnerabilities                                                                                                         |

Test cases: [docs/test-cases/m5-asset-returns.md](../test-cases/m5-asset-returns.md). The tests were written first and run red.

## Existing tests changed

`users.integration.spec.ts` and `seed-database.integration.spec.ts`: their pinned grant lists now include the two new permissions (RET-5). No check was removed.

## Failures found and fixed during the gate

1. Integration: my test helper had the Asset Manager allocate an asset to themselves, which SOD-1 correctly refuses; the Super Admin now makes that allocation.
2. Unit: the lost-without-notes check threw before a promise existed, so callers got a thrown error instead of a rejection. The check now runs first inside the transaction, still before any database read.
3. Web: three new tests used assertion helpers the project does not install; they now use the existing style.
4. Coverage showed reading an unknown return id untested; a test was added.
5. The first coverage run reported every folder floor as "not found", including the older ones; it was launched with a lower-case drive letter. Rerun from the API folder with `C:`, every floor was found and passed. No threshold was changed.

## Unexpected files

None.

## Open items (human)

PRC-10 (Codex review), PRC-12 (reviewers and `CODEOWNERS`), PRC-13 (secret scanning and SAST), SEC-10 (ASVS level), SEC-11 (deployment target). SEC-12 still blocks the M3 merge beneath this branch.

## Self-review (CG §13.2)

Layering kept, with Prisma only in the repository. Input is validated, then the permission and the object (scope, SOD-3, the returning employee) are checked, then the change runs as conditional updates in one serializable transaction with its lifecycle event and audit row. Lists are paged. Audit rows carry ids and statuses only. Errors carry a stable code and trace id; out-of-scope reads are 404 and logged. No secrets or personal data, no `any`, `!`, `@ts-ignore` or `eslint-disable`. No weakened tests or rules. Forms have labelled fields and the lost-without-notes error is shown at the field.
