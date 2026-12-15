# M14a — Reports and export: test cases

REQ Module 14; decisions RPT-1 to RPT-3, EXP-1, XLS-1, PRC-14; RBAC matrix row "Reports"; threats T139 to T145. Tests are written first and run red before the code.

## Design under test

- **Permissions (RPT-1):** `reports.read` (Super Admin, Asset Manager): all 14, organization-wide. `reports.read.department` (Department Manager): all 14 within the department's asset scope (its assets and what its people hold). `reports.maintenance` (IT Support): the Maintenance History report only, organization-wide. Employees: none. History reports follow the asset's current scope.
- **Endpoints:**
  - `GET /reports`: the reports the caller may run (`id`, `title`, `description`, `dateFilter`), in REQ order. Any report permission; none → 403.
  - `GET /reports/:reportId`: `{ id, title, dateFilter, columns: [{ key, label, type }], rows: [ { key: value } ], page, pageSize, totalItems, totalPages }`, at most 100 rows a page. Unknown id → 404; a report the caller may not run → 403.
  - `GET /reports/:reportId/export?format=csv|xlsx`: the whole filtered report as a file, at most 5,000 rows (more → 409 `EXPORT_TOO_LARGE`, counted before rows are read). Audited as `report.export` with report id, format, row count and filter names (never values). Not audited: viewing.
- **Filters (all reports, all optional):** `dateFrom`, `dateTo` (YYYY-MM-DD, inclusive, on the report's own date field; from after to → 400), `categoryId`, `departmentId`, `locationId` (UUIDs, on the asset), `status` (an asset status, on the asset's current status). Unknown fields → 400. Filters are ANDed inside the scope.
- **Cell types:** `text`, `date` (YYYY-MM-DD), `money` (decimal string, the organization currency), `number`. Empty cells are null.
- **Formats:** CSV as the asset export (UTF-8 byte-order mark, CRLF, RFC 4180 quoting, formula cells neutralised). Excel (`.xlsx`, XLS-1): one sheet, a header row, text as inline strings (neutralised the same way), numbers and money as numbers, dates as text; zipped with Node's own deflate and CRC-32. File name `<report-id>-<YYYY-MM-DD>.<csv|xlsx>`.
- **Print view (web):** the report page has a Print button; the navigation, filters, paging and buttons are hidden when printed, leaving the title, the applied filters and the table.

| #   | Id                     | Rows                             | Date filter on    | Order                            |
| --- | ---------------------- | -------------------------------- | ----------------- | -------------------------------- |
| 1   | `asset-register`       | Every asset                      | Purchase date     | Asset tag                        |
| 2   | `assets-by-category`   | Every asset                      | Purchase date     | Category, then asset tag         |
| 3   | `assets-by-department` | Every asset                      | Purchase date     | Department (none last), then tag |
| 4   | `assets-by-location`   | Every asset                      | Purchase date     | Location (none last), then tag   |
| 5   | `assigned-assets`      | Assets with an active assignment | Allocation date   | Asset tag                        |
| 6   | `available-assets`     | Assets with status Available     | Purchase date     | Asset tag                        |
| 7   | `allocation-history`   | Every allocation                 | Allocation date   | Allocation date, newest first    |
| 8   | `return-history`       | Every return                     | Return date       | Return date, newest first        |
| 9   | `transfer-history`     | Every transfer                   | Transfer date     | Transfer date, newest first      |
| 10  | `warranty-expiry`      | Assets with a warranty end date  | Warranty end date | Warranty end date, soonest first |
| 11  | `amc-expiry`           | Every AMC contract               | Contract end date | End date, soonest first          |
| 12  | `maintenance-history`  | Every maintenance request        | Date raised       | Date raised, newest first        |
| 13  | `depreciation`         | Every asset                      | Purchase date     | Asset tag                        |
| 14  | `retired-assets`       | Every retirement                 | Retirement date   | Retirement date, newest first    |

Columns per report are listed in `report-definitions.ts` and the API contract; every report starts from the asset tag and name, and money columns appear for every scope (RPT-2).

## 1. Database

No table is added. Covered by:

| Id      | Case                                                              | Expected                                      |
| ------- | ----------------------------------------------------------------- | --------------------------------------------- |
| RPT-D01 | Each report against a fixed data set                              | Exactly the rows the definition describes     |
| RPT-D02 | Money totals and depreciation figures read from `numeric` columns | Exact decimal strings, no floating-point loss |

## 2. Unit

| Id      | Case                                                                                              | Expected                                                                         |
| ------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| RPT-U01 | Report access: each permission against each report                                                | `reports.read` all, department all, maintenance only one                         |
| RPT-U02 | Report list for each permission                                                                   | The allowed reports in REQ order                                                 |
| RPT-U03 | Filter checks: from after to, a malformed date                                                    | 400                                                                              |
| RPT-U04 | Excel writer: a workbook with text, numbers, money, dates, empty cells, quotes, `<`, `&`, Unicode | A valid zip (signatures, CRC-32, sizes); the sheet XML escaped; numbers as `<v>` |
| RPT-U05 | Formula-like text in CSV and Excel (`=`, `+`, `-`, `@`, tab, CR)                                  | Neutralised with a leading apostrophe in both                                    |
| RPT-U06 | Depreciation row: configured, not configured                                                      | Figures as of today; blank cells when not configured                             |

## 3. API integration

| Id      | Case                                                                                 | Expected                                                          |
| ------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| RPT-A01 | Asset reports 1–6 and 13 over a fixed set (every status, no department, no location) | Right rows, order and cells                                       |
| RPT-A02 | History reports 7–9, 12 and 14                                                       | Right rows, newest first, with employee and asset names           |
| RPT-A03 | Expiry reports 10 and 11 with ended, ending and later dates                          | Soonest first; days left (negative when ended)                    |
| RPT-A04 | Each filter alone, and combined, on its report's own date field                      | Only matching rows                                                |
| RPT-A05 | Paging: page size 2 over 5 rows; page past the end                                   | Correct pages and totals; an empty last page                      |
| RPT-A06 | CSV export of a report with filters                                                  | Same rows as on screen; header labels; byte-order mark; file name |
| RPT-A07 | Excel export of the same report                                                      | A workbook whose sheet holds the same header and rows             |
| RPT-A08 | Export over 5,000 rows                                                               | 409 `EXPORT_TOO_LARGE`, no audit row                              |
| RPT-A09 | Page size over 100                                                                   | 400                                                               |

## 4. Security

| Id      | Case                                                                                                                | Expected                                           |
| ------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| RPT-S01 | Employee: list, view, export; IT Support: register and maintenance history; Department Manager without a department | 403; 403 and 200; 403                              |
| RPT-S02 | Department Manager: register, allocation history and export                                                         | Only the department's assets and held assets       |
| RPT-S03 | Department Manager filters by another department                                                                    | No rows (narrowed, never widened)                  |
| RPT-S04 | Unknown report id; unknown format; unknown query field; malformed ids and dates                                     | 404; 400; 400; 400                                 |
| RPT-S05 | An asset named `=HYPERLINK("x")` exported to CSV and Excel                                                          | The cell starts with an apostrophe in both         |
| RPT-S06 | Export audit row                                                                                                    | Report, format, row count, filter names; no values |
| RPT-S07 | Anonymous; pending password change                                                                                  | 401; 403                                           |

## 5. Frontend

| Id      | Case                                                                 | Expected                                                       |
| ------- | -------------------------------------------------------------------- | -------------------------------------------------------------- |
| RPT-F01 | `/reports` lists the caller's reports; none → access denied          | Links to each report                                           |
| RPT-F02 | A report page: filters, table with formatted dates and money, paging | Values formatted; empty cells shown as a dash                  |
| RPT-F03 | Export and print controls                                            | CSV and Excel links carry the filters; Print calls the browser |
| RPT-F04 | Empty result; unknown report; refused report                         | An explanation; not found; access denied                       |
| RPT-F05 | Reports link in the navigation                                       | Shown for any report permission only                           |

## 6. End-to-end

| Id      | Case                                                                                          |
| ------- | --------------------------------------------------------------------------------------------- |
| RPT-E01 | The Asset Manager runs every report; the register's total equals the asset list's             |
| RPT-E02 | The Department Manager's register equals what they can list; IT Support gets maintenance only |
| RPT-E03 | CSV and Excel exports download with the right type and signature, and are audited             |
| RPT-E04 | The reports page and a report page render                                                     |

## 7. Regression and 8. Coverage

Every earlier suite and end-to-end check passes. `src/reports/` has a 90% line and branch floor.
