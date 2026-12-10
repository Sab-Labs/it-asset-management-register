# Week 1 PR Packages

One package per Week 1 PR, in merge order (`docs/merge-readiness.md` §4). Each follows SEC §12 and CG §13.3. Prepared on 2026-12-10, after the work was done. The reviewers, Codex and CI are still to act (SEC §3).

**Shared to all nine PRs:**

- **AI assistance:** `AI-assisted development: Claude`. Claude generated the code, tests and documents in every PR, as directed and reviewed by the developer. Each commit message carries the statement.
- **Evidence:** at the head of the stack (`e961abd`), all of these pass locally:
  - format, lint, typecheck, test and build;
  - API: 602 tests; coverage floors met, including 90% branches for `src/auth`, `src/users` and `src/employees`;
  - web: 117 tests, 95.6% lines and 89.4% branches;
  - `npm audit --omit=dev`: 0 findings;
  - end-to-end: 116 of 116 checks (`test-plan.md` §8).

  Per-PR local counts were not recorded at each commit. **CI must re-run every check at each PR's exact head** (SEC §15); local results are supporting evidence only.

- **Secret scanning and SAST:** not run. No tool is approved yet (PRC-13). This blocks merge.
- **Codex review:** not run (PRC-10). This blocks merge.
- **Exceptions:** none approved. The open items are in `decisions.md`.
- **Data:** synthetic only (`example.test` identities). No production data exists yet.

---

## PR 1 — `chore/project-scaffold` (`34ce1de..7dd6b7f`)

- **Summary and scope:** npm workspaces; NestJS 11 API skeleton (`/api/v1/health`); Next.js 16 web skeleton; shared lint, format and typecheck; CI workflow with SHA-pinned actions; local PostgreSQL compose file; Module 1 threat model; README; `CLAUDE.md`. No features.
- **Risk:** security-sensitive (dependencies, CI, AI instruction file).
- **Dependencies:** the initial set, pinned exactly, with install scripts disabled (`.npmrc`). Verified under DEP-01; `pg` is single-maintainer and awaits Security.
- **Unexpected-looking files:** `package-lock.json` (about 13,000 lines, generated); `CLAUDE.md` (an AI instruction file: needs code-owner review, SEC §6).
- **Migrations:** none.
- **Authorization impact:** no impact; there are no protected endpoints yet.
- **Rollback:** revert the PR.

## PR 2 — `feature/auth-schema` (`7dd6b7f..b69edc8`)

- **Summary and scope:**
  - Moves the governing documents into `docs/`.
  - Module 1 Prisma schema: users, roles, permissions, departments, employees, refresh tokens, audit logs. Named and check constraints; an append-only audit trigger.
  - Argon2id hashing; the role and permission catalogue; an idempotent seed creating the first Super Admin from environment variables.
- **Risk:** security-sensitive (authentication data, secrets in configuration, AI instruction file path change).
- **Threat model:** `docs/security/module-01-threat-model.md`.
- **Dependencies:** an `overrides` entry pinning the transitive package `effect` to 3.22.6 for GHSA-7589-6fvf-x4pw in Prisma's CLI tooling.
- **Migrations:** `20261209123257_init_auth`.
  - Forward: `prisma migrate deploy`.
  - Rollback: none needed before production; in a shared environment, restore the pre-migration backup.
- **Authorization impact:** defines the permission catalogue and role mapping; no endpoints yet.
- **Rollback:** revert the PR and drop the database (no data exists).

## PR 3 — `feature/auth-api` (`b69edc8..449db20`)

- **Summary and scope:** login, refresh, logout, change-password and `me`. JWT access token and rotating refresh token in HttpOnly SameSite=Strict cookies; refresh tokens hashed with SHA-256, with family revocation; lockout after five failures. Also a global deny-by-default guard, permissions read from the database, startup configuration validation, the error contract, request ids, security headers, an Origin check, rate limiting, same-transaction audit rows and Swagger.
- **Risk:** security-sensitive (authentication, authorization, validation, logging, dependencies). Needs Security approval (SEC §10).
- **Threat model and ASVS:** Module 1 T1–T20; `asvs-mapping.md` V3, V4, V6–V9, V11, V13, V16.
- **Dependencies added:** `@nestjs/jwt`, `@nestjs/swagger`, `@nestjs/throttler`, `class-validator`, `class-transformer` (last release 2021; awaits Security), `helmet`, `cookie-parser`.
- **Migrations:** none.
- **Authorization impact:** every endpoint now needs a session unless marked `@Public()`; permission checks are enforced.
- **Rollback:** revert the PR.
- **Residual risks:** SEC-06 R1–R3.

## PR 4 — `feature/users-api` (`449db20..8af766c`)

- **Summary and scope:** user list, read, create, update, activate and deactivate; role replacement; password reset; roles list; own profile.
  - Rules: no self-deactivation or self role change; last Super Admin protected (serializable); only a Super Admin can grant or alter Super Admin; stale edits refused; sessions ended on deactivation, role change and reset; temporary passwords expire after 72 hours.
  - Fix included: sign-in no longer moves `users.updated_at`.
- **Risk:** security-sensitive (authorization, validation).
- **Dependencies:** none added.
- **Migrations:** none.
- **Authorization impact:** new permissions `users.read`, `roles.read`, `admin.users.manage`, `admin.roles.assign`; 90% branch floor on `src/users`.
- **Rollback:** revert the PR.

## PR 5 — `feature/master-data-api` (`8af766c..1230938`)

- **Summary and scope:** departments, locations, asset categories (up to 20 custom fields) and employees: list, read, create, update and activate/deactivate; no deletes. Seeds the 15 default categories.
  - Rules: deactivation blocks; no reporting-line cycles; links to active records only; stale edits refused.
- **Risk:** security-sensitive (authorization, validation, personal data).
- **Threat model and ASVS:** `module-02-master-data-threat-model.md` T21–T30 (written after the code; recorded as a process gap in `claude-code-usage.md`).
- **Dependencies:** none added.
- **Migrations:** `20261209151403_add_master_data`, additive only.
  - Rollback: drop the new tables and columns. There is no data loss before production.
- **Authorization impact:** nine new permissions; Department Manager scoped to their own department (out of scope returns 404); new `@RequireAnyPermission()`; 90% branch floor on `src/employees`.
- **Rollback:** revert the PR and roll back the migration.

## PR 6 — `docs/project-documentation` (`1230938..de00fad`)

- **Summary and scope:** the 14 project documents in `docs/`, including the system and Module 2 threat models and the ASVS mapping. The second commit restores the placeholder home page, which the first commit had removed by mistake.
- **Risk:** security-sensitive (threat models).
- **Code changes:** none; the restore commit returns `apps/web/src/app/page.tsx` to its previous content.
- **Authorization impact:** no impact (documentation only).

## PR 7 — `feature/web-auth` (`de00fad..37f0b79`)

- **Summary and scope:** design system; sign-in; forced password change; session refresher; user list, create and detail; profile; same-origin `/api` rewrite; redirect validation (`safeReturnPath`).
- **Risk:** security-sensitive (session handling, redirects, dev dependencies, lint configuration).
- **Dependencies added (development only, DEP-03):** `vitest` 5.1.2, `@vitest/coverage-v8` 5.1.2, `@testing-library/react` 16.3.3, `@testing-library/dom` 10.4.2, `jsdom` 31.0.1.
- **Evidence:** 89 web tests, 98.7% lines and 93.9% branches at this commit (from the commit message).
- **Authorization impact:** UI hides links by permission. The API stays the authority; no server permission changes.
- **Known finding:** signed-out and unknown-record pages answer HTTP 200 (`test-plan.md` §8 note 2). Fix planned in Week 2 M0.
- **Rollback:** revert the PR.

## PR 8 — `feature/web-master-data` (`37f0b79..e961abd`)

- **Summary and scope:** list, create, edit and activate/deactivate screens for departments, locations, asset categories (custom fields editor) and employees.
- **Risk:** security-sensitive (input handling). The API remains the authority for validation and authorization.
- **Evidence:** 117 web tests, 95.6% lines and 89.4% branches.
- **Dependencies:** none added.
- **Authorization impact:** no server change.
- **Rollback:** revert the PR.

## PR 9 — `docs/week-1-test-report` (`e961abd..b2d0ab5`)

- **Summary and scope:** the test execution report and end-to-end results in `test-plan.md`; `claude-code-usage.md` entries; the Week 1 progress report in `report/`.
- **Risk:** not security-sensitive.
- **Authorization impact:** no impact.

---

## Self-review checklist (CG §13.2), applied to the stack

| #   | Item                                                      | Result                                                                        |
| --- | --------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 1   | Re-read story, criteria, design and security requirements | Done against REQ, the threat models and the test plan                         |
| 2   | Every changed file reviewed; no debug or dead code        | The developer must confirm on the final diff (SEC §11)                        |
| 3   | Naming, structure, boundaries                             | Lint and typecheck pass; no Tailwind outside the design system (checked)      |
| 4   | Formatter, lint, typecheck, tests, build                  | Pass at `e961abd`                                                             |
| 5   | Input validated, actions authorized server-side           | Strict DTOs; global guard; object checks in use cases                         |
| 6   | Ownership, RBAC, resource state                           | Covered by the users and master-data integration suites                       |
| 7   | Queries parameterized and bounded; migrations reviewed    | Prisma only; page-size caps; migrations need human review                     |
| 8   | Errors and logs leak nothing                              | Error contract tests; no bodies in logs; audit rows checked for secrets       |
| 9   | No secret or production data committed                    | Synthetic values only; `.env` ignored. **No secret scanner has run (PRC-13)** |
| 10  | Config, dependency and permission changes intentional     | Listed per PR above                                                           |
| 11  | Tests cover negative, boundary, authorization, regression | Yes; see `test-plan.md` §4–5                                                  |
| 12  | Docs and API specs updated                                | `docs/` set and Swagger                                                       |
| 13  | AI-generated code understood, verified, disclosed         | Disclosed; the developer's own review is still required                       |
| 14  | Branch current                                            | Stacked on `34ce1de`; no upstream exists yet                                  |
