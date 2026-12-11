# PR package — M1 Organization settings

Branch `feature/organization-settings`, stacked on `docs/readme-features` (`1e97567`). Two commits: API, then web.

## Purpose and scope

Organization-wide settings for the Super Admin (REQ Module 9 reminders, FUN-13, FUN-16; decisions SET-1, SET-2): name, currency, time zone, asset tag prefix, the allocation-approval rule and the warranty reminder days. Every role can read them; only the Super Admin can change them. Later modules read them: asset tags (M2a), allocation approval (M4) and warranty reminders (Week 3).

Out of scope: using the values anywhere else. No asset, allocation or reminder behaviour changes in this PR.

## Acceptance criteria

- `GET /api/v1/settings` returns the seven fields to every signed-in role.
- `PATCH /api/v1/settings` accepts the whole set from a Super Admin only. It is refused with `STALE_UPDATE` if someone saved first, and writes exactly one audit row naming the changed fields. Saving unchanged values writes nothing.
- Bad input is refused before any write: format errors (`VALIDATION_FAILED`), unknown currency or time zone, and repeated reminder days.
- `/settings` shows an edit form to the Super Admin and a read-only view to others. The navigation link shows only to the Super Admin.

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** medium. It adds permissions and role grants and a new write endpoint. **Security-sensitive:** authorization (two new permissions, grants to every role) and validation.
- **Threat model:** T58, T61–T65 in [module-03-assets-threat-model.md](../security/module-03-assets-threat-model.md). **ASVS:** §1a rows V2 and V16 in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids are still for Security (SEC-10).
- **Authorization impact:** `settings.read` goes to all five roles; `admin.settings.manage` goes to the Super Admin only. `role-definitions.spec.ts` pins both, and three earlier tests that pin exact grant lists now include `settings.read`.
- **Mass assignment:** unknown fields are refused, and `id` and `createdAt` are never accepted or returned.
- **Audit:** `settings.update` with `changedFields` only, never the values. A refused change logs `authz.denied` and writes no audit row.

## Database

Migration `20261211090000_add_organization_settings`: it adds the table only, with named checks and the singleton `ck_organization_settings_singleton`, and inserts the default row. Nothing is dropped.

- **Rollback:** restore the pre-migration backup, or drop the table; nothing references it yet.
- The seed restores the row if it was deleted, and never overwrites an administrator's values.

## Dependencies

None added.

## Evidence (2026-12-11, local)

| Layer                             | Command                                                      | Result                                                                      |
| --------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Format, lint, typecheck           | `npm run format:check`, `npm run lint`, `npm run typecheck`  | clean                                                                       |
| Build                             | `npm run build`                                              | pass                                                                        |
| 1–4 Database, unit, API, security | `npm test` (API)                                             | 745 / 745                                                                   |
| 5 Frontend                        | `npm test` (web)                                             | 167 / 167                                                                   |
| CI scripts                        | `npm test` (root)                                            | 24 / 24                                                                     |
| 6 E2E                             | `npm run e2e`                                                | 128 / 128, including the settings checks and "audited exactly once"         |
| 7 Regression                      | all Week 1 suites and e2e checks in the runs above           | pass                                                                        |
| 8 Coverage                        | `npm run test:coverage --workspace @it-asset-management/api` | API 99.5% lines, 95.9% branches; `src/settings` 100% / 100% (new 90% floor) |
| Audit                             | `npm audit --omit=dev`                                       | 0 vulnerabilities                                                           |

Test cases: [docs/test-cases/m1-organization-settings.md](../test-cases/m1-organization-settings.md).

## Failures found and fixed during the gate

All of these were in the new tests, not the code:

1. Lint refused `expect.any(...)`, which is typed `any`. Replaced with exact key-set and type checks, which are stricter.
2. The error-shape test expected `details` on a domain error. The contract sends `details` only for validation errors, so the test now requires exactly `code`, `message` and `traceId`.
3. Three tests pin exact grant lists; they were updated to include the approved `settings.read`.

## Unexpected files

None.

## Open items (human)

PRC-10 (Codex review), PRC-12 (reviewers and `CODEOWNERS`), PRC-13 (secret scanning and SAST), SEC-10 (ASVS level).

## Self-review (CG §13.2)

Layering kept (controller → use case → repository), and Prisma only in the repository. Input is validated, then the action is authorized, then the change is made. DTOs are classes, and responses go through `SettingsResponseDto`. Constraints are named, and timestamps are `timestamptz`. The change and its audit row share one transaction. Errors carry a stable code and trace id. No secrets or personal data, no `any`, `!`, `@ts-ignore` or `eslint-disable`. No weakened tests or rules. Tests were written first and run red. Form controls are labelled, field errors are announced, and the save button is disabled while saving.
