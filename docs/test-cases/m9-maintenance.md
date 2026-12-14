# M9 — Maintenance and repair: test cases

REQ Module 10; BR-29, BR-30, BR-31, BR-33; US-51, US-52; decisions FUN-18, MNT-1 to MNT-6; RBAC matrix rows "Raise a maintenance request", "Assign maintenance to IT Support", "Update maintenance records", "Update asset condition"; threats T104 to T113. Tests are written first and run red before the code.

## Design under test

- **Table `asset_maintenance_requests`:** asset; issue description (1–2,000); priority (`low`, `medium`, `high`, `critical`); status (`open`, `assigned`, `in_progress`, `pending_parts`, `completed`, `cancelled`); assigned technician (user); service provider (≤ 200); repair cost (`numeric(14,2)`, ≥ 0); start and completion dates; `prior_asset_status` (set when work starts); resolution notes (≤ 2,000); cancel reason (≤ 500); raised by; created and updated times. `uq_asset_maintenance_requests_open_asset`: one open request per asset (MNT-4).
- **Table `asset_maintenance_events`:** one row per status change and per reassignment: from and to status, actor, optional short note, time (BR-29, "complete maintenance history").
- **Service reports (MNT-6):** `asset_documents` gains a nullable `maintenance_request_id` and the kind `service_report`. Uploads are quarantined as in M3.
- **State machine (BR-29):** `open → assigned` (assign); `assigned → in_progress` (start); `in_progress ⇄ pending_parts` (pause, resume); `in_progress → completed` (complete); any open status → `cancelled`. Reassignment keeps the status. Every other jump is `INVALID_MAINTENANCE_STATE`.
- **Asset status (FUN-18, MNT-2):**
  - Start moves an Available or Assigned asset to Maintenance and records the prior status. An asset already in Maintenance (from a return inspection) stays there, with prior status Maintenance.
  - On completion, prior Available or Assigned is restored, and Assigned only while the assignment is still active (otherwise Available). Prior Maintenance becomes Available when there is no active assignment.
  - On cancellation after start, prior Available or Assigned is restored the same way, and prior Maintenance stays Maintenance.
  - Each asset status change writes a lifecycle row (BR-33). The assignment stays open throughout.
- **Serviceable assets:** a request can be raised for an asset that is Available, Assigned or Maintenance. Reserved, Pending Inspection, Lost and Retired are refused (`ASSET_NOT_SERVICEABLE`). Start re-checks the asset with a conditional write.
- **Other workflows (MNT-3):** while a request is In Progress or Pending Parts, `POST /returns`, employee `POST /transfers` and `POST /transfers/:id/acknowledge` answer 409 `MAINTENANCE_IN_PROGRESS`, checked inside their serializable transactions. Location transfers continue and keep the Maintenance status.
- **Permissions (MNT-5):**

  | Permission                    | Granted to |
  | ----------------------------- | ---------- |
  | `maintenance.request`         | all roles  |
  | `maintenance.read`            | SA, AM, IT |
  | `maintenance.read.department` | SA, DM     |
  | `maintenance.manage`          | SA, AM     |
  | `maintenance.work`            | SA, IT     |

- **Raising a request:**
  - Holders of `maintenance.manage` or `maintenance.work` may raise for any serviceable asset.
  - Anyone with only `maintenance.request` may raise only for an asset they hold through an active assignment. Another asset answers 404 (MNT-1, BR-30).
- **Workflow actions:**
  - Assign and reassign need `maintenance.manage`. The technician must be an active user holding `maintenance.work` (`INVALID_TECHNICIAN`).
  - Start, pause, resume, complete and detail edits are allowed for `maintenance.manage`, or `maintenance.work` on a ticket assigned to the caller. Another IT user's ticket answers 404 (BR-31).
  - Cancel needs `maintenance.manage` on any open request, or the requester while the request is Open. A reason is always required.
- **Reads:**
  - `maintenance.read` sees every request.
  - `maintenance.read.department` sees requests for assets in the department, or held by its employees.
  - Anyone else sees the requests they raised or are assigned.
  - Outside that scope the answer is 404, with `authz.denied` logged.
- **Documents (MNT-6):**
  - Upload is allowed for `maintenance.manage`, or the assigned technician.
  - Listing and download need the ticket's read scope through `maintenance.read`, `maintenance.read.department` or assignment; the requester alone may not.
  - The asset-document routes hide ticket documents from callers outside the ticket's scope. Download still needs a clean scan.
- **API (`/maintenance-requests`):**
  - Reads and creation:
    - `POST /` creates a request;
    - `GET /` is the paged list, filtered by `status`, `priority`, `assetId` and `assignedToMe`;
    - `GET /me/maintenance-requests` (outside the prefix, like `/me/transfers`) lists requests raised by or assigned to the caller;
    - `GET /technicians` lists active technicians;
    - `GET /:id` returns one request;
    - `GET /:id/history` returns its events.
  - Workflow, details and documents:
    - `POST /:id/assign`, `/start`, `/pause`, `/resume`, `/complete` and `/cancel` run the workflow;
    - `PATCH /:id` edits priority, provider and cost, with `expectedUpdatedAt`;
    - `POST /:id/documents` uploads; `GET /:id/documents` lists them; `GET /:id/documents/:documentId/download` downloads one.
- **Audit:** one row each for `maintenance.create`, `.assign`, `.start`, `.pause`, `.resume`, `.update`, `.complete`, `.cancel` and `.document.upload`. Rows carry ids, statuses and priority only, never the issue text, notes or cost.
- **Web:**
  - "Report a problem" on the asset page and on My assets;
  - a Maintenance card on the asset page;
  - "My maintenance requests" on My assets;
  - `/maintenance` (queue with filters);
  - `/maintenance/[requestId]` (ticket page with its actions, history and documents);
  - a Maintenance nav link for `maintenance.read`, `maintenance.read.department` or `maintenance.work`.

## 1. Database

| Id      | Case                                                                                                                               | Kind              |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| MNR-D01 | Asset, requester, technician and event actor must exist (named foreign keys, restrict)                                             | negative          |
| MNR-D02 | A second open request for one asset refused (`uq_asset_maintenance_requests_open_asset`); allowed after completion or cancellation | negative/positive |
| MNR-D03 | Negative repair cost refused (`ck_asset_maintenance_requests_cost`)                                                                | negative          |
| MNR-D04 | Completion before start refused (`ck_asset_maintenance_requests_dates`)                                                            | negative          |
| MNR-D05 | Completed without completion date or resolution notes refused (`ck_asset_maintenance_requests_completion`)                         | negative          |
| MNR-D06 | Assigned, In Progress or Pending Parts without a technician refused (`ck_asset_maintenance_requests_assignee`)                     | negative          |
| MNR-D07 | In Progress without start date or prior status refused (`ck_asset_maintenance_requests_started`)                                   | negative          |
| MNR-D08 | Cancelled without a reason refused; blank texts refused (`ck_asset_maintenance_requests_text`)                                     | negative          |
| MNR-D09 | `asset_documents.maintenance_request_id` must name an existing request; kind `service_report` accepted                             | negative/positive |

## 2. Unit

| Id      | Case                                                                                                    | Kind              |
| ------- | ------------------------------------------------------------------------------------------------------- | ----------------- |
| MNR-U01 | Every allowed transition accepted; every other (status × action) pair refused                           | positive/negative |
| MNR-U02 | Prior-status rules: start from Available, Assigned, Maintenance; restore on complete and cancel (MNT-2) | positive          |
| MNR-U03 | Restore Assigned only with an active assignment, otherwise Available                                    | boundary          |
| MNR-U04 | Serviceable statuses: Available, Assigned, Maintenance only                                             | positive/negative |
| MNR-U05 | Scope resolver: all, department, own (raised or assigned); uncertain scope refused                      | positive/negative |
| MNR-U06 | Who may act: manager any ticket; technician only own; requester cancel only while Open                  | positive/negative |
| MNR-U07 | Raise rule: manage or work any asset; request-only caller only held assets (MNT-5)                      | positive/negative |
| MNR-U08 | Use-case rollback: a failure after the status write leaves no request, event, lifecycle or audit row    | negative          |

## 3. API integration

| Id      | Case                                                                                                                                                                                        | Kind              |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| MNR-A01 | Employee raises a request for a held asset: 201, status Open, one event, one audit row                                                                                                      | positive          |
| MNR-A02 | Full flow: assign → start (asset Maintenance, assignment still active) → pause → resume → complete (asset Assigned)                                                                         | positive          |
| MNR-A03 | Unheld Available asset: start → Maintenance, complete → Available; cancel after start → Available                                                                                           | positive          |
| MNR-A04 | Asset in Maintenance from return inspection: complete → Available; cancel → stays Maintenance (MNT-2)                                                                                       | positive          |
| MNR-A05 | Assignment ends while in repair (asset was Assigned): completion restores Available                                                                                                         | boundary          |
| MNR-A06 | Raising for Reserved, Pending Inspection, Lost or Retired asset: 409 `ASSET_NOT_SERVICEABLE`                                                                                                | negative          |
| MNR-A07 | Duplicate open request: 409 `MAINTENANCE_OPEN`; two concurrent creations: exactly one 201 (MNT-4)                                                                                           | negative          |
| MNR-A08 | Invalid jumps (complete from Assigned, start from Open, resume from In Progress, anything after Completed): 409 `INVALID_MAINTENANCE_STATE`                                                 | negative          |
| MNR-A09 | Complete needs completion date (not before start, not in the future) and resolution notes; optional cost, provider and condition saved; condition updates the asset in the same transaction | positive/negative |
| MNR-A10 | `PATCH` details with `expectedUpdatedAt`: saved; stale copy 409 `STALE_UPDATE`                                                                                                              | positive/negative |
| MNR-A11 | Assign to an inactive user or a user without `maintenance.work`: 400 `INVALID_TECHNICIAN`; reassignment keeps the status and writes an event                                                | negative/positive |
| MNR-A12 | Cancel: manager any open request; requester only while Open; reason required; terminal requests refused                                                                                     | positive/negative |
| MNR-A13 | Lists: filters, paging, `assignedToMe`; `/me/maintenance-requests` returns raised or assigned; history newest first                                                                         | positive          |
| MNR-A14 | Technicians list: active users with `maintenance.work`, id, email and name only                                                                                                             | positive          |
| MNR-A15 | Service report upload by the assignee: stored quarantined, linked to the request; listing and download follow ticket scope                                                                  | positive          |
| MNR-A16 | Return during repair: 409 `MAINTENANCE_IN_PROGRESS`; allowed again after completion (MNT-3)                                                                                                 | negative/positive |
| MNR-A17 | Employee transfer requested during repair: 409; transfer requested before repair, acknowledged during repair: 409; acknowledged after completion: 200                                       | negative/positive |
| MNR-A18 | Location transfer during repair completes and the asset stays in Maintenance                                                                                                                | positive          |
| MNR-A19 | Race: start racing a return, and start racing a transfer acknowledgement: never both succeed; asset status consistent                                                                       | negative          |
| MNR-A20 | Unknown request, unknown asset, malformed id: 404 / 400                                                                                                                                     | negative          |

## 4. Security

| Id      | Case                                                                                                                                        | Kind              |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| MNR-S01 | Matrix of every endpoint against SA, AM, IT, DM, EMP, anonymous, pending password change, deactivated user and no employee record           | negative/positive |
| MNR-S02 | Employee or Department Manager raising for an asset they do not hold: 404 (BR-30, MNT-1)                                                    | negative          |
| MNR-S03 | IT Support acting on another technician's ticket: 404, `authz.denied` logged (BR-31)                                                        | negative          |
| MNR-S04 | IT Support cannot assign; Employee cannot start, complete or upload                                                                         | negative          |
| MNR-S05 | Department Manager reads only department requests; another department's request is 404                                                      | negative          |
| MNR-S06 | Status, prior status, requester, technician on create, and dates are never accepted from the body; unknown fields 400                       | negative          |
| MNR-S07 | Ticket documents hidden from callers outside the ticket scope, including through `/assets/:id/documents`; quarantined file not downloadable | negative          |
| MNR-S08 | Audit rows carry no issue text, notes, cost or provider; foreign origin refused (403)                                                       | negative          |
| MNR-S09 | Over-long text, negative or malformed cost, future dates and bad priority refused with 400                                                  | negative          |

## 5. Frontend

| Id      | Case                                                                                                                     | Kind              |
| ------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| MNR-F01 | "Report a problem" form: required description, priority, body sent; `MAINTENANCE_OPEN` and `ASSET_NOT_SERVICEABLE` shown | positive/negative |
| MNR-F02 | Ticket actions show only what the caller may do in the current status                                                    | positive          |
| MNR-F03 | Complete form: date, notes, cost, provider, condition; validation and API errors shown                                   | positive/negative |
| MNR-F04 | Assign form lists technicians; cancel form requires a reason                                                             | positive/negative |
| MNR-F05 | `/maintenance` queue: filters, paging links keep filters, empty state, 403                                               | positive/negative |
| MNR-F06 | Ticket page: details, history, documents; 404 page for an unknown ticket                                                 | positive/negative |
| MNR-F07 | Asset page Maintenance card and My assets requests; nav link per permission                                              | positive          |

## 6. End-to-end (`npm run e2e`)

| Id      | Case                                                                                                                               | Kind     |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------- |
| MNR-E01 | Employee raises for a held asset; AM assigns to IT; IT starts (asset Maintenance); pause and resume; IT completes (asset Assigned) | positive |
| MNR-E02 | Duplicate request 409; return during repair 409; Employee raising for an unheld asset 404                                          | negative |
| MNR-E03 | Second IT user cannot act on the ticket; Department Manager and Employee cannot read the queue                                     | negative |
| MNR-E04 | `/maintenance` and the ticket page answer 200; audit counts exact for each maintenance action                                      | positive |

## 7. Regression

All earlier API, web and e2e suites, including the returns and transfers suites changed by MNT-3.

## 8. Coverage

API ≥ 80 % lines, ≥ 70 % branches overall; `src/maintenance-requests/` ≥ 90 % lines and branches. Web floors as in `test-plan.md` §3.
