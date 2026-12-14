# Plan — Weeks 3–4: lifecycle, dashboard and reports

Status: **approved by the developer on 2026-12-14**, with Excel export built in and no package added (XLS-1).

## Scope

REQ §9 deliverables:

- **Week 3:** "complete asset lifecycle functionality": transfers, warranty and AMC, maintenance, lifecycle and retirement, depreciation, notifications (Modules 8–13).
- **Week 4:** "production-style application and final demonstration": dashboard, reports and export, testing, bug fixing, documentation, deployment (Modules 2 and 14).

Not in scope: the optional items in REQ §15, and anything listed as out of scope in `docs/requirements.md`.

## Working method (unchanged from Week 2)

Every module follows the approved Week 2 method:

1. Branch `feature/<module>`, stacked on the previous head. Local commits only; **never pushed** (standing rule, 2026-12-14).
2. Threat-model rows and ASVS rows before code.
3. Test-case list in eight layers (database, unit, API, security, frontend, e2e, regression, coverage) with positive, negative and edge cases, then failing tests.
4. Migration → repository → use case → controller → web.
5. Gate: format, lint, typecheck, test, build; coverage floors (80% lines, 70% branches, 90% branches for security-critical folders, each new folder added to the Jest thresholds); `npm audit --omit=dev`; `npm run e2e` (your consent asked before each database reset); full regression.
6. Failures fixed in scope and recorded; stop and ask only for a change of scope, security design, requirement or dependency.
7. Docs (database design, API contract, RBAC matrix, user stories), reviewer package in `docs/pull-requests/`, two commits (API, web), module report.

No pause between modules inside a week. **One pause after Week 3** for the Week 3 report, then Week 4 continues unless you stop it.

## Week 3 modules

### M7 — Transfers (Module 8; FUN-19, FUN-21)

- **Table `asset_transfers`:** asset, kind (`employee`, `department`, `location`), from and to employee, department and location, transfer date, reason (required), status (`pending_approval`, `pending_acknowledgement`, `completed`, `rejected`, `cancelled`), approver, acknowledgement time, created by. Previous ownership is kept in the row and in the closed assignment.
- **Employee transfer:** closes the current assignment as `transferred` and opens a new one for the receiver in the same transaction. The asset is Reserved until the receiver acknowledges, then Assigned (same as FUN-12). The asset's department follows the new holder (FUN-19).
- **Department or location transfer:** for an asset not held by anyone, changes its department or location. A held asset's department cannot be changed directly, because it follows the holder (`TRANSFER_FOLLOWS_HOLDER`).
- **Approval:** when the approval setting is on, an employee transfer into another department needs the receiving Department Manager's approval (REQ §3.4).
- **Rules:** no transfer to yourself (extends SOD-1); no approving a transfer to yourself (extends SOD-2); receiver must be an active employee; one open transfer per asset (partial unique index); concurrent transfers → one wins, the other 409.
- **Permissions:** `transfers.manage` (SA, AM); `transfers.read` (SA, AM, IT); `transfers.read.department` (DM); `transfers.approve` (DM). Receivers acknowledge with the existing `assignments.acknowledge`.
- **Web:** transfer dialog on the asset page, `/transfers` list with filters, approval and acknowledgement actions, transfer history card on the asset page.

### M8 — Warranty and AMC (Module 9)

- **Warranty:** stays on the asset (start and end dates already exist). Adds warranty provider and reference columns to `assets`.
- **Table `asset_amc_contracts`:** vendor, contract reference, start and end dates, cost (`numeric(14,2)`), notes, created by; history kept, one contract may not overlap another for the same asset (exclusion check in the use case and a database check on dates).
- **Expiry views:** `GET /warranties/expiring` and `GET /amc/expiring`, with states "expires within N days" and "expired", using the organization time zone and the reminder days from settings (SET-1).
- **Permissions:** `warranty.manage` (SA, AM); read follows the asset's read scope (IT reads all, REQ §3.3).
- **Web:** warranty and AMC card on the asset page, `/warranty` page with "expiring soon", "expired" and "AMC renewals due" tabs.

### M9 — Maintenance and repair (Module 10; FUN-18)

- **Table `asset_maintenance`:** asset, issue description, priority (`low`, `medium`, `high`, `critical`), status (Open, Assigned, In Progress, Pending Parts, Completed, Cancelled), assigned IT Support user, service provider, repair cost, start and completion dates, resolution notes, raised by.
- **State machine:** Open → Assigned → In Progress ⇄ Pending Parts → Completed; Cancelled from any state before Completed. Every change is recorded as history.
- **Asset status (FUN-18):** moves to Maintenance when work starts; the assignment stays open. On completion it returns to the status it had before (Assigned or Available). Retired or lost assets cannot get a request.
- **Service reports and invoices:** reuse the M3 document store with a link to the maintenance record; still quarantined until SEC-12.
- **Who does what (REQ §3.3, §3.5):** an Employee raises a request for an asset they hold; AM and SA raise for any asset and assign it to an IT Support user; IT Support updates only requests assigned to them ("Tkt" in the RBAC matrix), and can update the asset's condition.
- **Permissions:** `maintenance.request` (all roles; Employee and DM limited to held assets), `maintenance.manage` (SA, AM), `maintenance.work` (IT, own tickets), `maintenance.read`, `maintenance.read.department`.
- **Web:** "Report a problem" on My assets and the asset page, `/maintenance` queue with filters, ticket page with status actions, maintenance history card on the asset page.

### M10 — Lifecycle and retirement (Module 11; FUN-22)

- **Table `asset_retirements`:** reason, retirement date, disposal method, disposal date, disposal value (`numeric(14,2)`), notes, retired by. One per asset.
- **Rules:** retire only from Available, Pending Inspection, Maintenance (closes open tickets as Cancelled) or Lost; not reversible; a retired asset cannot be allocated, transferred, maintained or edited, but all history stays readable.
- **Lifecycle stage:** derived from status and history for the nine REQ stages, shown as a timeline on the asset page. No new stage table.
- **Permissions:** `assets.retire` (SA, AM).

### M11 — Depreciation (Module 12; FUN-14)

- **Fields:** useful life (years) and residual value on the asset; category defaults for useful life and residual percentage, applied when an asset is registered.
- **Calculation:** straight-line, starting at the purchase date, prorated by full months; never below residual value; stops at retirement. A pure, fully unit-tested function (first month, mid-year, last year, fully depreciated, zero cost, residual equal to cost, leap years).
- **Not stored:** depreciation is calculated on read, so it can never go stale. The REQ's `asset_depreciation` table is replaced by the asset and category fields; this is a deviation recorded in `decisions.md` if approved.
- **Permissions:** `depreciation.read` and `depreciation.manage` (SA, AM).
- **Web:** depreciation card on the asset page (annual, accumulated, book value, schedule by year); defaults on the category form.

### M12 — Notifications (Module 13; FUN-23)

- **Table `notifications`:** recipient user, type, short title and text (no personal data beyond names already visible to the recipient), linked record, read time, created time, a unique de-duplication key.
- **Events:** allocation, return, transfer, maintenance created and completed, retirement — created in the same transaction as the event. Recipients per FUN-23: the affected employee, Asset Managers, and the Department Manager of the employee's department.
- **Warranty and AMC expiry:** a daily job at a fixed hour in the organization time zone, creating one notification per asset, contract and reminder interval; safe to run twice (the unique key). It runs inside the API process; with several API instances the unique key still prevents duplicates.
- **Email:** simulated only, as REQ allows: not built.
- **API:** list own notifications (read and unread filter, paged), unread count, mark one or all read. A user only ever sees their own notifications.
- **Web:** bell with unread count in the top bar, `/notifications` page.

## Week 4 modules

### M13 — Dashboard (Module 2)

- `GET /dashboard`: the 11 REQ metrics, scoped to the caller's role (SA and AM organization-wide, IT the maintenance view, DM their department, Employee their own assets).
- Charts: category, department, status, monthly procurement (last 12 months), warranty expiry. Drawn as simple SVG bar and donut charts in the design system, with a table alternative for screen readers. No chart library.

### M14 — Reports and export (Module 14), and the audit log viewer (REQ §3.1)

- The 14 REQ reports, each with date range, category, department, location and status filters where they apply, a print-friendly view, and CSV and Excel export.
- Scope: SA and AM all reports; DM their department's reports; IT the maintenance report (RBAC matrix). Each export is audited and capped at 5,000 rows, like the asset export (EXP-1).
- Formula-cell protection in both CSV and Excel.
- **Audit log viewer** for the Super Admin: filtered, paged, read-only. REQ §3.1 requires it and it is not yet built.

### M15 — Close the project

- Full `npm run e2e` across every module; final regression and coverage.
- UAT scripts for Weeks 2–4, alongside the Week 1 script.
- Codex review package for you: the review prompt built from SEC §13, and the base and head commits for every module.
- Deployment documentation, blocked on the deployment target (SEC-11).
- Final report in `report/`.

## Decisions this plan asks you to approve

- **WAR-1:** warranty stays on the asset (with new provider and reference columns); AMC gets its own table.
- **DEP-1:** depreciation is calculated on read, not stored; category defaults for useful life and residual percentage.
- **TRF-1:** a held asset's department changes only through an employee transfer (it follows the holder).
- **MNT-1:** IT Support updates only the maintenance requests assigned to them; Employees raise requests only for assets they hold.
- **NOT-1:** the expiry job runs inside the API once a day, safe to repeat.
- **Excel export** (see question).
- **New permissions** listed in each module, granted to the roles shown. This is security-sensitive.

## Still needed from humans

Unchanged: PRC-10 (Codex), PRC-12 (reviewers, `CODEOWNERS`), PRC-13 (secret scanning, SAST), SEC-10 (ASVS level), SEC-11 (deployment target), SEC-12 (upload scanner), and UAT sign-off.
