# M12 — Notifications: test cases

REQ Module 13; BR-15, BR-27, BR-40; US-60; decisions FUN-23, NOT-1 to NOT-4; RBAC matrix row "Notifications"; threats T127 to T132. Tests are written first and run red before the code.

## Design under test

- **Table `notifications`:** recipient user, type, title (≤ 120), message (≤ 300), optional asset, entity type and entity id (the record to open), optional de-duplication key (≤ 200, unique per recipient), read time, created time. Indexes on recipient and creation time, and on recipient and read time.
- **Types:** `asset_allocated`, `asset_returned`, `asset_transferred`, `maintenance_created`, `maintenance_completed`, `asset_retired`, `warranty_expiry`, `amc_expiry` (REQ Module 13's eight events).
- **Event notifications (NOT-2):** written in the same transaction as the event and its audit row (BR-15), so a failed event leaves no notification. Recipients: the active users of the affected employees, every active Asset Manager, and every active Department Manager whose employee record is in an affected employee's department (as ALC-3 finds approvers), minus the person who acted, each once.
  - Allocation (when created): the assignee.
  - Return (when processed): the returning employee.
  - Transfer (when requested): the current holder and, for an employee transfer, the receiver.
  - Maintenance created and completed: the asset's holder and the person who raised the request.
  - Retirement: no employee (a held asset cannot be retired), so Asset Managers.
- **Text (NOT-4):** asset tag and name plus the event, never an employee name, issue text, reason, cost or note.
- **Expiry job (NOT-1, NOT-3):** for the warranty of each non-retired asset and for each non-retired asset's latest AMC contract, when the end date is within the reminder window, one notification per Asset Manager for the reminder interval reached (the smallest configured interval ≥ days left; 0 on the end day). Key `warranty:<asset>:<end date>:<interval>` or `amc:<contract>:<interval>`, unique per recipient, so running twice adds nothing and a renewed end date starts fresh. Runs at 06:00 in the organization time zone and once at start-up if that hour has passed, checked every 15 minutes; `NOTIFICATION_JOB_ENABLED=false` turns it off (tests).
- **API (`notifications.read`, every role):** `GET /notifications` (own only, newest first, `status` all/unread/read, paged), `GET /notifications/unread-count`, `PATCH /notifications/:id/read` (own only; others' → 404; idempotent), `PATCH /notifications/read-all`. Reading and marking read are not audited.

## 1. Database

| Id      | Case                                                   | Expected         |
| ------- | ------------------------------------------------------ | ---------------- |
| NOT-D01 | Same recipient and de-duplication key twice            | Unique violation |
| NOT-D02 | Two notifications without a key for the same recipient | Both stored      |
| NOT-D03 | Empty title, or a read time before the creation time   | Check violation  |

## 2. Unit

| Id      | Case                                                                                                        | Expected                                  |
| ------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| NOT-U01 | Recipients: employee users, Asset Managers, matching Department Managers; actor removed; duplicates removed | Each recipient once, never the actor      |
| NOT-U02 | Text per event type                                                                                         | Asset tag and name; no names or free text |
| NOT-U03 | Expiry reminder: 120, 90, 45, 30, 1 and 0 days left with intervals 90, 60, 30, 0; end date passed           | None, 90, 60, 30, 30, 0, none             |
| NOT-U04 | Job timing: before 06:00, after 06:00, already run today, next day                                          | Not run, run, not run, run                |

## 3. API integration

| Id      | Case                                                                                                  | Expected                                                          |
| ------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| NOT-A01 | Allocation by the Asset Manager                                                                       | Assignee, the other Asset Manager and the DM notified; actor not  |
| NOT-A02 | Return, employee transfer, location transfer, maintenance created and completed, retirement           | One notification per recipient per event, with the right type     |
| NOT-A03 | An event that fails (for example a refused allocation)                                                | No notification                                                   |
| NOT-A04 | Inactive users                                                                                        | Not notified                                                      |
| NOT-A05 | Expiry job with warranties and contracts in and out of the window, a retired asset, an older contract | Only the in-window, non-retired, latest ones; Asset Managers only |
| NOT-A06 | Expiry job run twice the same day; then a renewed end date                                            | No duplicates; the renewed end date notifies again                |
| NOT-A07 | List own, unread filter, paging, newest first; unread count                                           | Correct items and counts                                          |
| NOT-A08 | Mark one read (twice), mark all read                                                                  | Read time set once; count 0                                       |

## 4. Security

| Id      | Case                                                                        | Expected                             |
| ------- | --------------------------------------------------------------------------- | ------------------------------------ |
| NOT-S01 | Every role lists only its own notifications                                 | No other user's row                  |
| NOT-S02 | Marking another user's notification read; a random or malformed id          | 404; 404; 400; nothing changed       |
| NOT-S03 | Anonymous, pending password change, cross-origin mark-read                  | 401, 403, 403                        |
| NOT-S04 | Unknown query or body fields; `status` outside the list; page size over cap | 400 `VALIDATION_FAILED`              |
| NOT-S05 | Notification text and the audit log                                         | No employee names, issue text, notes |

## 5. Frontend

| Id      | Case                                 | Expected                                       |
| ------- | ------------------------------------ | ---------------------------------------------- |
| NOT-F01 | Notifications link in the navigation | Unread badge; none shown at 0 or on failure    |
| NOT-F02 | `/notifications` page                | List with unread marked, filter, paging, links |
| NOT-F03 | Mark one read, mark all read         | Sends the request, refreshes, shows errors     |
| NOT-F04 | Empty list and an unreadable list    | Explains each                                  |

## 6. End-to-end

| Id      | Case                                                                                                 |
| ------- | ---------------------------------------------------------------------------------------------------- |
| NOT-E01 | After the earlier scenarios, the Employee and Department Manager have notifications for their events |
| NOT-E02 | The Employee marks one and then all read; the unread count drops to 0                                |
| NOT-E03 | A Department Manager cannot mark the Employee's notification read                                    |
| NOT-E04 | The notifications page and the bell render                                                           |

## 7. Regression and 8. Coverage

Every earlier suite and end-to-end check passes. `src/notifications/` has a 90% line and branch floor.
