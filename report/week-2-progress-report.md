# IT Asset Management Register — Week 2 progress report

As of 2026-12-14

## Summary

Week 2 (Phase 2) is complete: the asset register and the assignment workflows are built, tested and checked end to end. Every module passed all eight testing layers before the next one started. The production dependency audit reports 0 vulnerabilities.

- **Delivered:** organization settings, the asset register with CSV export, asset documents, allocation (with optional manager approval and employee acknowledgement), the employee's own asset views, and returns with inspection.
- **Week 1 follow-ups closed first:** an intermittent test failure was traced to a real defect and fixed; unknown records now return HTTP 404.
- **Week 3 has not started.** The Weeks 3–4 plan is waiting for approval.
- **Nothing has been pushed.** All work is in local commits.

## Completed work

Each module is two local commits (API, then web), with its test-case list and threat-model rows written before the code, and a reviewer package in `docs/pull-requests/`.

| Module                   | Scope                                                                                                                                                                    | Status    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| M0 Readiness             | Week 2 decisions, assets threat model, ASVS rows, Week 1 reviewer packages, `npm run e2e` runner, Week 1 fixes                                                           | Committed |
| M1 Organization settings | Name, currency, time zone, asset tag prefix, allocation approval setting, warranty reminder days; only the Super Admin can change them                                   | Committed |
| M2a Asset register       | Register, edit, view and search assets; generated tags (`AST-MONITOR-000001`); category custom fields; lost and found with a reason; full status history                 | Committed |
| M2b Asset export         | CSV export of the filtered list, with a column choice, spreadsheet-formula protection, a 5,000-row limit and an audit row                                                | Committed |
| M3 Asset documents       | Upload, list and remove invoices, warranty cards and photos; file type checked by content; every upload quarantined until a virus scanner is chosen                      | Committed |
| M4 Allocation            | Allocate to an employee, optional Department Manager approval, employee acknowledgement, cancel, printable allocation record, "My assets", assets on the employee page   | Committed |
| M5 Returns               | Process a return (date, condition, missing items, damage), inspection that sets the asset's next status, employee acknowledgement, returns list with an inspection queue | Committed |
| M6 Close Week 2          | Closing end-to-end run, test plan and usage log updated, this report                                                                                                     | Committed |

Business rules enforced in the API and tested:

- An asset can be held by only one person at a time; two allocations at the same moment cannot both succeed.
- Nobody can allocate an asset to themselves, approve an allocation made to them, or process or inspect their own return.
- An employee who still holds assets cannot be deactivated.
- A returned asset cannot be allocated again until it has been inspected.
- Each role sees only what it should: an Employee sees their own assets, a Department Manager sees their department's.

One defect was found in Week 1 code and fixed: two administrators deactivating each other at the same moment sometimes got a server error instead of a clear refusal.

## Quality and security

| Area                                                   | Automated tests | Coverage                                                      |
| ------------------------------------------------------ | --------------- | ------------------------------------------------------------- |
| API (unit, integration, database rules, real database) | 1,186 passing   | 99.4% lines, 96.2% branches; every 90% security floor met     |
| Web (unit and component)                               | 238 passing     | Above the 80% line and 70% branch floors                      |
| End-to-end, over HTTP                                  | 166 of 166      | All roles, every Week 1 and Week 2 workflow, audit-row counts |

- Format, lint, typecheck, tests and build pass. The production dependency audit reports 0 vulnerabilities. No packages were added in Week 2.
- Each module's threat model and test cases were written before its code, as `SECURITY.md` requires.
- Tests cover positive, negative and edge cases: every role against every endpoint, records outside a user's scope, forged ids, concurrent requests, database constraints and rollback.
- Failures found during the gates were fixed and recorded; none needed a change of scope or design. Most were mistakes in new tests; the details are in each module's reviewer package and in `docs/claude-code-usage.md`.

## End-to-end check

The closing run passed 166 of 166 checks on a throwaway database with synthetic data. It covers sign-in, each role's access, master data, settings, registering assets, documents, allocation with and without approval, acknowledgement, returns and inspection, and finally checks that every change wrote exactly one audit row and none contains a password.

Browser automation is unavailable, so the check drives the built web app and API over HTTP. Results are recorded in `docs/test-plan.md` §8.

## Next steps

1. Team lead review of this report and the open items below.
2. Approval of the Weeks 3–4 plan (Modules 8–14: transfers, warranty and AMC, maintenance, lifecycle and retirement, depreciation, notifications, dashboard and reports).
3. After all 14 modules: the Codex review, Week 1 and later UAT, and the reviews needed before merging.

## Decisions and open items

The developer approved the Week 2 decisions (FUN-10 to FUN-26, separation of duties SOD-1 to SOD-3, and the module decisions SET, ALC and RET), all recorded in `docs/decisions.md`. These items need the team lead or Security:

| Item                                                                                       | Needs     |
| ------------------------------------------------------------------------------------------ | --------- |
| Virus scanner for uploads (SEC-12). Until then uploads stay quarantined; blocks merging M3 | Security  |
| Codex review (PRC-10), planned after all 14 modules                                        | Team lead |
| Reviewers and a `CODEOWNERS` file (PRC-12)                                                 | Team lead |
| Secret scanning and static analysis tools in CI (PRC-13)                                   | Security  |
| ASVS target level and requirement ids (SEC-10)                                             | Security  |
| Deployment target (SEC-11)                                                                 | Team lead |
| UAT sign-off for Week 1 and Week 2                                                         | Developer |
