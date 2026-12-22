# Week 2 — User Acceptance Testing

**Purpose:** The developer, as product owner, confirms in the browser that the Week 2 features meet their acceptance criteria (`docs/user-stories.md`): asset registration, documents and photos, search and export, software licences, allocation and returns (US-30 to US-33, US-40 to US-43, LIC-1, LIC-2).
**Build under test:** the working tree of `feature/ui-refresh` on 2026-12-22 (uncommitted; the project is kept locally, PRC-16).
**Environment:** local only. The Docker app at http://localhost:3010, started with all four compose files (README, "Local Azurite"), so documents go to the local Azurite and uploads are scanned by ClamAV. Check that `docker compose ps` shows `clamav` healthy before section B.
**Data:** synthetic only. Use `@example.test` addresses and made-up names. Never enter real people, real email addresses or real passwords. For files, use pictures and PDFs you made yourself, with nothing personal in them.

## How to record results

For each step, write **Pass** or **Fail** in the Result column. For a failure, add what you saw in Notes (a screenshot is enough). A failure stops sign-off. It is fixed under the module-gated rule, then that step and its neighbours are tested again.

"Admin" means `uat-admin` (Super Admin). Use a private browser window for a second user, so both stay signed in.

## Before you start

Week 1 sections A to D must have been run on this database: the five `uat-` users, Finance and Operations, Bengaluru Office, and Uma, Ravi and Omar exist.

| ID      | Steps                                                                                      | Expected                      | Result | Notes |
| ------- | ------------------------------------------------------------------------------------------ | ----------------------------- | ------ | ----- |
| UAT-200 | As admin, Employees → open Ravi Synthetic (`E-101`) → set **Sign-in account** to `uat-emp` | Saved; Ravi shows the account |        |       |
| UAT-201 | Create "Ian Synthetic" (`E-103`) in Finance at Bengaluru, signed in as `uat-it`            | Saved                         |        |       |
| UAT-202 | Settings: check **Require approval for allocations** is off, and note the currency         | Approval off                  |        |       |

## A. Registering assets (US-30, US-33)

| ID      | Story | Steps                                                                                                                                                                                    | Expected                                                                                 | Result | Notes |
| ------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------ | ----- |
| UAT-210 | US-30 | Sign in as `uat-am`. Assets → **Register asset**: category Laptop, name "UAT Laptop 1", serial `UAT-SN-001`, purchase date last month, cost 1200, department Finance, location Bengaluru | Saved; the tag looks like `AST-LAPTOP-000001`; status Available                          |        |       |
| UAT-211 | US-30 | Register "UAT Laptop 2" with serial `uat-sn-001` (lower case)                                                                                                                            | Refused: the serial number is already used                                               |        |       |
| UAT-212 | US-30 | Register "UAT Laptop 2" with serial `UAT-SN-002`; register "UAT Monitor 1" (Monitor, no serial) and "UAT Tablet 1" (Tablet, fill the two Week 1 custom fields)                           | All saved; each category has its own tag series; the tablet shows Screen size and Stylus |        |       |
| UAT-213 | US-30 | Try to register an asset with the warranty end date before its start date, then with a cost of `12.345`                                                                                  | Each refused with a reason                                                               |        |       |
| UAT-214 | US-30 | Open UAT Laptop 1 → **Edit asset**: change the model and remarks                                                                                                                         | Saved; tag, category and status cannot be edited                                         |        |       |
| UAT-215 | US-30 | Open UAT Monitor 1 → **Mark as lost** with a reason, then **Mark as found**                                                                                                              | Status Lost, then Available; both changes appear in History with the reason              |        |       |
| UAT-216 | US-30 | Open UAT Laptop 1 in two tabs. Save an edit in the first, then save a different edit in the second                                                                                       | The second is refused because someone else changed it; nothing is overwritten            |        |       |

## B. Documents and photos (US-31)

| ID      | Story | Steps                                                                                                                       | Expected                                                                                                                 | Result | Notes |
| ------- | ----- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------ | ----- |
| UAT-220 | US-31 | Open Assets                                                                                                                 | A **Photo** column shows each asset's category icon (laptop, monitor, tablet)                                            |        |       |
| UAT-221 | US-31 | Open UAT Laptop 1. At the top, in **Photo**, choose a PNG or JPEG under 5 MB and click **Upload photo**                     | "Photo uploaded."; the photo replaces the icon at the top, and in the Assets list                                        |        |       |
| UAT-222 | US-31 | In **Documents**, upload a PDF as kind Invoice                                                                              | Listed as Invoice; **Download** appears once its status is Ready                                                         |        |       |
| UAT-223 | US-31 | Download the invoice                                                                                                        | The same PDF downloads; it is not opened as a web page                                                                   |        |       |
| UAT-224 | US-31 | Upload a text file renamed to `.pdf`, then a file over 10 MB, then a picture over 5 MB                                      | Each refused with a plain reason; nothing is listed                                                                      |        |       |
| UAT-225 | US-31 | Upload a second photo                                                                                                       | The newest photo is shown at the top; both appear in the image gallery in Documents                                      |        |       |
| UAT-226 | US-31 | **Remove** the newest photo and confirm                                                                                     | It disappears from the list; the earlier photo is shown again                                                            |        |       |
| UAT-227 | US-31 | Click a photo tile in Documents                                                                                             | The full picture opens in a new tab                                                                                      |        |       |
| UAT-228 | US-31 | Optional, needs Docker: `docker compose stop clamav`, upload a photo, then `docker compose start clamav` and wait 5 minutes | While stopped: "Awaiting scan", no picture, and "1 image is waiting for its malware scan."; afterwards the photo appears |        |       |

## C. Search, filter and export (US-32, US-33)

| ID      | Story | Steps                                                                                                | Expected                                                                       | Result | Notes |
| ------- | ----- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------ | ----- |
| UAT-230 | US-32 | Assets: search `UAT-SN`, then filter by category, status, department, location and condition in turn | The list narrows correctly each time; **Clear filters** brings everything back |        |       |
| UAT-231 | US-32 | With the Laptop filter on, click **Export CSV** and open the file                                    | Only the filtered laptops, with the standard columns                           |        |       |
| UAT-232 | US-32 | Edit UAT Laptop 2: set remarks to `=1+1`. Export again and open the file in a spreadsheet            | The cell shows the text `=1+1`; the spreadsheet does not calculate it          |        |       |
| UAT-233 | US-33 | As `uat-dm` (Uma, Finance), open Assets                                                              | Only Finance assets are listed                                                 |        |       |
| UAT-234 | US-33 | As `uat-dm`, open the address of an asset outside Finance (copy it from the admin window)            | Not-found page                                                                 |        |       |
| UAT-235 | US-33 | As `uat-emp` (Ravi), look at the navigation                                                          | **My assets** is there; **Assets** is not                                      |        |       |

## D. Software licences (LIC-1, LIC-2)

| ID      | Steps                                                                                                        | Expected                                                                                     | Result | Notes |
| ------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ------ | ----- |
| UAT-240 | As `uat-am`: Assets → **Software licences** → **Add licence**: "UAT Office Suite", 2 seats, expiry next year | Saved; 2 seats free                                                                          |        |       |
| UAT-241 | Open it and assign seats to Ravi and Uma                                                                     | Both listed under **Current holders**; 0 free                                                |        |       |
| UAT-242 | Try to assign a third seat, then a second seat to Ravi                                                       | Refused: no seat left; Ravi already holds one                                                |        |       |
| UAT-243 | As `uat-emp` (Ravi), open My assets                                                                          | **My software licences** lists UAT Office Suite                                              |        |       |
| UAT-244 | As `uat-am`: **Release** Uma's seat and confirm, then try **Close licence**                                  | Uma moves to **Past holders**; closing is refused while Ravi holds a seat                    |        |       |
| UAT-245 | Release Ravi's seat, then **Close licence**                                                                  | Closed; no new seats can be assigned; the record stays                                       |        |       |
| UAT-246 | As `uat-am`, open **Register asset** and look through the categories                                         | Software License is not offered (the category is inactive): licences have their own register |        |       |

## E. Allocation (US-40, US-41, US-45)

| ID      | Story | Steps                                                                                                           | Expected                                                                                                        | Result | Notes |
| ------- | ----- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------ | ----- |
| UAT-250 | US-40 | As `uat-am`, open UAT Laptop 1 → **Allocate asset**: employee Ravi, today's date, condition Good → **Allocate** | Asset status Reserved; the allocation is "Awaiting acknowledgement"                                             |        |       |
| UAT-251 | US-40 | Open UAT Laptop 2 and try to allocate with tomorrow's date, then with a date before its purchase date           | Each refused with a reason                                                                                      |        |       |
| UAT-252 | US-40 | Open UAT Laptop 1 again                                                                                         | No allocation form: only an Available asset can be allocated                                                    |        |       |
| UAT-253 | US-41 | As `uat-emp` (Ravi), open My assets → **Acknowledge receipt** on UAT Laptop 1                                   | Allocation Active; the asset is Assigned to Ravi                                                                |        |       |
| UAT-254 | US-41 | As `uat-emp`, open UAT Laptop 1 from My assets                                                                  | The asset, its photo **icon** and history are shown; no Documents card and no photo (invoices are confidential) |        |       |
| UAT-255 | US-40 | As `uat-am`, allocate UAT Laptop 2 to Uma, then on its allocation record **Cancel allocation** with a reason    | Cancelled; the asset is Available again                                                                         |        |       |
| UAT-256 | SOD-1 | Link Omar (`E-102`) to `uat-am` as admin. As `uat-am`, try to allocate UAT Monitor 1                            | Omar is not offered as the employee: nobody allocates to themselves                                             |        |       |
| UAT-257 | US-45 | As admin, Settings → turn on **Require approval for allocations**. As `uat-am`, allocate UAT Monitor 1 to Ravi  | Status "Awaiting approval"                                                                                      |        |       |
| UAT-258 | US-45 | As `uat-dm` (Uma), open Assignments → that allocation → **Approve**                                             | Now "Awaiting acknowledgement"                                                                                  |        |       |
| UAT-259 | US-45 | As `uat-am`, allocate UAT Tablet 1 to Uma                                                                       | Refused: no other Finance Department Manager can approve it                                                     |        |       |
| UAT-260 | US-45 | Allocate UAT Tablet 1 to Ian; as `uat-dm`, **Reject** it with a reason. Then turn approval off again            | Rejected; the tablet is Available                                                                               |        |       |
| UAT-261 | US-28 | As admin, open Employees → Ravi                                                                                 | His current and past allocations are listed                                                                     |        |       |
| UAT-262 | —     | Open the allocation record of UAT Laptop 1 → **Print**                                                          | A clean printable page without navigation                                                                       |        |       |

## F. Returns (US-42, US-43)

| ID      | Story | Steps                                                                                                                                                                                                 | Expected                                                                                       | Result | Notes |
| ------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------ | ----- |
| UAT-270 | US-42 | As `uat-emp` (Ravi), acknowledge UAT Monitor 1 from UAT-258 first. As `uat-am`, open its allocation record → **Process return**: today, condition Fair, missing item "cable" → **Complete return**    | A return record "Awaiting inspection"; the asset is Pending inspection                         |        |       |
| UAT-271 | US-42 | Try to process a return dated before the allocation date (on UAT Laptop 1)                                                                                                                            | Refused with a reason                                                                          |        |       |
| UAT-272 | RET-3 | As `uat-emp`, open My assets → **Acknowledge return** on UAT Monitor 1                                                                                                                                | Recorded once; it does not block inspection                                                    |        |       |
| UAT-273 | US-43 | As `uat-am`, open the return → **Inspect returned asset**: outcome Lost with no notes                                                                                                                 | Refused: Lost needs notes                                                                      |        |       |
| UAT-274 | US-43 | Inspect again: outcome Available, condition Fair → **Record inspection**                                                                                                                              | Return Completed; the asset is Available with condition Fair; Ravi's allocation shows Returned |        |       |
| UAT-275 | SOD-3 | As admin, allocate UAT Laptop 2 to Omar (linked to `uat-am` in UAT-256); acknowledge as `uat-am`. As `uat-am`, try to process its return. Then process it as admin, and try to inspect it as `uat-am` | `uat-am` can neither process nor inspect the return of an asset they held; admin can           |        |       |
| UAT-276 | —     | Open Returns as `uat-dm`                                                                                                                                                                              | Only returns of Finance assets and Finance people                                              |        |       |

## G. General checks

| ID      | Steps                                                     | Expected                                                  | Result | Notes |
| ------- | --------------------------------------------------------- | --------------------------------------------------------- | ------ | ----- |
| UAT-280 | Register an asset and allocate it using only the keyboard | Every control is reachable; focus is visible              |        |       |
| UAT-281 | Open Assets and an asset page at phone width              | Usable; the photo and table scroll instead of overflowing |        |       |
| UAT-282 | Read the message from any refusal above                   | Plain language; no code, stack trace or database text     |        |       |

## Sign-off

| Item                        | Value                                                   |
| --------------------------- | ------------------------------------------------------- |
| Steps passed / total        |                                                         |
| Open failures (step ids)    |                                                         |
| Accepted by (name and role) |                                                         |
| Date                        |                                                         |
| Decision                    | ☐ Accepted ☐ Accepted with listed exceptions ☐ Rejected |
