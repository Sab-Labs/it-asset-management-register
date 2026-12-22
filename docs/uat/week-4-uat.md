# Week 4 — User Acceptance Testing

**Purpose:** The developer, as product owner, confirms in the browser that the Week 4 features meet their acceptance criteria (`docs/user-stories.md`): the dashboard, the 14 reports with downloads and printing, the audit log and organization settings (US-61 to US-64), then takes one end-to-end pass through the whole register before sign-off.
**Build under test:** the working tree of `feature/ui-refresh` on 2026-12-22 (uncommitted; the project is kept locally, PRC-16).
**Environment:** local only. The Docker app at http://localhost:3010, started with all four compose files (README, "Local Azurite"), with ClamAV running.
**Data:** synthetic only. Use `@example.test` addresses and made-up names. Never enter real people, real email addresses or real passwords. Downloaded reports contain the synthetic data only; delete them when you are done.

## How to record results

For each step, write **Pass** or **Fail** in the Result column. For a failure, add what you saw in Notes (a screenshot is enough). A failure stops sign-off. It is fixed under the module-gated rule, then that step and its neighbours are tested again.

"Admin" means `uat-admin` (Super Admin). Use a private browser window for a second user, so both stay signed in.

## Before you start

Weeks 2 and 3 must have been run on this database, so every report has rows: allocations, returns, transfers, maintenance, AMC, depreciation and a retired asset.

## A. Dashboard (US-61)

| ID      | Story | Steps                                                               | Expected                                                                                                         | Result | Notes |
| ------- | ----- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------ | ----- |
| UAT-400 | US-61 | Sign in as `uat-am` and open **Dashboard**                          | "Organization-wide asset overview as of <date>."; totals by status match the Assets list filtered by each status |        |       |
| UAT-401 | US-61 | Check **Breakdowns** and **Open maintenance requests**              | Counts by category, department and location add up to the total; open requests match the Maintenance page        |        |       |
| UAT-402 | US-61 | Sign in as `uat-dm` and open Dashboard                              | "Asset overview for your department and its team as of <date>."; Operations assets are not counted               |        |       |
| UAT-403 | US-61 | Sign in as `uat-emp` and open Dashboard                             | "Overview of the assets assigned to you as of <date>."; no organization totals                                   |        |       |
| UAT-404 | US-61 | As `uat-am`, allocate an Available asset, then reload the dashboard | Available drops by one and Reserved rises by one                                                                 |        |       |

## B. Reports (US-62, US-63)

| ID      | Story | Steps                                                                                                                | Expected                                                                                                                   | Result | Notes |
| ------- | ----- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------ | ----- |
| UAT-410 | US-62 | As `uat-am`, open **Reports**                                                                                        | All 14 reports are listed, from Complete asset register to Retired and disposed assets                                     |        |       |
| UAT-411 | US-62 | Open **Complete asset register**, filter by category Laptop                                                          | Only laptops; the count matches the Assets list with the same filter                                                       |        |       |
| UAT-412 | US-62 | Open in turn: Assets by category, by department, by location; Assigned assets; Available assets                      | Each matches what the Assets list shows                                                                                    |        |       |
| UAT-413 | US-62 | Open Asset allocation history, Asset return history and Asset transfer history                                       | The Week 2 and Week 3 allocations, the UAT Monitor 1 return and the UAT Laptop 1 transfers are there with dates and people |        |       |
| UAT-414 | US-62 | Open Warranty expiry and AMC expiry                                                                                  | UAT Laptop 3 appears in both                                                                                               |        |       |
| UAT-415 | US-62 | Open Maintenance history                                                                                             | The completed and cancelled requests from Week 3, with the repair cost 80                                                  |        |       |
| UAT-416 | US-62 | Open Depreciation                                                                                                    | UAT Laptop 3 shows the same book value as its asset page                                                                   |        |       |
| UAT-417 | US-62 | Open Retired and disposed assets                                                                                     | UAT Tablet 1 with reason, date and the Recycled disposal                                                                   |        |       |
| UAT-418 | US-63 | On any report, **Download CSV** and **Download Excel**, then open both                                               | Same rows and columns as on screen; dates and money readable; the Excel file opens without a repair warning                |        |       |
| UAT-419 | US-63 | Give an asset the remarks `=HYPERLINK("http://example.test")`, download the register as CSV and Excel, and open both | The cell shows the text; the spreadsheet does not turn it into a formula or link                                           |        |       |
| UAT-420 | US-63 | On any report, **Print**                                                                                             | A clean printable page with the report title and filters, without navigation                                               |        |       |
| UAT-421 | US-62 | As `uat-dm`, open Reports and the Complete asset register                                                            | Only Finance assets and Finance people's assets                                                                            |        |       |
| UAT-422 | US-62 | As `uat-it`, open Reports                                                                                            | Only Maintenance history is offered                                                                                        |        |       |
| UAT-423 | US-62 | As `uat-emp`, look for Reports, then type `/reports` in the address bar                                              | Not in the navigation; the page says you do not have access                                                                |        |       |

## C. Audit log (US-64)

| ID      | Story | Steps                                                                          | Expected                                                                                      | Result | Notes |
| ------- | ----- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | ------ | ----- |
| UAT-430 | US-64 | As admin, open **Audit log**                                                   | Newest first; each row shows when, who, what and which record                                 |        |       |
| UAT-431 | US-64 | Filter by the `uat-am` user, then by action (allocation), then by a date range | The list narrows correctly each time                                                          |        |       |
| UAT-432 | US-64 | Open one row                                                                   | Before and after values; **Back to the audit log** returns to the filtered list               |        |       |
| UAT-433 | US-64 | Find the downloads of the Week 2 invoice                                       | Listed as document downloads; viewing photos on the asset page is not listed (decision DOC-6) |        |       |
| UAT-434 | US-64 | Look for any way to edit or delete an audit row                                | None                                                                                          |        |       |
| UAT-435 | US-64 | Search the audit log for password changes from Week 1                          | Recorded, but no password or hash appears anywhere                                            |        |       |
| UAT-436 | US-64 | As `uat-am`, type `/audit-log` in the address bar                              | The page says you do not have access                                                          |        |       |

## D. Organization settings

| ID      | Steps                                                                                            | Expected                                                                               | Result | Notes |
| ------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | ------ | ----- |
| UAT-440 | As admin, open **Settings** → change the organization name → **Save settings**                   | Saved; the new name shows in the header                                                |        |       |
| UAT-441 | **Upload logo** with a small PNG (under 512 KB), then **Replace logo**, then **Remove logo**     | The logo appears, changes, then the default mark comes back                            |        |       |
| UAT-442 | Try to upload an SVG, then a PNG over 512 KB, as the logo                                        | Each refused: only PNG or JPEG up to 512 KB                                            |        |       |
| UAT-443 | Set the warranty reminder days to `30, 7`, save, and open Warranty and AMC → Warranties expiring | Assets whose warranty ends within 30 days are listed; restore the old value afterwards |        |       |
| UAT-444 | Change the asset tag prefix, register an asset, then change the prefix back                      | The new asset uses the new prefix; existing tags do not change                         |        |       |
| UAT-445 | As `uat-am`, try to open Settings                                                                | The page says you do not have access                                                   |        |       |

## E. End-to-end pass

One asset through its whole life, to check the modules work together.

| ID      | Steps                                                                                                                               | Expected                                             | Result | Notes |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------ | ----- |
| UAT-450 | As `uat-am`: register "UAT E2E Phone" (Mobile Phone), upload a photo and an invoice, allocate it to Ravi; as `uat-emp`, acknowledge | Photo shown; the phone is Assigned to Ravi           |        |       |
| UAT-451 | As `uat-emp`, report a problem; as `uat-am`, assign Ian; as `uat-it`, start and complete the work                                   | The phone returns to Assigned                        |        |       |
| UAT-452 | As `uat-am`, transfer it to Uma; as `uat-dm`, acknowledge; then process its return and inspect it as Available                      | Available, held by nobody                            |        |       |
| UAT-453 | Retire it and record its disposal as Sold, value 50                                                                                 | Retired                                              |        |       |
| UAT-454 | Open the phone's History and Lifecycle cards, the Retired and disposed assets report and the audit log filtered to the phone        | Every step above is there, in order, with who did it |        |       |

## F. General checks

| ID      | Steps                                                                                                                      | Expected                                                                                                     | Result | Notes |
| ------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------ | ----- |
| UAT-460 | Use the dashboard, one report and the audit log using only the keyboard                                                    | Every control is reachable; focus is visible                                                                 |        |       |
| UAT-461 | Open the dashboard and a report at phone width                                                                             | Usable; wide tables scroll inside their card                                                                 |        |       |
| UAT-462 | Stop the API container (`docker compose stop api`), reload an asset page, then start it again (`docker compose start api`) | "This page could not be loaded" with at most a reference id, and **Try again**; no stack trace or error text |        |       |
| UAT-463 | Sign out, then press the browser's Back button                                                                             | No signed-in page is shown again                                                                             |        |       |

## Sign-off

This sign-off closes UAT for the whole project, together with the Week 1, 2 and 3 scripts.

| Item                          | Value                                                   |
| ----------------------------- | ------------------------------------------------------- |
| Steps passed / total (Week 4) |                                                         |
| Weeks 1–3 signed off (dates)  |                                                         |
| Open failures (step ids)      |                                                         |
| Accepted by (name and role)   |                                                         |
| Date                          |                                                         |
| Decision                      | ☐ Accepted ☐ Accepted with listed exceptions ☐ Rejected |
