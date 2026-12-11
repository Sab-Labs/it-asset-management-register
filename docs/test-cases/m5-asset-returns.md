# M5 — Asset returns: test cases

REQ Module 7 (returns), §3.5 (Employee acknowledges returns); FUN-20; BR-18 to BR-21; US-42, US-43; plan B.1 to B.5; decisions SOD-3, ALC-1, RET-1 to RET-5; threats T45 to T48, T85 to T89. Tests are written first and run red before the code.

## Design under test

- **Table `asset_returns`:** one per assignment (`uq_asset_returns_assignment_id`); return date, condition at return, missing items, damage notes, remarks, processor and time; inspection outcome, condition, notes, inspector and time; the employee's acknowledgement time; status; `updated_at`.
- **Statuses (RET-1):** `pending_inspection` → `completed`.
- **Process a return** `POST /returns` (`returns.manage`): `assignmentId`, `returnedOn` (YYYY-MM-DD), `condition`, optional `missingItems`, `damageNotes`, `remarks`.
  - The assignment must exist (`INVALID_ASSIGNMENT`) and be `active` (`ASSIGNMENT_NOT_ACTIVE`, BR-18).
  - Not an assignment held by the caller (403 `SELF_RETURN`, SOD-3).
  - The date is not in the future in the organization's time zone, and not before the allocation date (`INVALID_RETURN_DATE`, RET-2).
  - The assignment becomes `returned`, the asset Assigned → Pending inspection (BR-19), with one lifecycle event and one audit row, in one serializable transaction. Both updates are conditional, so a concurrent return gets 409.
- **Inspect** `POST /returns/:id/inspect` (`returns.manage`): `outcome` (`available`, `maintenance`, `lost`), `condition`, `notes` (required for `lost`, `NOTES_REQUIRED`).
  - Only `pending_inspection` (`INVALID_RETURN_STATE`). The person who processed the return may inspect (FUN-20); the employee who returned the asset may not (403 `SELF_RETURN`, RET-4).
  - The asset moves Pending inspection → the outcome status and takes the inspected condition (BR-20), with one lifecycle event and one audit row.
- **Acknowledge** `POST /returns/:id/acknowledge` (`returns.acknowledge`): only the employee who returned it (others 404, no employee record 403), once (`ALREADY_ACKNOWLEDGED`). It never blocks inspection (RET-3).
- **Read (RET-5):** `GET /returns` with `status`, `employeeId`, `assetId` filters and paging (`assignments.read` all, `assignments.read.department` the department's employees); `GET /returns/:id` (those, or the returning employee through `assets.read.own`); `GET /me/returns` (`assets.read.own`). Outside the scope → 404 and `authz.denied` is logged.
- **Audit:** `return.create`, `return.inspect`, `return.acknowledge`, each once, with ids, statuses and outcome only; never the free-text notes.

## 1. Database

| Id      | Case                                                                                       | Kind     |
| ------- | ------------------------------------------------------------------------------------------ | -------- |
| RET-D01 | Assignment, processor and inspector must exist (`fk_asset_returns_*`)                      | negative |
| RET-D02 | A second return for the same assignment is refused (`uq_asset_returns_assignment_id`)      | negative |
| RET-D03 | Inspection fields set together, and exactly when completed (`ck_asset_returns_inspection`) | negative |
| RET-D04 | Text fields, when present, are not blank (`ck_asset_returns_text_not_blank`)               | negative |

## 2. Unit

| Id      | Case                                                                                           | Kind              |
| ------- | ---------------------------------------------------------------------------------------------- | ----------------- |
| RET-U01 | Return date: today allowed, tomorrow refused, before allocation refused, allocation day itself | boundary          |
| RET-U02 | Inspection outcome → asset status; `lost` needs notes                                          | positive/negative |
| RET-U03 | Status and outcome mapping both ways                                                           | edge              |
| RET-U04 | Race guards: the assignment or asset changed mid-transaction → 409, nothing written            | edge              |
| RET-U05 | Role grants pinned exactly (plan B.1)                                                          | positive          |

## 3. API integration

| Id      | Case                                                                                                   | Kind              |
| ------- | ------------------------------------------------------------------------------------------------------ | ----------------- |
| RET-I01 | Return → 201 `pending_inspection`, assignment `returned`, asset Pending inspection, one event, one row | positive          |
| RET-I02 | The returned asset cannot be allocated before inspection (BR-19)                                       | negative          |
| RET-I03 | Inspect `available` → `completed`, asset Available with the inspected condition, allocatable again     | positive          |
| RET-I04 | Inspect `maintenance` and `lost` set those statuses; `lost` without notes → 400                        | positive/negative |
| RET-I05 | Returning a pending, cancelled or already returned assignment → 409 `ASSIGNMENT_NOT_ACTIVE`            | negative          |
| RET-I06 | Unknown assignment → 400 `INVALID_ASSIGNMENT`; future date or before allocation → 400                  | negative/boundary |
| RET-I07 | Inspecting twice → 409 `INVALID_RETURN_STATE`                                                          | negative          |
| RET-I08 | Two simultaneous returns of one assignment → exactly one 201                                           | edge              |
| RET-I09 | A failure after the updates rolls back everything                                                      | edge              |
| RET-I10 | Lists filter by status, employee and asset; paging; `/me/returns`                                      | positive          |
| RET-I11 | After a return the employee can be deactivated (FUN-21 counts open assignments only)                   | positive          |
| RET-I12 | Unknown fields (`status`, `inspectedById`) → `VALIDATION_FAILED`                                       | negative          |

## 4. Security

| Id      | Case                                                                                               | Kind     |
| ------- | -------------------------------------------------------------------------------------------------- | -------- |
| RET-S01 | Every endpoint against the five roles, signed out, pending password change and deactivated user    | matrix   |
| RET-S02 | SOD-3: processing the return of one's own asset → 403 `SELF_RETURN`; inspecting it → 403 (RET-4)   | negative |
| RET-S03 | Another employee acknowledging → 404; no employee record → 403; twice → 409 `ALREADY_ACKNOWLEDGED` | negative |
| RET-S04 | An Employee sees only their own returns; another → 404 and `authz.denied` logged                   | negative |
| RET-S05 | A Department Manager sees only returns of its department's employees                               | negative |
| RET-S06 | Wrong origin is refused on every new state-changing endpoint                                       | negative |
| RET-S07 | Audit rows hold no free text from the return or inspection                                         | negative |

## 5. Frontend

| Id      | Case                                                                                            | Kind              |
| ------- | ----------------------------------------------------------------------------------------------- | ----------------- |
| RET-F01 | The return form on an active assignment sends the right body and shows API errors               | positive/negative |
| RET-F02 | The inspection form sends outcome, condition and notes; shows `NOTES_REQUIRED`                  | positive/negative |
| RET-F03 | The returning employee can acknowledge a return; the button is gone once acknowledged           | positive          |
| RET-F04 | The returns list and record show status, outcome and the fields recorded                        | positive          |
| RET-F05 | Navigation shows Returns only to holders of `assignments.read` or `assignments.read.department` | positive          |

## 6. End-to-end

| Id      | Case                                                                                                                        |
| ------- | --------------------------------------------------------------------------------------------------------------------------- |
| RET-E01 | The Asset Manager processes the Employee's return; the asset is Pending inspection and cannot be allocated                  |
| RET-E02 | The Employee acknowledges the return; the Asset Manager inspects it as Available; the asset is Available; audit counts hold |

## 7. Regression and 8. Coverage

All earlier API, web, CI-script and end-to-end checks run unchanged. Coverage floors: 80% lines and 70% branches overall; 90% lines and branches for the new `src/returns` folder, as for `src/assignments`.
