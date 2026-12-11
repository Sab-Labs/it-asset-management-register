# PR package — M2a Asset register

Branch `feature/asset-register`, stacked on `feature/organization-settings` (`7339c77`). Two commits: API, then web.

## Purpose and scope

The asset register (REQ Module 4; FUN-11, FUN-17, FUN-25; decisions AST-1 to AST-3). Asset Managers and Super Admins register assets with the REQ fields and the category's extra fields, edit them, and mark them lost or found with a reason. Every status change is kept as history. IT Support reads every asset; a Department Manager reads only their department's assets.

Out of scope, by plan: CSV export (M2b), documents and uploads (M3), allocation and the employee's own view (M4, AST-3), returns (M5). The category of an asset cannot change after registration (AST-1).

## Acceptance criteria

- `POST /api/v1/assets` creates an asset with a generated tag `PREFIX-CATEGORY-000001`; the prefix comes from the settings. Concurrent registrations get different tags.
- A serial number is unique, ignoring letter case (`SERIAL_TAKEN`). The cost is a decimal string with at most 2 decimals and never negative. The warranty cannot end before it starts. Extra field values must match the category's definitions.
- Status, tag, creator and id are never accepted from the client; unknown fields are refused.
- `PATCH /assets/:id/status` allows only Available ↔ Lost, with a reason; anything else is `INVALID_STATUS_TRANSITION`.
- Edits are refused with `STALE_UPDATE` if someone saved first. Each change writes exactly one audit row, in the same transaction.
- A Department Manager gets 404 for an asset outside their department, and the refusal is logged as `authz.denied`.
- The currency setting cannot change once any asset has a cost (`CURRENCY_IN_USE`).
- Web: `/assets` (filters, paging), `/assets/new` and `/assets/[id]` (details, edit, lost or found, history). The Assets link shows only to roles that can read assets.

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** medium-high. New permissions and role grants, a department-scoped read, raw SQL for the tag sequence, and a change to the settings use case. **Security-sensitive:** authorization (three new permissions, grants to four roles) and validation.
- **Threat model:** T66–T70 in [module-03-assets-threat-model.md](../security/module-03-assets-threat-model.md). **ASVS:** §1a rows V2, V8 and V16 in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids are still for Security (SEC-10).
- **Authorization impact:** `assets.read` to Super Admin, Asset Manager and IT Support; `assets.read.department` to the Department Manager; `assets.manage` to Super Admin and Asset Manager. `role-definitions.spec.ts` pins them, and the pinned Asset Manager grant list in `users.integration.spec.ts` was updated.
- **Scope:** resolved from the caller's trusted session only (`asset-scope.ts`, 100% branch coverage). A Department Manager's `departmentId` filter is overridden by their own department. A manager with no department gets 403.
- **Raw SQL:** one statement, the tag sequence upsert, uses Prisma's tagged template, so the category id is a bound parameter.
- **Audit:** `asset.create` (tag), `asset.update` (changed field names only) and `asset.status` (from and to). No values or personal data.

## Database

Migration `20261211150000_add_asset_register` adds two enums and three tables (`assets`, `asset_tag_sequences`, `asset_lifecycle_events`) with named checks, a partial case-insensitive unique index on the serial number, restrict foreign keys and indexes. Nothing is dropped.

- **Rollback:** restore the pre-migration backup, or drop the three tables and two enums in reverse order while no assets exist.
- The test database reset now also truncates the three tables.

## Dependencies

None added.

## Evidence (2026-12-11, local)

| Layer                             | Command                                                      | Result                                                                      |
| --------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Format, lint, typecheck           | `npm run format:check`, `npm run lint`, `npm run typecheck`  | clean                                                                       |
| Build                             | `npm run build`                                              | pass                                                                        |
| 1–4 Database, unit, API, security | `npm run test:coverage --workspace @it-asset-management/api` | 906 / 906                                                                   |
| 5 Frontend                        | `npm test` (web)                                             | 193 / 193                                                                   |
| CI scripts                        | `node --test scripts/ci/instruction-files.test.mjs`          | 24 / 24                                                                     |
| 6 E2E                             | `npm run e2e`                                                | 135 / 135, including register, lost and found, history and the audit counts |
| 7 Regression                      | all Week 1 and M1 suites and e2e checks in the runs above    | pass                                                                        |
| 8 Coverage                        | same as layers 1–4                                           | API 99.3% lines, 95.6% branches; `src/assets` 97.5% / 95.8% (new 90% floor) |
| Audit                             | `npm audit --omit=dev`                                       | 0 vulnerabilities                                                           |

Test cases: [docs/test-cases/m2a-asset-register.md](../test-cases/m2a-asset-register.md). The tests were written first and run red.

## Failures found and fixed during the gate

1. One integration test used a value before its setup ran, and one named a database column wrongly. Test fixes only.
2. Reads first used `@RequirePermissions` with two codes, which requires both; switched to `@RequireAnyPermission`, matching the design.
3. Lint refused matchers typed `any` and arrow shorthands that return void. Replaced with a typed `thrown()` helper and braces.
4. The generated migration repeated the settings table (the development database lacked the M1 migration); the stray lines were removed and checked.
5. Eight web form tests submitted with the default category, whose required "RAM (GB)" field made the browser's own validation block the submit. They now choose a category with no required extra fields; no assertion changed.

## Unexpected files

None.

## Open items (human)

PRC-10 (Codex review), PRC-12 (reviewers and `CODEOWNERS`), PRC-13 (secret scanning and SAST), SEC-10 (ASVS level).

## Self-review (CG §13.2)

Layering kept, with Prisma only in the repository. Input is validated, then the action and the object are authorized, then the change is made. DTOs are classes; responses go through `AssetResponseDto`. Constraints are named; money is `numeric(14,2)`; instants are `timestamptz`, dates are `date`. Each change and its audit row share one transaction. Errors carry a stable code and trace id. No secrets or personal data, no `any`, `!`, `@ts-ignore` or `eslint-disable`. No weakened tests or rules. Lists are paged with the existing cap. Form controls are labelled, field errors are announced, and buttons are disabled while saving.
