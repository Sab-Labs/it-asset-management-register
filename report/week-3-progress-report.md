# IT Asset Management Register — Week 3 progress report

As of 2026-12-15

## Summary

Week 3 is complete. Transfers, warranty and AMC, maintenance, retirement, depreciation and notifications are built, tested and checked end to end. Every module passed all eight testing layers before the next one started. The production dependency audit reports 0 vulnerabilities.

- **Delivered:** six modules (M7 to M12), covering REQ Modules 8 to 13.
- **Review findings closed:** nine findings from a mid-week review (CC-01 to CC-09) were fixed before M8 continued.
- **Week 4 has not started.** As agreed, work pauses here for review.
- **Nothing has been pushed.** All work is in local commits.

## Completed work

Each module is two local commits (API, then web). Its test-case list, threat-model rows and ASVS rows were written before the code, and each has a reviewer package in `docs/pull-requests/`.

| Module                      | Scope                                                                                                                                                                                                                                                                                                   | Status    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| M7 Transfers                | Move an asset to another employee, department or location. Employee transfers need the receiving Department Manager's approval when approval is on, and the receiver's acknowledgement; the hand-over happens only then, so a rejected or cancelled transfer changes nothing                            | Committed |
| Review fixes CC-01 to CC-09 | Safe concurrent master-data edits, approval only by someone who can actually approve, consistent error responses with time limits, download audit rows with their real outcome, a readiness check, request monitoring signals, web coverage over every source file, and real 404 statuses on every page | Committed |
| M8 Warranty and AMC         | Warranty details on each asset; AMC contracts that never overlap; expiring and expired views using the reminder days from the settings                                                                                                                                                                  | Committed |
| M9 Maintenance              | Report a problem, assign a technician, start, wait for parts, resume, complete or cancel; service reports uploaded to the request; the asset goes to Maintenance while work is under way and returns to its earlier status afterwards                                                                   | Committed |
| M10 Retirement              | Retire an asset with a reason and date, and record disposal then or later; a waiting return is closed and any open repair cancelled in the same step; a retired asset is frozen; every asset shows its nine lifecycle stages                                                                            | Committed |
| M11 Depreciation            | Straight-line depreciation by full months, calculated when read; book value and yearly schedule; useful life and residual value per asset, with category defaults                                                                                                                                       | Committed |
| M12 Notifications           | Notifications for allocation, return, transfer, maintenance raised and completed, and retirement; daily warranty and AMC expiry alerts for Asset Managers; an unread count in the menu; mark one or all read                                                                                            | Committed |

Business rules enforced in the API and tested:

- An asset has at most one open transfer and at most one open maintenance request at a time.
- While an asset is being repaired, it cannot be returned or handed to another employee.
- Nobody can transfer an asset to themselves or approve a transfer made to them.
- A held asset must be returned before it can be retired. A retired asset cannot be edited, moved, allocated, repaired or given a new AMC contract; its history and documents stay readable.
- A residual value can never exceed the purchase cost, and the book value never falls below it.
- Users see only their own notifications, and notification text names the asset, never a person or free text.

## Quality and security

| Area                                                   | Automated tests                            | Coverage                                                                                         |
| ------------------------------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| API (unit, integration, database rules, real database) | 1,650 passing (1,186 at the end of Week 2) | 99.4% lines, 96.3% branches; every 90% security floor met                                        |
| Web (unit and component)                               | 565 passing (238 at the end of Week 2)     | 99.1% lines, 95.7% branches, now measured over every source file                                 |
| End-to-end, over HTTP                                  | 257 of 257 (166 at the end of Week 2)      | All roles, every Week 1 to Week 3 workflow, audit-row counts, the real HTTP status of every page |

- Format, lint, typecheck, tests and build pass. The production dependency audit reports 0 vulnerabilities.
- **One package added:** Playwright 1.65.2 (Microsoft, Apache-2.0), as a development dependency for browser tests, after checking its publisher, licence, build provenance and install scripts (decision DEP-04).
- Each module's threat model, ASVS rows and test cases were written before its code, as `SECURITY.md` requires. Threats T90 to T132, in `docs/security/module-04-lifecycle-threat-model.md`, cover the Week 3 modules.
- Tests cover positive, negative and edge cases: every role against every endpoint, records outside a user's scope, forged ids, simultaneous requests, database constraints and rollback.
- No coverage floor was lowered and no test was weakened. Where new code fell below its 90% floor (M9, M11, M12), code that could never run was removed and missing tests were added.
- Failures found during the gates were fixed and recorded in each reviewer package. None was a defect in the delivered business logic. Most were mistakes in new tests or test scripts. The others were an unread badge that screen readers announced without spaces, a web test run that hung and was rerun, and a database timeout in one test while other checks ran at the same time.

## End-to-end check

The last run passed 257 of 257 checks on a throwaway database with synthetic data. It covers everything from Weeks 1 and 2, plus transfers with approval and acknowledgement, AMC contracts, a full repair cycle, retirement with later disposal, depreciation settings and figures, and notifications. It then checks that every change wrote exactly one audit row and that reading notifications wrote none.

**Browser tests are not written yet.** Playwright was installed this week, but the end-to-end check still drives the built web app and API over HTTP, as in Weeks 1 and 2.

## Next steps

1. Team lead review of this report and the open items below.
2. Approval to start Week 4: M13 dashboard and M14 reports with the audit log viewer, then project close.
3. After all 14 modules: the Codex review, UAT for every week, and the reviews needed before merging.

## Decisions and open items

The developer approved the Week 3 decisions, all recorded in `docs/decisions.md`:

- transfers TRF-2;
- warranty WAR-1;
- maintenance MNT-1 to MNT-6;
- retirement RTR-1 to RTR-5;
- depreciation DPR-1 to DPR-4;
- notifications NOT-1 to NOT-4;
- Excel export XLS-1;
- Playwright DEP-04.

Two things were recorded but not yet done:

- `docs/test-plan.md` §4 still lists no tests for "Asset transfer" and "Warranty expiry", although M7 and M8 have them.
- The test plan's execution report (§8) and `docs/claude-code-usage.md` have not been updated for Week 3.

These items need the team lead or Security:

| Item                                                                                                                       | Needs     |
| -------------------------------------------------------------------------------------------------------------------------- | --------- |
| Virus scanner for uploads (SEC-12). Until then uploads stay quarantined; blocks merging M3 and downloading service reports | Security  |
| Codex review (PRC-10), planned after all 14 modules                                                                        | Team lead |
| Reviewers and a `CODEOWNERS` file (PRC-12)                                                                                 | Team lead |
| Secret scanning and static analysis tools in CI (PRC-13)                                                                   | Security  |
| ASVS target level and requirement ids (SEC-10)                                                                             | Security  |
| Deployment target, and where readiness and job-failure signals should alert (SEC-11)                                       | Team lead |
| UAT sign-off for Weeks 1 to 3                                                                                              | Developer |
