# User Stories

Stage 05 of `CODING_GUIDELINES.md` §2. Stories cover all 14 modules of REQ §4. Week 1 stories have Given/When/Then acceptance criteria and point at the tests that prove them; later stories carry the acceptance criteria to refine when the module is designed.

Roles: **SA** Super Admin, **AM** Asset Manager, **IT** IT Support, **DM** Department Manager, **EMP** Employee. Rules (`BR-xx`) are in `requirements.md` §5; decisions (`FUN-xx`) in `decisions.md`.

**Priority:** P0 foundation, P1 master data, P2 register, P3 core workflows, P4 extended workflows, P5 insight.

**Status:** Built (API and tests), Web (screen in Week 1), Planned.

## Module 1: Authentication and user management

| Id    | Story                                                                                                                                | Priority | Status     |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------ | -------- | ---------- |
| US-01 | As any user, I want to sign in with my email and password, so that I can use the register.                                           | P0       | Built, Web |
| US-02 | As any user, I want to sign out, so that nobody else can use my session.                                                             | P0       | Built, Web |
| US-03 | As any user, I want to change my password, so that I control my credentials.                                                         | P0       | Built, Web |
| US-04 | As a user given a temporary password, I must choose my own before doing anything else, so that the administrator no longer knows it. | P0       | Built, Web |
| US-05 | As SA, I want to create a user with roles and a temporary password, so that a colleague can sign in.                                 | P0       | Built, Web |
| US-06 | As SA, I want to deactivate and reactivate a user, so that leavers lose access at once.                                              | P0       | Built, Web |
| US-07 | As SA, I want to change a user's roles, so that their access matches their job.                                                      | P0       | Built, Web |
| US-08 | As SA, I want to reset a user's password, so that they can recover a lost one.                                                       | P0       | Built, Web |
| US-09 | As SA or AM, I want to search and filter users, so that I can find an account.                                                       | P0       | Built, Web |
| US-10 | As any user, I want to see my profile and update my contact number.                                                                  | P1       | Built, Web |
| US-11 | As any user, I see only the pages and actions my role allows.                                                                        | P0       | Built, Web |

**Acceptance criteria (Week 1):**

- **US-01**
  - _Given_ an active account, _when_ the correct email and password are submitted, _then_ the user is signed in with `HttpOnly` cookies and sees the dashboard.
  - _Given_ a wrong password, unknown email, locked or inactive account, _when_ signing in, _then_ the same generic message appears.
  - _Given_ five failed attempts, _then_ the account is locked for 15 minutes.

  Tests: `apps/api/test/auth.integration.spec.ts`.

- **US-03, US-04**
  - _Given_ a new password shorter than 12 characters, common, or equal to the current one, _then_ it is refused with a reason.
  - _Given_ a pending change, _when_ calling any API except me, change-password and logout, _then_ `403 PASSWORD_CHANGE_REQUIRED`.
  - _Given_ a pending change, the web app shows only the change-password screen.
  - _When_ the password changes, _then_ other sessions end.
- **US-05**
  - _Given_ an email already in use, _then_ `409 EMAIL_TAKEN`.
  - _Given_ a role that does not exist, _then_ `400 UNKNOWN_ROLE`.
  - _Given_ a caller who is not SA, _when_ granting the Super Admin role, _then_ `403`.
  - The temporary password expires after 72 hours.
- **US-06**
  - _Given_ an active user with a session, _when_ SA deactivates them, _then_ their next request is refused.
  - SA cannot deactivate themself.
  - The last active SA cannot be deactivated, even by two SAs at once.

  Tests: `apps/api/test/users.integration.spec.ts`.

- **US-07**
  - Nobody changes their own roles.
  - The last SA keeps the role.
  - A role change ends the user's sessions.
- **US-11**
  - _Given_ a role without a permission, _when_ calling the endpoint directly, _then_ `403`, whatever the UI shows.
  - Navigation lists only permitted pages (`apps/web/src/lib/navigation.ts`).

## Modules 3 and 5: master data

| Id    | Story                                                                                                                     | Priority | Status                                                                                   |
| ----- | ------------------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------- |
| US-20 | As SA, I want to create, edit and deactivate departments with an optional head, so that assets and people can be grouped. | P1       | Built, Web                                                                               |
| US-21 | As SA, I want to manage office locations, so that assets and people have a place.                                         | P1       | Built, Web                                                                               |
| US-22 | As SA, I want to manage asset categories, including custom fields, so that assets are classified.                         | P1       | Built, Web                                                                               |
| US-23 | As SA, I want the 15 standard categories to exist from the start.                                                         | P1       | Built                                                                                    |
| US-24 | As SA, I want to manage employees: department, location, reporting manager, linked user.                                  | P1       | Built, Web                                                                               |
| US-25 | As AM or IT, I want to see every employee, so that I can allocate and support assets.                                     | P1       | Built, Web                                                                               |
| US-26 | As DM, I want to see the employees of my department only.                                                                 | P1       | Built, Web                                                                               |
| US-27 | As any user, I want to read departments, locations and categories, so that forms can offer them.                          | P1       | Built                                                                                    |
| US-28 | As SA, I want to view an employee's current and past assets.                                                              | P2       | Built, Web (M4): employee page lists allocations; `GET /assignments?employeeId=` (ALC-5) |

**Acceptance criteria (Week 1):**

- **US-20, US-21, US-22**
  - Codes are unique (`409 CODE_TAKEN`).
  - Category names are unique ignoring case (`409 NAME_TAKEN`).
  - Nothing is deleted, only deactivated.
  - A department or location with active employees cannot be deactivated.
  - At most 20 custom fields, keys unique.
- **US-24**
  - An employee cannot report to themself or form a loop (`REPORTING_CYCLE`).
  - Links must point to active records.
  - A user account links to at most one employee.
  - An employee who heads an active department cannot be deactivated.
- **US-26**
  - _Given_ DM in department A, _when_ reading an employee of department B by id, _then_ `404`.
  - _When_ listing with `departmentId=B`, _then_ the list is empty.

Tests: `apps/api/test/master-data.integration.spec.ts`, `apps/api/src/employees/reporting-chain.spec.ts`, `apps/api/src/asset-categories/custom-fields.spec.ts`.

## Module 4: Asset registration (Week 2)

| Id    | Story                                                                       | Priority | Acceptance criteria to refine                                                                                                                                                                                                                                                  |
| ----- | --------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| US-30 | As AM, I want to register an asset with its details, so that it is tracked. | P2       | Built, Web (M2a): tag generated and unique; serial unique when present (BR-08, BR-09)                                                                                                                                                                                          |
| US-31 | As AM, I want to upload invoices, documents and images.                     | P2       | Built, Web (M3): allow-listed types and sizes; download only after a malware scan (BR-11, FUN-15, DOC-1); clean images shown on the asset page (DOC-6); the newest is the asset's photo, else a category icon, on the page and in the list (DOC-7); not mergeable until SEC-12 |
| US-32 | As AM, I want to search, filter and export the register.                    | P2       | Built, Web (M2b): export rows match the filter; formula injection neutralized (BR-42)                                                                                                                                                                                          |
| US-33 | As DM, I want to see my department's assets; as EMP, my own.                | P2       | Built (M2a, M4): DM own department plus assets its employees hold; EMP the assets they hold (AST-3, ALC-4, ALC-6). Scope enforced on the server (BR-04)                                                                                                                        |

## Modules 6–8: Allocation, returns, transfers (Weeks 2–3)

| Id    | Story                                                                                          | Priority | Acceptance criteria to refine                                                                                                 |
| ----- | ---------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------- |
| US-40 | As AM, I want to allocate an available asset to an employee.                                   | P3       | Built, Web (M4): only Available assets; one open assignment even under concurrency (BR-13, BR-14); SOD-1                      |
| US-41 | As EMP, I want to acknowledge an asset given to me.                                            | P3       | Built, Web (M4): only the assignee, on My assets; Reserved until acknowledged (FUN-12)                                        |
| US-42 | As AM, I want to process a return and record its condition.                                    | P3       | Built, Web (M5): only active assignments; condition, missing items and damage recorded (BR-18, BR-21); SOD-3                  |
| US-43 | As AM, I want to inspect and approve a returned asset before it is available again.            | P3       | Built, Web (M5): Pending inspection until inspected; the outcome sets the status (BR-19, BR-20)                               |
| US-44 | As AM, I want to transfer an asset between employees, departments or locations.                | P4       | Built, Web (M7): atomic; history kept; the holder keeps the asset until the receiver acknowledges (BR-22–BR-24, TRF-1, TRF-2) |
| US-45 | As DM, I want to approve allocations and transfers for my department when approval is enabled. | P4       | Built, Web (M4, M7): own department only; never one's own (FUN-13, SOD-2)                                                     |

## Modules 9–12: Warranty, maintenance, lifecycle, depreciation (Week 3)

| Id    | Story                                                                        | Priority | Acceptance criteria to refine                                                                                                                                                                                                                                                                           |
| ----- | ---------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| US-50 | As AM, I want to record warranty and AMC contracts and see what is expiring. | P4       | Built, Web (M8): warranty provider and reference on the asset; AMC history that never overlaps; expiring and expired views per the reminder intervals (BR-26, WAR-1)                                                                                                                                    |
| US-51 | As EMP, I want to raise a maintenance request for my asset.                  | P4       | Built, Web (M9): "Report a problem" on the asset page and My assets; holders only (BR-30, MNT-1); one open request per asset (MNT-4); "My maintenance requests" on My assets                                                                                                                            |
| US-52 | As AM, I want to assign a request to IT Support; as IT, I update my tickets. | P4       | Built, Web (M9): assign from a narrow technician list; start, wait for parts, resume, complete or cancel by state (BR-29); IT works only its own tickets (BR-31, MNT-5); the asset is in Maintenance while work runs and is restored after (FUN-18, MNT-2); returns and employee transfers wait (MNT-3) |
| US-53 | As AM, I want to retire and dispose of an asset with a reason.               | P4       | Built in M10: a retired asset cannot be edited, allocated, moved, repaired or given AMC contracts; its history, documents and a derived lifecycle stay readable; disposal can be recorded later (BR-34–BR-36; FUN-22, RTR-1 to RTR-5)                                                                   |
| US-54 | As AM, I want to see an asset's depreciation and book value.                 | P4       | Built in M11: straight-line by full months, calculated on read; book value ≥ residual; yearly schedule; useful life and residual per asset, with category defaults for new assets (BR-37–BR-39, DPR-1 to DPR-4)                                                                                         |

## Modules 2, 13, 14: Dashboard, notifications, reports (Weeks 3–4)

| Id    | Story                                                                                   | Priority | Acceptance criteria to refine                                                                                                                                                                                                                                   |
| ----- | --------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| US-60 | As any user, I want notifications for events that concern me, and to mark them read.    | P4       | Built in M12: eight event types, own rows only (BR-40), unread badge, mark one or all read; daily warranty and AMC alerts for Asset Managers (NOT-1 to NOT-4)                                                                                                   |
| US-61 | As any user, I want a dashboard of asset counts and charts.                             | P5       | Built in M13: every role, figures in the caller's asset scope (DSH-1); summary tiles, status, category, department, location, warranty and 12-month procurement charts with table views; cost only organization-wide; maintenance panel for maintenance readers |
| US-62 | As SA or AM, I want the 14 reports with filters, CSV and Excel export, and print views. | P5       | Built in M14a: report permissions per role (RPT-1); date, category, department, location and status filters; CSV and Excel downloads capped at 5,000 rows and audited; print view (BR-41, BR-42)                                                                |
| US-63 | As SA, I want to read the audit log.                                                    | P5       | Built in M14b: `admin.audit.read`, Super Admin only (AUD-1); filters by date, actor, action, target and outcome; every field including IP address and trace id (AUD-2); nothing editable (BR-43); reading not audited (AUD-3)                                   |
| US-64 | As SA, I want to manage organization settings.                                          | P2       | Built in M1: name, currency, time zone, tag prefix, approval rule, warranty reminder days (FUN-16, SET-1, SET-2)                                                                                                                                                |
