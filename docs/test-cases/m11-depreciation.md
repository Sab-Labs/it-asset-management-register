# M11 — Depreciation: test cases

REQ Module 12; BR-37, BR-38, BR-39; US-54; decisions FUN-14, DEP-1, DPR-1 to DPR-4; RBAC matrix row "Configure and view depreciation"; threats T121 to T126. Tests are written first and run red before the code.

## Design under test

- **Asset columns:** `useful_life_years smallint` (1–50, nullable) and `residual_value numeric(14,2)` (≥ 0, nullable). Check `ck_assets_useful_life` (1–50) and `ck_assets_residual_value`: a residual needs a purchase cost and may not exceed it (BR-38, DPR-2).
- **Category columns:** `default_useful_life_years smallint` (1–50, nullable) and `default_residual_percent numeric(5,2)` (0–100, nullable), with checks `ck_asset_categories_default_life` and `ck_asset_categories_default_residual`.
- **Registration:** a new asset takes the category's useful life, and a residual of cost × percent ÷ 100 rounded to the cent when it has a purchase cost. Without a cost the residual stays empty. Existing assets are never changed by a category edit (DPR-3).
- **Category form (`admin.categories.manage`):** optional `defaultUsefulLifeYears` and `defaultResidualPercent` on create (left out = none) and edit (left out = unchanged; null clears).
- **Settings (`PATCH /assets/:id/depreciation`, `depreciation.manage`, DPR-1):** `usefulLifeYears` (1–50 or null), `residualValue` (amount or null) and the asset's `expectedUpdatedAt`. Residual without a cost or above it → 400 `INVALID_RESIDUAL_VALUE`. Retired asset → 409 `ASSET_RETIRED`. Stale → 409 `STALE_UPDATE`. One `asset.depreciation` audit row with the changed field names; none when nothing changed.
- **Asset edit (DPR-2):** lowering or clearing the purchase cost below an existing residual → 400 `INVALID_RESIDUAL_VALUE`.
- **Read (`GET /assets/:id/depreciation`, `depreciation.read`, asset scope):** `configured`, `missing` (any of `purchaseCost`, `purchaseDate`, `usefulLifeYears`), the settings, `startDate`, `endDate`, `asOf`, `monthsElapsed`, `annualDepreciation`, `accumulatedDepreciation`, `bookValue`, `fullyDepreciated`, and the yearly `schedule` (year, start, end, depreciation, closing book value). Amounts as strings with two decimals.
- **Calculation (pure, DPR-4):** straight line (BR-37); integer cents; full months elapsed from the purchase date to the as-of date (today in the organization time zone, or the retirement date if earlier); accumulated = round(depreciable × months ÷ (life × 12)), at most the depreciable amount; book value = cost − accumulated, never below the residual (BR-38); a missing residual counts as 0; schedule rows by useful-life year, the last absorbing rounding.
- **Permissions:** `depreciation.read` and `depreciation.manage` for Super Admin and Asset Manager.

## 1. Database

| Id      | Case                                                       | Expected        |
| ------- | ---------------------------------------------------------- | --------------- |
| DPR-D01 | Residual above the cost, or a residual with no cost        | Check violation |
| DPR-D02 | Useful life 0 or 51                                        | Check violation |
| DPR-D03 | Category default life 0, default residual −1 % or 100.01 % | Check violation |

## 2. Unit (`depreciation-rules.spec.ts`)

| Id      | Case                                                                           | Expected                                                              |
| ------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| DPR-U01 | Full months: same day, a day short, month-end, leap day, as-of before purchase | 1, 0, 0, correct count, 0                                             |
| DPR-U02 | 1,200.00 cost, 200.00 residual, 5 years: after 0, 1, 18, 60 and 80 months      | Annual 200.00; accumulated 0, 16.67, 300.00, 1,000.00, 1,000.00       |
| DPR-U03 | Book value never below residual; residual equal to cost; zero cost             | Book value = residual; nothing to depreciate; all zero                |
| DPR-U04 | Retired before today                                                           | Stops at the retirement date                                          |
| DPR-U05 | Schedule for 1,000.00 over 3 years                                             | Three rows summing exactly to 1,000.00; last closing book = residual  |
| DPR-U06 | Not configured: missing cost, date or life                                     | `configured` false with the missing names; no figures                 |
| DPR-U07 | Default residual from category percent                                         | 1,234.56 × 10 % = 123.46; no cost → none                              |
| DPR-U08 | Residual rule                                                                  | Null ok; ≤ cost ok; > cost or without cost → `INVALID_RESIDUAL_VALUE` |

## 3. API integration (`depreciation.integration.spec.ts`)

| Id      | Case                                                                 | Expected                                                             |
| ------- | -------------------------------------------------------------------- | -------------------------------------------------------------------- |
| DPR-A01 | Register with category defaults                                      | Asset gets the default life and the cost-based residual              |
| DPR-A02 | Register without cost, or in a category without defaults             | Residual empty; life from the category or empty                      |
| DPR-A03 | Read depreciation of a configured asset                              | 200 with figures for today; schedule of `usefulLifeYears` rows       |
| DPR-A04 | Set life and residual                                                | 200; values stored; one `asset.depreciation` row with field names    |
| DPR-A05 | Residual above cost, or with no cost                                 | 400 `INVALID_RESIDUAL_VALUE`; nothing changed                        |
| DPR-A06 | Asset edit lowering the cost below the residual, or clearing it      | 400 `INVALID_RESIDUAL_VALUE`; edit without that conflict still works |
| DPR-A07 | Stale copy; unchanged values                                         | 409 `STALE_UPDATE`; 200 with no audit row                            |
| DPR-A08 | Retired asset: settings refused; figures stop at the retirement date | 409 `ASSET_RETIRED`; read 200 with `asOf` = retirement date          |
| DPR-A09 | Not configured asset                                                 | 200 `configured: false` with the missing names                       |
| DPR-A10 | Category defaults: create, edit, leave out, clear, out of range      | Stored, kept, cleared; 400 `VALIDATION_FAILED` out of range          |
| DPR-A11 | Unknown asset                                                        | 404                                                                  |

## 4. Security

| Id      | Case                                                                                          | Expected                                                          |
| ------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| DPR-S01 | IT Support, Department Manager, Employee set depreciation; IT Support edits category defaults | 403; nothing changed                                              |
| DPR-S02 | IT Support, Department Manager, Employee read depreciation                                    | 403                                                               |
| DPR-S03 | Anonymous; cross-origin write; malformed id; over-posted body; life 0, 51, 2.5; residual "-1" | 401; 403; 400; 400 `VALIDATION_FAILED`                            |
| DPR-S04 | Audit rows                                                                                    | Field names only, no values                                       |
| DPR-S05 | Permission grants                                                                             | Only SA and AM hold `depreciation.read` and `depreciation.manage` |

## 5. Frontend

| Id      | Case                                                            | Expected                                                    |
| ------- | --------------------------------------------------------------- | ----------------------------------------------------------- |
| DPR-F01 | Depreciation card for `depreciation.read`                       | Annual, accumulated, book value, schedule table             |
| DPR-F02 | Not configured                                                  | Says what is missing                                        |
| DPR-F03 | Settings form for `depreciation.manage`; not on a retired asset | Sends life, residual and `expectedUpdatedAt`; shows errors  |
| DPR-F04 | No card without `depreciation.read`; no request made            | Pass                                                        |
| DPR-F05 | Category form defaults                                          | Sends `defaultUsefulLifeYears` and `defaultResidualPercent` |

## 6. End-to-end (`scripts/e2e/week-3-depreciation.mjs`)

| Id      | Case                                                                                         |
| ------- | -------------------------------------------------------------------------------------------- |
| DPR-E01 | The Asset Manager sets life and residual on the allocated monitor; the figures and page show |
| DPR-E02 | A residual above the cost is refused                                                         |
| DPR-E03 | A Department Manager cannot read or set depreciation                                         |
| DPR-E04 | Exact `asset.depreciation` audit count                                                       |

## 7. Regression

The full API, web and end-to-end suites. Existing pinned permission lists gain the two permissions; the asset edit keeps its contract.

## 8. Coverage

`src/depreciation/` at ≥ 90% lines and branches, added to the Jest thresholds; overall floors unchanged.
