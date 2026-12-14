# M7 — Asset transfers: test cases

REQ Module 8 (transfers), §3.2 (Asset Manager transfers), §3.4 (Department Manager approves transfers when approval is on); FUN-19, FUN-21; decisions TRF-1, TRF-2, SOD-1, SOD-2; threats T90 to T96. Tests are written first and run red before the code.

## Design under test

- **Table `asset_transfers`:** asset; kind (`employee`, `department`, `location`); status; the from and to employee, department and location; the assignment being handed over and the one created; transfer date; reason (required); requester and time; decision by, time and reason; acknowledgement time; cancellation by, time and reason; completion time.
- **Statuses:** `pending_approval` → `pending_acknowledgement` → `completed`; `rejected` from `pending_approval`; `cancelled` from either pending status. Department and location transfers complete at once.
- **Request** `POST /transfers` (`transfers.manage`): `assetId`, `kind`, one target (`toEmployeeId`, `toDepartmentId` or `toLocationId`, matching the kind, `INVALID_TRANSFER_TARGET`), `transferDate` (YYYY-MM-DD), `reason`.
  - **Employee transfer (TRF-2):** the asset must have an active assignment (`ASSET_NOT_HELD`); the receiver is active (`EMPLOYEE_INACTIVE`), is not the current holder (`SAME_HOLDER`) and is not the caller (403 `SELF_TRANSFER`, SOD-1). When approval is on and the receiver is in another department, the transfer waits for approval, and needs a receiving department (`NO_APPROVER`); otherwise it waits for acknowledgement. Nothing changes for the current holder until the receiver acknowledges.
  - **Department transfer (TRF-1):** only for an asset nobody holds (`TRANSFER_FOLLOWS_HOLDER`); the department exists and is active (`INVALID_DEPARTMENT`, 400) and different (`SAME_DEPARTMENT`). Completes at once.
  - **Location transfer:** any asset not retired; the location exists and is active (`INVALID_LOCATION`, 400) and different (`SAME_LOCATION`). Completes at once.
  - The date is not in the future in the organization's time zone, and, for an employee transfer, not before the current allocation date (`INVALID_TRANSFER_DATE`).
  - One open transfer per asset (`TRANSFER_PENDING`, partial unique index).
- **Approve or reject** `POST /transfers/:id/approve|reject` (`transfers.approve`): only the manager of the receiving department (others 404); not a transfer to themselves (403 `SELF_APPROVAL`, SOD-2); reject needs a reason.
- **Acknowledge** `POST /transfers/:id/acknowledge` (`assignments.acknowledge`): only the receiver (others 404, no employee record 403); only `pending_acknowledgement`. In one serializable transaction: the old assignment `active` → `transferred`, a new `active` assignment for the receiver, the asset's department follows the receiver (FUN-19), one lifecycle event, one audit row. Asset status stays Assigned.
- **Cancel** `POST /transfers/:id/cancel` (`transfers.manage`): pending only; reason required.
- **Effects elsewhere:** a return of an asset with an open transfer is refused (`TRANSFER_PENDING`); the employee being handed an asset can be deactivated only when they hold nothing (FUN-21 unchanged).
- **Read:** `GET /transfers` with `status`, `kind`, `assetId`, `employeeId` filters and paging (`transfers.read` all; `transfers.read.department` transfers whose from or to department is the caller's); `GET /transfers/:id` (those, or the sending or receiving employee through `assets.read.own`); `GET /me/transfers`.
- **Audit:** `transfer.create`, `transfer.approve`, `transfer.reject`, `transfer.acknowledge`, `transfer.cancel`, each once, with ids, kind and statuses only; never the reason text.

## 1. Database

| Id      | Case                                                                                                 | Kind     |
| ------- | ---------------------------------------------------------------------------------------------------- | -------- |
| TRF-D01 | Asset, employees, departments, locations, assignments and actors must exist (`fk_asset_transfers_*`) | negative |
| TRF-D02 | A second open transfer for the same asset is refused (`uq_asset_transfers_open_asset`)               | negative |
| TRF-D03 | The target matches the kind (`ck_asset_transfers_target`)                                            | negative |
| TRF-D04 | Completed exactly when `completed_at` is set; decision and cancellation fields set together          | negative |
| TRF-D05 | Reason and other text not blank (`ck_asset_transfers_text_not_blank`)                                | negative |
| TRF-D06 | An assignment may be `transferred`, and then holds an acknowledgement time                           | positive |

## 2. Unit

| Id      | Case                                                                                      | Kind              |
| ------- | ----------------------------------------------------------------------------------------- | ----------------- |
| TRF-U01 | Every status transition, allowed and refused                                              | positive/negative |
| TRF-U02 | Initial status: approval off; on and same department; on and another department           | positive          |
| TRF-U03 | Target validation per kind: missing, extra, or wrong target                               | negative          |
| TRF-U04 | Transfer date: today, tomorrow, the allocation day, the day before                        | boundary          |
| TRF-U05 | Scope: all, department (from or to), own (sending or receiving), uncertain → 403          | positive/negative |
| TRF-U06 | Race guards: transfer, assignment or asset changed mid-transaction → 409, nothing written | edge              |
| TRF-U07 | Role grants pinned exactly                                                                | positive          |

## 3. API integration

| Id      | Case                                                                                                                           | Kind     |
| ------- | ------------------------------------------------------------------------------------------------------------------------------ | -------- |
| TRF-I01 | Employee transfer, approval off: pending acknowledgement; the holder keeps the asset; acknowledgement hands it over (TRF-2)    | positive |
| TRF-I02 | Employee transfer into another department with approval on: approve, then acknowledge; asset department follows (FUN-19)       | positive |
| TRF-I03 | Rejection and cancellation leave the holder, assignment and asset unchanged                                                    | positive |
| TRF-I04 | Department and location transfers complete at once and update the asset                                                        | positive |
| TRF-I05 | Refusals: not held, same holder, inactive receiver, no approver, held asset's department, same or inactive department/location | negative |
| TRF-I06 | Unknown asset, employee, department or location; bad kind or target combination; bad dates                                     | negative |
| TRF-I07 | A second open transfer is refused; a return during a pending transfer is refused                                               | negative |
| TRF-I08 | Two simultaneous acknowledgements, or acknowledgement racing cancellation: one wins                                            | edge     |
| TRF-I09 | An audit failure rolls back the whole hand-over                                                                                | edge     |
| TRF-I10 | List filters, paging, `/me/transfers`, unknown id 404, bad id 400                                                              | positive |
| TRF-I11 | Unknown fields (status, requester, completedAt) refused                                                                        | negative |
| TRF-I12 | Previous ownership kept: the old assignment is `transferred` and readable, the transfer names both employees                   | positive |

## 4. Security

| Id      | Case                                                                                   | Kind     |
| ------- | -------------------------------------------------------------------------------------- | -------- |
| TRF-S01 | Each of the five roles against every endpoint: exact status                            | negative |
| TRF-S02 | Anonymous 401, pending password change 403, deactivated 401                            | negative |
| TRF-S03 | No transfer to oneself (SOD-1), no approving a transfer to oneself (SOD-2)             | negative |
| TRF-S04 | Only the receiver acknowledges; a stranger gets 404 and the attempt is logged          | negative |
| TRF-S05 | A Department Manager sees transfers of their department only and approves only into it | negative |
| TRF-S06 | An Employee sees only transfers they send or receive                                   | negative |
| TRF-S07 | Foreign origin refused                                                                 | negative |
| TRF-S08 | The reason text never appears in audit rows                                            | negative |

## 5. Frontend

| Id      | Case                                                                                            | Kind              |
| ------- | ----------------------------------------------------------------------------------------------- | ----------------- |
| TRF-F01 | Transfer form: kind switches the target field; required fields; sends the right body            | positive          |
| TRF-F02 | Transfer form shows API errors (`TRANSFER_PENDING`, `SELF_TRANSFER`, `TRANSFER_FOLLOWS_HOLDER`) | negative          |
| TRF-F03 | Transfer actions show only the steps the caller may take; reject and cancel need a reason       | positive/negative |
| TRF-F04 | Transfer record shows from, to, status and history fields                                       | positive          |
| TRF-F05 | Navigation shows Transfers to roles that can read them                                          | positive          |

## 6. End-to-end

| Id      | Case                                                                                                            |
| ------- | --------------------------------------------------------------------------------------------------------------- |
| TRF-E01 | Asset Manager transfers a held asset to another employee; receiver acknowledges; previous holder's view updates |
| TRF-E02 | Location transfer completes at once; a second transfer while one is pending is refused; audit counts exact      |

## 7. Regression and 8. Coverage

All existing API, web and end-to-end suites pass unchanged except where a test pins a role's exact permissions or the assignment statuses. `src/transfers` joins the 90% coverage floor.
