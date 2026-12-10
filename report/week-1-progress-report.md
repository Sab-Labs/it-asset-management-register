# IT Asset Management Register — Week 1 progress report

As of 2026-12-10

## Summary

Week 1 (Phase 1) is complete: built, tested and checked end to end. All five automated checks pass, and the production dependency audit reports 0 vulnerabilities.

- **API:** sign-in and sessions, user and role management, and master data (departments, locations, asset categories, employees).
- **Web:** sign-in, forced password change, user management, profile, and screens for all four master-data types.
- **Documentation:** 14 project documents in `docs/`, including the architecture and ER diagrams, the RBAC matrix and two threat models.
- **Phase 2 (Week 2) has not started**, and nothing has been pushed; all work is in local commits.

## Completed work

Work is delivered as one local branch and commit per slice, each passing all checks before it was committed.

| Slice                     | Scope                                                                                                                                                                                                     | Status    |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| S1 Authentication API     | Sign-in with JWT in HttpOnly cookies, refresh-token rotation, logout, password change, lockout after repeated failures, rate limiting                                                                     | Committed |
| S2 Users API              | Create, edit, activate and deactivate users; assign roles; admin password reset; self-service profile; last Super Admin protection                                                                        | Committed |
| S3 Master data API        | Departments, locations, asset categories (with up to 20 custom fields) and employees; deactivation rules; Department Manager scoping                                                                      | Committed |
| Documentation             | Requirements, input-output, architecture, database design, UI design, API contract, RBAC matrix, user stories, test plan, decisions, Claude Code usage log, system and module threat models, ASVS mapping | Committed |
| S4 Web: sign-in and users | Design system, sign-in, forced password change, user list and detail, profile                                                                                                                             | Committed |
| S5 Web: master data       | List, create, edit and activate/deactivate screens for all four master-data types                                                                                                                         | Committed |

Two defects were found and fixed during the work:

- A user signing in updated their record's timestamp, so an administrator's next edit to that user was wrongly refused as out of date.
- A request body over the size limit returned a 500 error instead of 413.

## Quality and security

Both applications are above the required coverage floor of 80% lines and 70% branches.

| Area                                        | Automated tests | Line coverage                                                          | Branch coverage |
| ------------------------------------------- | --------------- | ---------------------------------------------------------------------- | --------------- |
| API (unit and integration, real PostgreSQL) | 602 passing     | Above floor; 90% branch floor met for authentication and authorization | Above floor     |
| Web (unit and component)                    | 117 passing     | 95.6%                                                                  | 89.4%           |

- Format, lint, typecheck, tests and build all pass. The production dependency audit reports 0 vulnerabilities.
- Tests cover negative, authorization and boundary cases, including access by each role and refused actions.
- One API integration test failed once in a full run and then passed in three later runs. Its cause is not yet known; it is recorded as an open item.
- Security controls: deny-by-default permissions, object-level checks in use cases, audit rows written in the same transaction, a stable error contract with a trace id and no internal detail.
- Process gap: the threat models for master data and the web tier were written after the code, not before as `SECURITY.md` requires. Both are now in place.

## End-to-end check

The end-to-end check passed 116 of 116 checks. Browser automation is unavailable, so a script drove the built web app and API over HTTP, on a throwaway database with a synthetic admin; development data and real settings were not touched.

- Sign-in, forced password change, weak and old passwords refused, and requests from a foreign origin refused.
- One user per role: navigation and API access (200 or 403) match each role's permissions, and write attempts without permission return 403.
- Master data: create, edit, deactivate, and every expected refusal (duplicate code, stale edit, reporting cycle, department with employees, head of department).
- A Department Manager sees only their own department's employees.
- A user deactivated while signed in is refused on their next request.
- Audit rows: one per change, failed sign-ins recorded, no passwords stored.

Results are recorded in `docs/test-plan.md` §8.

One finding is recorded as an open item: pages a signed-out user opens return HTTP 200, with the redirect to sign-in delivered in the page payload; unknown records are handled the same way. The browser shows the right result once JavaScript runs.

## Next steps

1. Team lead review of this report and the open items below.
2. Phase 2 (Week 2) starts only after approval.

## Decisions and open items

One deviation from the approved plan needs the team lead's awareness, and seven items need the team lead or Security. All are recorded in `docs/decisions.md`.

**Deviation (approved by the developer, recorded as ARC-06):** the web forms use shadcn-style components on native HTML, with browser checks and API validation, instead of zod, react-hook-form and Radix. Those packages are single-maintainer or were released only 1–2 days before install, which `SECURITY.md` asks us to treat with care. The API remains the authority for validation.

| Item                                                                                                                            | Needs     |
| ------------------------------------------------------------------------------------------------------------------------------- | --------- |
| ASVS requirement-level ids and target level (Level 2 proposed)                                                                  | Security  |
| Codex review ruling                                                                                                             | Team lead |
| `CODEOWNERS` file (needs GitHub usernames)                                                                                      | Team lead |
| Secret scanning and static analysis in CI                                                                                       | Security  |
| Deployment target                                                                                                               | Team lead |
| Review of dependencies `pg`, `class-transformer` and `@types/cookie-parser`, and 19 moderate findings in development-only tools | Security  |
| Open requirement questions D1–D32, marked proposed until approved                                                               | Team lead |

Accepted residual risks, documented in the threat model: a copied access token stays valid for up to 15 minutes after logout; rate limits apply per server instance; the common-password list is short.
