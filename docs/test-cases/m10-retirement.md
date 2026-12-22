# M10 — Lifecycle and retirement: test cases

REQ Module 11; BR-34, BR-35, BR-36; US-53; decisions FUN-22, RTR-1 to RTR-5; RBAC matrix row "Retire and dispose"; threats T114 to T120. Tests are written first and run red before the code.

## Design under test

- **Table `asset_retirements`:** one per asset (`uq_asset_retirements_asset_id`): reason (1–500), retirement date, disposal method (`sold`, `donated`, `recycled`, `scrapped`, `returned_to_vendor`, `other`), disposal date, disposal value (`numeric(14,2)`, ≥ 0), notes (≤ 1,000), retired by, created and updated times. Checks: disposal date not before retirement date; disposal value ≥ 0; text not blank.
- **`inspection_outcome` gains `retired`** (RTR-1). A manual inspection still accepts only available, maintenance and lost.
- **Retire (`POST /assets/:assetId/retirement`, `assets.retire`):** body reason, retirement date, optional disposal method, date, value and notes, and the asset's `expectedUpdatedAt`. Allowed from Available, Pending Inspection, Maintenance and Lost (FUN-22). Reserved or Assigned → 409 `ASSET_HELD` (BR-36). Retired → 409 `ASSET_RETIRED`. Retirement date not in the future in the organization's time zone (`INVALID_RETIREMENT_DATE`). Stale asset → 409 `STALE_UPDATE`.
- **In the same serializable transaction:**
  - a return waiting for inspection is completed with outcome `retired`, the condition reported when it was returned, and the retiring user as inspector (RTR-1);
  - an open maintenance request is cancelled with the reason "Asset retired" and a maintenance event (RTR-5);
  - the asset moves to Retired with a lifecycle row carrying the reason (BR-33);
  - one `asset.retire` audit row: ids, from status, whether disposal was recorded, and the ids of the closed return or cancelled request. Never the reason, notes or value.
- **Disposal later (`PATCH /assets/:assetId/retirement`, `assets.retire`, RTR-2):** disposal method, date and value (each nullable) and the retirement's `expectedUpdatedAt`. Disposal date not before the retirement date and not in the future (`INVALID_DISPOSAL_DATE`). One `asset.disposal` audit row with the changed field names.
- **Read (`GET /assets/:assetId/retirement`):** anyone who can read the asset (asset scope); 404 when not retired or outside scope.
- **Frozen after retirement (RTR-3):** `PATCH /assets/:id`, AMC create and update, and location or department transfers answer 409 `ASSET_RETIRED`. Allocation (`ASSET_NOT_AVAILABLE`), status changes (`INVALID_STATUS_TRANSITION`), maintenance (`ASSET_NOT_SERVICEABLE`) and employee transfers (`ASSET_NOT_HELD`) already refuse. Document upload stays allowed. History, documents and the record stay readable (BR-34).
- **Lifecycle (`GET /assets/:assetId/lifecycle`, RTR-4):** the nine REQ stages derived from the purchase date, the registration time and the lifecycle events, each with the time it was first reached or null, plus the current stage from the status (Lost has none).
- **Permission:** `assets.retire` for Super Admin and Asset Manager.

## 1. Database

| Id      | Case                                    | Expected                                  |
| ------- | --------------------------------------- | ----------------------------------------- |
| RTR-D01 | Second retirement row for one asset     | Unique violation                          |
| RTR-D02 | Disposal date before retirement date    | Check violation                           |
| RTR-D03 | Negative disposal value                 | Check violation                           |
| RTR-D04 | Blank reason                            | Check violation                           |
| RTR-D05 | Return completed with outcome `retired` | Accepted by `ck_asset_returns_inspection` |

## 2. Unit

| Id      | Case                                                                                                           | Expected                                                                                                                                                         |
| ------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RTR-U01 | `assertRetirable` for every status                                                                             | Available, Pending Inspection, Maintenance, Lost pass; Reserved and Assigned `ASSET_HELD`; Retired `ASSET_RETIRED`                                               |
| RTR-U02 | Retirement date today, past, tomorrow                                                                          | Today and past pass; tomorrow `INVALID_RETIREMENT_DATE`                                                                                                          |
| RTR-U03 | Disposal date before retirement, equal, after, future                                                          | Before and future `INVALID_DISPOSAL_DATE`; equal and after pass                                                                                                  |
| RTR-U04 | Lifecycle stages from events: never allocated; allocated and used; returned and reallocated; repaired; retired | Each stage with its first time, the rest null                                                                                                                    |
| RTR-U05 | Current stage per status                                                                                       | available → available, reserved → allocation, assigned → active_usage, pending_inspection → return, maintenance → maintenance, retired → retirement, lost → null |
| RTR-U06 | Race: the asset status write loses                                                                             | 409 `STALE_UPDATE`, nothing written                                                                                                                              |

## 3. API integration

| Id      | Case                                                                        | Expected                                                                            |
| ------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| RTR-A01 | Retire an Available asset with disposal details                             | 201; asset Retired; lifecycle row; retirement row; one audit row                    |
| RTR-A02 | Retire a Lost asset without disposal                                        | 201; disposal fields null                                                           |
| RTR-A03 | Retire from Pending Inspection                                              | 201; the return is completed with outcome `retired`; it leaves the inspection queue |
| RTR-A04 | Retire from Maintenance with a request In Progress                          | 201; the request is Cancelled with "Asset retired" and an event                     |
| RTR-A05 | Retire an Available asset with an Open request                              | 201; the request is Cancelled                                                       |
| RTR-A06 | Retire an Assigned or Reserved asset                                        | 409 `ASSET_HELD`                                                                    |
| RTR-A07 | Retire twice                                                                | 409 `ASSET_RETIRED`                                                                 |
| RTR-A08 | Stale `expectedUpdatedAt`                                                   | 409 `STALE_UPDATE`                                                                  |
| RTR-A09 | Future retirement date                                                      | 400 `INVALID_RETIREMENT_DATE`                                                       |
| RTR-A10 | Record disposal later, then change it                                       | 200; `asset.disposal` audit rows; stale copy 409                                    |
| RTR-A11 | Disposal date before retirement                                             | 400 `INVALID_DISPOSAL_DATE`                                                         |
| RTR-A12 | Disposal on an asset that is not retired                                    | 404                                                                                 |
| RTR-A13 | Edit, AMC create, location transfer, department transfer of a retired asset | 409 `ASSET_RETIRED`                                                                 |
| RTR-A14 | Allocate, mark found, raise maintenance for a retired asset                 | 409 with the existing codes                                                         |
| RTR-A15 | Upload a document to a retired asset                                        | 201 (quarantined)                                                                   |
| RTR-A16 | History, documents, warranty and retirement still read after retirement     | 200                                                                                 |
| RTR-A17 | Lifecycle of a retired asset that was allocated, returned and repaired      | Stages with times; current `retirement`                                             |
| RTR-A18 | Two retirements at once                                                     | Exactly one 201                                                                     |
| RTR-A19 | Audit failure mid-retirement                                                | Rolled back: asset, return, request unchanged                                       |
| RTR-A20 | Retire a held asset that is in repair (H-01)                                | 409 `ASSET_HELD`; asset, assignment and ticket unchanged; no audit row              |
| RTR-A21 | Retire an asset in repair with a pending approval or acknowledgement (H-01) | 409 `ASSET_HELD`; nothing written                                                   |

## 4. Security

| Id      | Case                                                            | Expected                 |
| ------- | --------------------------------------------------------------- | ------------------------ |
| RTR-S01 | Retire and disposal as IT Support, Department Manager, Employee | 403                      |
| RTR-S02 | Anonymous; pending password change; deactivated user            | 401, 403, 401            |
| RTR-S03 | Read retirement or lifecycle outside the asset scope            | 404                      |
| RTR-S04 | Unknown fields (`status`, `retiredById`)                        | 400 `VALIDATION_FAILED`  |
| RTR-S05 | Malformed asset id                                              | 400                      |
| RTR-S06 | Cross-origin write                                              | 403 `ORIGIN_NOT_ALLOWED` |
| RTR-S07 | Audit rows hold no reason, notes or value                       | Pass                     |

## 5. Frontend

| Id      | Case                                                                                       | Expected                                                                                                                          |
| ------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| RTR-F01 | Retire form: reason required, date, optional disposal; sends the body; shows server errors | Pass                                                                                                                              |
| RTR-F02 | Disposal form on a retired asset                                                           | Sends PATCH with `expectedUpdatedAt`                                                                                              |
| RTR-F03 | Asset page of a retired asset                                                              | Retirement card; no edit, status, allocate, transfer, report or contract forms; documents upload still offered to `assets.manage` |
| RTR-F04 | Asset page offers Retire only for `assets.retire` and a retirable status                   | Pass                                                                                                                              |
| RTR-F05 | Lifecycle card                                                                             | Nine stages, reached ones with dates, current stage marked                                                                        |
| RTR-F06 | Return record with outcome `retired`                                                       | Labelled "Retired"                                                                                                                |

## 6. E2E

| Id      | Case                                                                                                       |
| ------- | ---------------------------------------------------------------------------------------------------------- |
| RTR-E01 | The Asset Manager retires an available asset with disposal details; the asset page shows Retirement        |
| RTR-E02 | Allocation and edit of the retired asset are refused                                                       |
| RTR-E03 | Disposal recorded later                                                                                    |
| RTR-E04 | A Department Manager and an Employee cannot retire; exact `asset.retire` and `asset.disposal` audit counts |

## 7. Regression and 8. Coverage

All earlier suites and e2e checks pass. `src/retirements` at least 90% lines and branches.
