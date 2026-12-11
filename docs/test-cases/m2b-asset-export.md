# M2b — Asset export: test cases

REQ Module 4 ("export the register"), BR-42, US-32; plan A.6, C.8; threats T71–T74. Tests are written first and run red before the code.

## Design under test

- **Endpoint:** `GET /api/v1/assets/export`, permission `assets.export` (Super Admin, Asset Manager), and the caller's asset read scope on top.
- **Filters:** the same as the list (`search`, `status`, `condition`, `categoryId`, `departmentId`, `locationId`, `sortBy`, `sortDirection`), without paging.
- **Columns:** optional `columns`, a comma-separated list from a fixed allow-list (`assetTag`, `name`, `category`, `status`, `condition`, `manufacturer`, `model`, `serialNumber`, `purchaseDate`, `purchaseCost`, `vendor`, `invoiceNumber`, `warrantyStartDate`, `warrantyEndDate`, `amcDetails`, `location`, `department`, `description`, `remarks`, `createdAt`). Default: all, in that order. Unknown or repeated names are `VALIDATION_FAILED`. Custom values are not exported (they differ per category; EXP-1).
- **Format:** UTF-8 with a byte-order mark, CRLF line ends, a header row of readable labels. Cells holding a comma, quote, CR or LF are quoted, with quotes doubled. A cell starting with `=`, `+`, `-`, `@`, tab or CR is prefixed with `'` so spreadsheets don't run it as a formula.
- **Cap:** more than 5,000 matching rows → 409 `EXPORT_TOO_LARGE`, nothing exported.
- **Headers:** `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="assets-YYYY-MM-DD.csv"`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`.
- **Audit:** one `asset.export` row per successful export, with the row count, the column names and the names of the filters used, never their values. A refused export writes none.

## 1. Database

No schema change. EXP-D01: the export reads through the same select as the list; covered by the existing asset constraints.

## 2. Unit

| Id      | Case                                                                                                                                     | Kind     |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| EXP-U01 | Plain values are written unquoted; null and empty become an empty cell                                                                   | positive |
| EXP-U02 | Comma, double quote, CR and LF are quoted, quotes doubled                                                                                | edge     |
| EXP-U03 | Each of `=`, `+`, `-`, `@`, tab, CR at the start gets a `'` prefix; the same characters later in the value do not                        | security |
| EXP-U04 | A neutralised value that also needs quoting is both prefixed and quoted                                                                  | edge     |
| EXP-U05 | The document starts with the BOM, uses CRLF and ends with CRLF                                                                           | positive |
| EXP-U06 | Column parsing: default all in order; a chosen subset keeps the caller's order                                                           | positive |
| EXP-U07 | Column parsing refuses unknown names, repeats, empty items and more names than exist                                                     | negative |
| EXP-U08 | Rows map assets to cells: cost with 2 decimals, dates `YYYY-MM-DD`, status and condition labels, category, location and department names | positive |
| EXP-U09 | Use case: over the cap → `EXPORT_TOO_LARGE` and no audit row                                                                             | negative |
| EXP-U10 | Use case: a department-scoped caller gets their department forced; another department gives an empty file                                | security |
| EXP-U11 | Use case: no read scope → 403                                                                                                            | security |

## 3. API integration

| Id      | Case                                                                                             | Kind     |
| ------- | ------------------------------------------------------------------------------------------------ | -------- |
| EXP-I01 | Asset Manager exports all assets: 200, CSV headers, BOM, header row and one row per asset        | positive |
| EXP-I02 | Filters (status, category, search) narrow the rows exactly as the list does                      | positive |
| EXP-I03 | `columns=assetTag,purchaseCost` gives exactly those two columns                                  | positive |
| EXP-I04 | A name holding `=HYPERLINK(...)` is exported as `'=HYPERLINK(...)`, quoted where needed          | security |
| EXP-I05 | No matching assets → header row only                                                             | edge     |
| EXP-I06 | 5,001 matching assets → 409 `EXPORT_TOO_LARGE`; exactly 5,000 → 200 with 5,000 rows              | boundary |
| EXP-I07 | Unknown column, repeated column, bad filter value, unknown query field → 400 `VALIDATION_FAILED` | negative |
| EXP-I08 | One `asset.export` audit row with count, columns and filter names; no values                     | positive |
| EXP-I09 | `/assets/export` is not mistaken for an asset id                                                 | edge     |

## 4. Security

| Id      | Case                                                                                 | Expected                                 |
| ------- | ------------------------------------------------------------------------------------ | ---------------------------------------- |
| EXP-S01 | Super Admin, Asset Manager                                                           | 200                                      |
| EXP-S02 | IT Support, Department Manager, Employee                                             | 403, `authz.denied` logged, no audit row |
| EXP-S03 | Anonymous                                                                            | 401                                      |
| EXP-S04 | Pending password change                                                              | 403 `PASSWORD_CHANGE_REQUIRED`           |
| EXP-S05 | Deactivated user                                                                     | 401                                      |
| EXP-S06 | Error bodies carry only `code`, `message`, `traceId` (plus `details` for validation) | contract                                 |

## 5. Frontend

| Id      | Case                                                                              | Kind     |
| ------- | --------------------------------------------------------------------------------- | -------- |
| EXP-F01 | The export link carries the current filters and points at `/api/v1/assets/export` | positive |
| EXP-F02 | The link is shown only with `assets.export`                                       | security |
| EXP-F03 | The design-system download link renders a plain anchor with `download`            | positive |

## 6. E2E

EXP-E01: the Asset Manager downloads the export through the web origin and finds the e2e asset's tag; the Department Manager gets 403. Audit count `asset.export SUCCESS` = 1.

## 7. Regression

All API, web, CI-script and e2e suites from Week 1, M1 and M2a.

## 8. Coverage

API ≥ 80% lines and 70% branches overall; `src/assets` keeps its 90% floor.
