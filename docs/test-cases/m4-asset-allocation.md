# M4 — Asset allocation: test cases

REQ Module 6 (allocation), Module 5 (an employee's current and past assets), §3.5 (Employee views and acknowledgement); FUN-12, FUN-13, FUN-21; BR-07, BR-13 to BR-17; US-28, US-33; plan B.1 to B.5; decisions SOD-1, SOD-2, AST-3, ALC-1 to ALC-6; threats T44 to T48, T79 to T84. Tests are written first and run red before the code.

## Design under test

- **Table `asset_assignments`:** asset, employee, status, allocation date, condition at allocation, remarks, allocator and time; decider, time and reason (approval or rejection); acknowledgement time; canceller, time and reason; `updated_at`.
- **Statuses (ALC-1):** `pending_approval` → `pending_acknowledgement` → `active`; `rejected` and `cancelled` end a pending assignment; `returned` is set by M5. Open = the first three. A partial unique index allows **one open assignment per asset** (BR-14).
- **Asset status:** allocation moves the asset Available → Reserved; acknowledgement Reserved → Assigned (FUN-12); rejection and cancellation Reserved → Available. Each move writes a lifecycle event.
- **Allocate** `POST /assignments` (`assignments.manage`): `assetId`, `employeeId`, `allocatedOn` (YYYY-MM-DD), `condition`, optional `remarks`.
  - The asset must be Available (`ASSET_NOT_AVAILABLE`, BR-13) and its category active (`CATEGORY_INACTIVE`).
  - The employee must exist (`INVALID_EMPLOYEE`) and be active (`EMPLOYEE_INACTIVE`, BR-17).
  - Not to the caller's own employee record (403 `SELF_ALLOCATION`, SOD-1).
  - The date is not in the future in the organization's time zone, and not before the purchase date (`INVALID_ALLOCATION_DATE`, ALC-2).
  - With approval on (FUN-13) the assignment starts `pending_approval`, and the employee must have a department (`NO_APPROVER`, ALC-3); otherwise it starts `pending_acknowledgement`.
  - Asset update, assignment, lifecycle event and audit row in one serializable transaction (BR-15); the asset update is conditional on Available, so a concurrent allocation gets 409.
- **Approve / reject** `POST /assignments/:id/approve`, `/reject` with `reason` (`assignments.approve`): only `pending_approval` (`INVALID_ASSIGNMENT_STATE`); the employee must be in the approver's department, otherwise 404; never one's own allocation (403 `SELF_APPROVAL`, SOD-2).
- **Acknowledge** `POST /assignments/:id/acknowledge` (`assignments.acknowledge`): only the assigned employee (others 404), only `pending_acknowledgement`.
- **Cancel** `POST /assignments/:id/cancel` with `reason` (`assignments.manage`): only while pending.
- **Read:** `GET /assignments` with `status`, `employeeId`, `assetId` filters and paging (`assignments.read` all, `assignments.read.department` own department's employees); `GET /assignments/:id` (those, or the assigned employee through `assets.read.own`); `GET /me/assignments` (own, `assets.read.own`).
- **Asset scope (AST-3, ALC-4):** `assets.read.own` sees assets with an open assignment to the caller's employee record; department scope also reaches assets assigned to the department's employees. Documents stay at the all and department scopes.
- **Employees (FUN-21):** deactivating an employee with an open assignment is refused (`EMPLOYEE_HOLDS_ASSETS`, BR-07).
- **Audit:** `assignment.create`, `assignment.approve`, `assignment.reject`, `assignment.acknowledge`, `assignment.cancel`, each once, with ids and statuses only.

## 1. Database

| Id      | Case                                                                                                  | Kind     |
| ------- | ----------------------------------------------------------------------------------------------------- | -------- |
| ALC-D01 | Asset, employee and allocator must exist (`fk_asset_assignments_*`)                                   | negative |
| ALC-D02 | A second open assignment for the same asset is refused (`uq_asset_assignments_open_asset`)            | negative |
| ALC-D03 | A closed assignment does not block a new open one for the same asset                                  | edge     |
| ALC-D04 | Decision fields set together (`ck_asset_assignments_decision`)                                        | negative |
| ALC-D05 | Cancellation fields set together (`ck_asset_assignments_cancellation`)                                | negative |
| ALC-D06 | Acknowledgement time present exactly when active or returned (`ck_asset_assignments_acknowledgement`) | negative |
| ALC-D07 | Remarks and reasons, when present, are not blank                                                      | negative |

## 2. Unit

| Id      | Case                                                                                                         | Kind              |
| ------- | ------------------------------------------------------------------------------------------------------------ | ----------------- |
| ALC-U01 | Every allowed state transition, and every refused one                                                        | positive/negative |
| ALC-U02 | Asset scope: all, department, own, and 403 when department or employee is unknown                            | positive/negative |
| ALC-U03 | Assignment scope: all, department, own; precedence all → department → own                                    | positive          |
| ALC-U04 | Allocation date: today allowed, tomorrow refused, before purchase refused, time zone respected               | boundary          |
| ALC-U05 | Initial status follows the approval setting                                                                  | positive          |
| ALC-U06 | Each refusal maps to its code (`ASSET_NOT_AVAILABLE`, `EMPLOYEE_INACTIVE`, `SELF_ALLOCATION`, `NO_APPROVER`) | negative          |
| ALC-U07 | Role grants pinned exactly (plan B.1)                                                                        | positive          |

## 3. API integration

| Id      | Case                                                                                                             | Kind              |
| ------- | ---------------------------------------------------------------------------------------------------------------- | ----------------- |
| ALC-I01 | Allocate → 201 `pending_acknowledgement`, asset Reserved, one lifecycle event, one audit row                     | positive          |
| ALC-I02 | Acknowledge by the employee → `active`, asset Assigned                                                           | positive          |
| ALC-I03 | With approval on: `pending_approval` → approve → `pending_acknowledgement`; reject → `rejected`, asset Available | positive          |
| ALC-I04 | Cancel while pending → `cancelled`, asset Available; cancel when active → 409                                    | positive/negative |
| ALC-I05 | Allocating a Reserved, Assigned or Lost asset → 409 `ASSET_NOT_AVAILABLE`                                        | negative          |
| ALC-I06 | Inactive or unknown employee, unknown asset, inactive category → the right code                                  | negative          |
| ALC-I07 | Future date, date before purchase → `INVALID_ALLOCATION_DATE`                                                    | boundary          |
| ALC-I08 | Two simultaneous allocations of one asset → exactly one 201                                                      | edge              |
| ALC-I09 | Double acknowledgement, and approval racing cancellation → one wins, the other 409                               | edge              |
| ALC-I10 | A failure after the asset update rolls back everything                                                           | edge              |
| ALC-I11 | Lists filter by status, employee and asset; paging; an employee's current and past assignments (US-28)           | positive          |
| ALC-I12 | Deactivating an employee with an open assignment → 409 `EMPLOYEE_HOLDS_ASSETS`; after cancellation → allowed     | negative          |
| ALC-I13 | Unknown fields (`status`, `allocatedById`) → `VALIDATION_FAILED`                                                 | negative          |

## 4. Security

| Id      | Case                                                                                                  | Kind     |
| ------- | ----------------------------------------------------------------------------------------------------- | -------- |
| ALC-S01 | Every endpoint against the five roles, signed out, pending password change and deactivated user       | matrix   |
| ALC-S02 | SOD-1: allocating to oneself → 403 `SELF_ALLOCATION`                                                  | negative |
| ALC-S03 | SOD-2: a Department Manager approving their own allocation → 403 `SELF_APPROVAL`                      | negative |
| ALC-S04 | A manager of another department approving → 404                                                       | negative |
| ALC-S05 | Another employee acknowledging → 404; an employee with no employee record → 403                       | negative |
| ALC-S06 | An Employee sees only their own assets and assignments; another asset → 404 and `authz.denied` logged | negative |
| ALC-S07 | Department scope reaches assets assigned to its employees, and no others                              | positive |
| ALC-S08 | An Employee cannot list or download the documents of their own asset (ALC-4)                          | negative |
| ALC-S09 | Wrong origin is refused on every new state-changing endpoint                                          | negative |

## 5. Frontend

| Id      | Case                                                                                              | Kind              |
| ------- | ------------------------------------------------------------------------------------------------- | ----------------- |
| ALC-F01 | The allocate form on an Available asset sends the right body and shows API errors                 | positive/negative |
| ALC-F02 | The current assignment panel shows the holder and status; managers can cancel a pending one       | positive          |
| ALC-F03 | My assets lists own assignments and acknowledges a pending one                                    | positive          |
| ALC-F04 | The assignments list offers approve and reject to approvers only, and asks for a reason to reject | positive          |
| ALC-F05 | The allocation record page shows every field for printing                                         | positive          |
| ALC-F06 | Navigation shows Assignments and My assets only to holders of the permissions                     | positive          |

## 6. End-to-end

| Id      | Case                                                                                                                            |
| ------- | ------------------------------------------------------------------------------------------------------------------------------- |
| ALC-E01 | The Asset Manager allocates an asset to the Employee; the Employee sees it on My assets and acknowledges; the asset is Assigned |
| ALC-E02 | The Employee cannot open another asset; the allocation record page renders; audit counts hold                                   |

## 7. Regression and 8. Coverage

All earlier API, web, CI-script and end-to-end checks run unchanged. Coverage floors: 80% lines and 70% branches overall; 90% branches for `src/assets` and the new `src/assignments` (scope resolvers and state machine), added to the Jest config.
