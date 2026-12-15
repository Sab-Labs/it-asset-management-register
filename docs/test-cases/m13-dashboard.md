# M13 — Dashboard: test cases

REQ Module 2; US-61; decisions DSH-1 to DSH-3; RBAC matrix row "Dashboard"; threats T133 to T138. Tests are written first and run red before the code.

## Design under test

- **Endpoint:** `GET /dashboard`, open to any of `assets.read`, `assets.read.department` or `assets.read.own` (every role has one). It takes no parameters; any given are ignored, so none can change the scope (as other parameter-less endpoints do). Read only, not audited.
- **Scope (DSH-1):** every figure is computed by the database inside the caller's asset scope, using the same filter as the asset list. Organization-wide for Super Admin, Asset Manager and IT Support; the department and the assets its employees hold for a Department Manager; own held assets for an Employee. A department scope without a department, or an own scope without an employee record, is refused with 403 (as the asset list does).
- **Summary (DSH-2):** total; available; assigned; in maintenance; retired; lost or damaged (non-retired with status Lost or condition Damaged); warranty nearing expiry (non-retired, ends from today up to the longest reminder interval); warranty expired (non-retired, ended before today). "Today" is in the organization time zone.
- **Status overview:** a count for each of the seven statuses, zeros included, in a fixed order.
- **By category, department and location:** non-retired assets only, grouped by the database, largest first, then by name. Assets with no department or location are grouped as "Not set".
- **Warranty overview:** non-retired assets in fixed bands: expired, 0–30, 31–60, 61–90, over 90 days left, and not recorded.
- **Monthly procurement (DSH-3):** the 12 months up to the current one, oldest first, each with the number of assets bought (retired ones included: it is purchase history) and, for organization-wide scope only, their total cost as a decimal string; otherwise the cost is `null` and `costIncluded` is false. Assets with no purchase date are counted separately. Grouped by purchase day in the database and folded into months, so at most 366 rows are read.
- **Maintenance panel:** only for holders of `maintenance.read` or `maintenance.read.department`, within the maintenance scope (the same filter as the maintenance list): open requests by status (Open, Assigned, In Progress, Pending Parts). Holders of `maintenance.work` also get "assigned to me". Everyone else gets `null`.
- **Web:** the home page (`/`) shows the summary tiles, a status bar chart, category, department and location bars, the warranty bands, the 12-month procurement chart and, when present, the maintenance panel. Charts are SVG from the design system with a table alternative; no chart library. A failed load shows an error; an asset-less scope shows an explanation.

## 1. Database

The dashboard adds no table. Its figures come from existing tables and constraints, so the database layer is covered by:

| Id      | Case                                                                        | Expected                                          |
| ------- | --------------------------------------------------------------------------- | ------------------------------------------------- |
| DSH-D01 | Counts match the rows: a fixed set of assets in every status and condition  | Each figure equals a direct count of those rows   |
| DSH-D02 | An asset with a purchase cost of `0.10` and one of `0.20` in the same month | Total `0.30` exactly (numeric, no floating error) |

## 2. Unit

| Id      | Case                                                                                  | Expected                                                          |
| ------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| DSH-U01 | The 12 months ending in a given month, across a year boundary                         | `2026-02` … `2027-01`, oldest first                               |
| DSH-U02 | Folding purchase days into months; days outside the window; a month with no purchases | Correct counts and sums; outside days ignored; zero row           |
| DSH-U03 | Cost shown only for organization-wide scope                                           | Decimal strings for `all`; `null` otherwise                       |
| DSH-U04 | Warranty bands for 120, 91, 90, 61, 60, 31, 30, 0 and −1 days left                    | Over 90, over 90, 61–90, 61–90, 31–60, 31–60, 0–30, 0–30, expired |
| DSH-U05 | Nearing-expiry window with reminder intervals [90, 60, 30, 0], [14] and []            | 90, 14 and 0 days                                                 |
| DSH-U06 | Status overview with missing statuses                                                 | All seven, zeros filled, fixed order                              |
| DSH-U07 | Maintenance panel: no maintenance read permission; read only; read and work           | `null`; counts with `assignedToMe` null; with it                  |

## 3. API integration

| Id      | Case                                                                                                               | Expected                                                                 |
| ------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| DSH-A01 | Asset Manager, with assets in every status, a damaged one, a retired one and one in another department             | Every summary figure and the status overview exact                       |
| DSH-A02 | Breakdowns by category, department and location                                                                    | Non-retired only; "Not set" groups; largest first, then by name          |
| DSH-A03 | Warranty: ends today, in 30, 90 and 91 days, yesterday, not recorded, and a retired asset with an expired warranty | Bands and nearing/expired counts exact; retired ignored                  |
| DSH-A04 | Procurement: purchases this month, 11 months ago, 12 months ago, in the future, none recorded; a retired asset     | 12 months; the 12-months-ago one left out; retired counted; totals exact |
| DSH-A05 | Maintenance panel for the Asset Manager and for IT Support with two tickets assigned to it                         | Counts by open status; `assignedToMe` 2 for IT Support only              |
| DSH-A06 | The figures are grouped by the database                                                                            | No per-asset rows are read (repository unit check)                       |
| DSH-A07 | No assets at all                                                                                                   | Every count 0; 12 months of zeros                                        |

## 4. Security

| Id      | Case                                                                                                                                     | Expected                                                  |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| DSH-S01 | Department Manager: assets of the department, assets held by its employees, and another department's assets; Employee: held and not held | Only in-scope assets counted in every figure              |
| DSH-S02 | Procurement cost for the Department Manager and the Employee                                                                             | `null` in every month; `costIncluded` false               |
| DSH-S03 | Department Manager with no department; Employee with no employee record                                                                  | 403                                                       |
| DSH-S04 | Department Manager's maintenance panel; Employee's panel                                                                                 | Only the department's tickets; `null` for the Employee    |
| DSH-S05 | Anonymous; pending password change; a user with no asset read permission                                                                 | 401; 403; 403                                             |
| DSH-S06 | A Department Manager adds `departmentId` and `scope` query parameters                                                                    | 200; the same figures as without them                     |
| DSH-S07 | The response                                                                                                                             | No employee names, asset names, serials or per-asset rows |

## 5. Frontend

| Id      | Case                                     | Expected                                                                                   |
| ------- | ---------------------------------------- | ------------------------------------------------------------------------------------------ |
| DSH-F01 | Home page with organization-wide figures | Summary tiles, every chart with its table, procurement cost shown                          |
| DSH-F02 | Home page for a department or own scope  | Scope named; cost column absent                                                            |
| DSH-F03 | Maintenance panel present and absent     | Shown with its counts; hidden when `null`                                                  |
| DSH-F04 | Dashboard load fails; 403                | An error message; the access-denied message                                                |
| DSH-F05 | No assets in scope                       | An explanation instead of empty charts                                                     |
| DSH-F06 | Bar chart component                      | Bars proportional to the largest value; zero values; accessible name and table alternative |

## 6. End-to-end

| Id      | Case                                                                                                           |
| ------- | -------------------------------------------------------------------------------------------------------------- |
| DSH-E01 | After the earlier scenarios, the Asset Manager's dashboard totals equal the asset list's total for each status |
| DSH-E02 | The Department Manager's and the Employee's totals are smaller and show no procurement cost                    |
| DSH-E03 | The home page renders the dashboard for the Asset Manager and the Employee                                     |

## 7. Regression and 8. Coverage

Every earlier suite and end-to-end check passes. `src/dashboard/` has a 90% line and branch floor.
