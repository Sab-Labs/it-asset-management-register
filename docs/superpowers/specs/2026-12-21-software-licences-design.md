# Software licences: design

**Date:** 2026-12-21 · **Status:** approved by the developer, 2026-12-21 · **Replaces:** FUN-25 (`docs/decisions.md`)

## Intent

Software licences get their own section inside the Asset Register page, with their own details and seat tracking. Today a licence is an ordinary asset in the Software License category. That form asks for a serial number, condition and location, has no seats or renewal date, and allows one holder per licence.

The requirements only name Software License as a default category (Module 3). This section is a developer-requested addition.

## Goals and non-goals

- **Goals:**
  - One record per licence, with a number of seats.
  - Assign seats to employees and release them, keeping the history.
  - Never assign more seats than the licence has.
  - Tell Asset Managers before a licence expires.
- **Non-goals (first version):**
  - Approval or acknowledgement of seats.
  - File attachments, dashboard figures, reports and CSV export.
  - Detecting or blocking installed software.
- **Anti-goals:**
  - Storing licence keys.
  - Changing how hardware assets work.

## What people see

The Asset Register page gets two sections. The sidebar doesn't change.

```
Assets
[ IT assets ]  [ Software licences ]                 [+ Add licence]

Search [__________]  Type [Any]  State [Any]   (Apply)

Name            Publisher   Type           Seats    Expires       State
Microsoft 365   Microsoft   Subscription   8 / 10   31 Dec 2027   Active
Adobe CC        Adobe       Subscription   5 / 5    15 Jan 2027   Expiring
```

Opening a licence shows its details, its current seat holders with a **Release** action, an **Assign seat** form, and past holders.

- `/assets` is unchanged apart from the section links. Licences are at `/assets/licences`, with `/new` and `/[licenceId]` below it.
- The section links are ordinary links with `aria-current`, built as a design-system component.
- People without `licenses.read` don't see the Software licences link, and the page refuses them.
- **My assets** gains a read-only "My software licences" list, shown when the person holds a seat.

## Rules

| Topic         | Rule                                                                                                                                     |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Details       | Name, publisher, vendor, type, total seats, start date, expiry date, cost, invoice number, key reference, notes                          |
| Required      | Name, type and total seats (1 to 100,000)                                                                                                |
| Type          | `subscription` needs an expiry date; `perpetual` has none. Expiry is never before the start date                                         |
| State         | Worked out, not stored: active, expiring (inside the longest reminder interval) or expired; a closed licence shows as closed             |
| Assign a seat | Licence open and not expired, a seat free, employee active, and that employee doesn't already hold a seat on it                          |
| Own record    | Nobody assigns a seat to their own employee record (SOD-1), added while planning: 403 `SELF_ALLOCATION`                                  |
| Release       | Records who released it and when. The row is kept                                                                                        |
| Edit seats    | Total seats can't go below the seats in use                                                                                              |
| Expiry        | Current holders keep their seats, but no new ones can be assigned. Changing the expiry date renews the licence                           |
| Close, reopen | A licence is closed, never deleted, and only when no seat is in use. A closed licence can be reopened                                    |
| Employees     | An employee who holds a seat can't be deactivated until it is released, the same as for assets (FUN-21)                                  |
| Key reference | Says where the key is kept. The form warns not to enter the key itself. The API can't recognise every key, so this remains a stated risk |

## Access

| Permission        | Allows                                             | Roles                                  |
| ----------------- | -------------------------------------------------- | -------------------------------------- |
| `licenses.read`   | View every licence and its holders                 | Super Admin, Asset Manager, IT Support |
| `licenses.manage` | Add, edit, close and reopen; assign, release seats | Super Admin, Asset Manager             |
| `assets.read.own` | View the licences I hold (existing permission)     | Every role                             |

A holder's own view shows the name, publisher, type, expiry and assigned date only. It never shows cost, invoice number, key reference, notes or other holders. Department Managers have no department view in this version.

## API

| Method and path                                              | Permission        |
| ------------------------------------------------------------ | ----------------- |
| `GET /software-licenses`, `GET /software-licenses/:id`       | `licenses.read`   |
| `GET /software-licenses/:id/seats` (current and past, paged) | `licenses.read`   |
| `POST /software-licenses`, `PATCH /software-licenses/:id`    | `licenses.manage` |
| `PATCH /software-licenses/:id/status` (close, reopen)        | `licenses.manage` |
| `POST /software-licenses/:id/seats`                          | `licenses.manage` |
| `POST /software-licenses/:id/seats/:seatId/release`          | `licenses.manage` |
| `GET /me/software-licenses`                                  | `assets.read.own` |

Edits and status changes carry `expectedUpdatedAt`, as elsewhere. Conflicts return 409 with a stable code: `NO_SEATS_FREE`, `LICENSE_EXPIRED`, `LICENSE_CLOSED`, `SEAT_ALREADY_HELD`, `SEATS_IN_USE`, `SEAT_ALREADY_RELEASED`, `EMPLOYEE_INACTIVE` or `STALE_UPDATE`. Deactivating an employee who holds a seat returns `EMPLOYEE_HOLDS_LICENSES`.

## Data

- **`software_licenses`:** the details above, a closed flag, creator and timestamps. Checks cover the seat range, the dates, the cost and the type and expiry rule.
- **`software_license_seats`:** licence, employee, assigned by and at, released by and at. A partial unique index allows one unreleased seat per employee and licence.
- **Seat limit:** assigning, changing the seat total, closing a licence and deactivating an employee run in serializable transactions, so two people can't both take the last seat.
- **Audit:** `license.create`, `license.update`, `license.close`, `license.reopen`, `license.seat.assign` and `license.seat.release`, each written in the same transaction as its change. The key reference and notes are recorded only as "changed", never their text.
- **Notifications:** a new `license_expiry` type in the existing daily job, sent to active Asset Managers at the organization's reminder intervals. Closed licences are skipped, and changing the expiry date starts the reminders again.

## The old category

- The migration deactivates Software License, and the seed creates it inactive in a new database. It stays in the list, so the Module 3 default categories are all still present.
- The asset register then refuses new assets in that category. Existing licence assets in any database stay as they are. The local database has none, so nothing is moved.

## Approaches considered

1. **Own tables and API, shown as a section of the Asset Register page (chosen by the developer).** Fits licences properly, and leaves hardware assets alone. It is the most work.
2. **A filtered view of the existing assets.** Small, but 10 users still need 10 records, and the form still asks for hardware details.
3. **Seats added to the assets table.** One list for everything, but every asset rule (one holder, returns, transfers, retirement) would need a licence exception.

## Security

This change is security-sensitive: it adds permissions, validation and personal-data reads. The threat model `module-03-assets-threat-model.md` gains entries, numbered from T168, for:

- managing licences without permission
- seeing another employee's licences
- assigning more seats than exist by racing requests
- licence keys typed into free text
- cost or key references leaking through `/me`, notifications or audit rows

No new dependency is needed.

## Testing

Tests are written first:

- Unit tests for the state, date and seat rules.
- Integration tests for every endpoint and role, unknown fields, stale updates, the last seat taken by two requests at once, employee deactivation, audit rows, the expiry job run twice, and the category change.
- Web tests for the section links, list, form, seat actions, refusals and My assets.

Only the touched specs run during the work. Format, lint and typecheck run on the whole repository at the end.

## My calls, open to correction

- Expired licences keep their holders.
- An employee holding a seat can't be deactivated.
- A closed licence can be reopened.
- IT Support can view licence costs. Hiding them would need a separate response for that role.
- Department Managers get no view of their team's licences yet.

## Documents to update with the code

`decisions.md` (replacing FUN-25), `requirements.md`, `api-contract.md`, `database-design.md`, `rbac-matrix.md`, `input-output.md`, `ui-design.md`, the threat model, and a new test-case file.
