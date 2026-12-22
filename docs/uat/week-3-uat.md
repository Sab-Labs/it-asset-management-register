# Week 3 — User Acceptance Testing

**Purpose:** The developer, as product owner, confirms in the browser that the Week 3 features meet their acceptance criteria (`docs/user-stories.md`): transfers, warranty and AMC, maintenance, retirement and disposal, the lifecycle view, depreciation and notifications (US-44, US-45, US-50 to US-54, US-60).
**Build under test:** the working tree of `feature/ui-refresh` on 2026-12-22 (uncommitted; the project is kept locally, PRC-16).
**Environment:** local only. The Docker app at http://localhost:3010, started with all four compose files (README, "Local Azurite"), with ClamAV running.
**Data:** synthetic only. Use `@example.test` addresses and made-up names. Never enter real people, real email addresses or real passwords.

## How to record results

For each step, write **Pass** or **Fail** in the Result column. For a failure, add what you saw in Notes (a screenshot is enough). A failure stops sign-off. It is fixed under the module-gated rule, then that step and its neighbours are tested again.

"Admin" means `uat-admin` (Super Admin). Use a private browser window for a second user, so both stay signed in.

## Before you start

Week 2 must have been run on this database. You need: Ravi (`uat-emp`) holding UAT Laptop 1; Ian (`uat-it`) and Omar (`uat-am`) linked to their accounts; UAT Monitor 1 and UAT Tablet 1 Available; allocation approval off.

| ID      | Steps                                                                                                                          | Expected         | Result | Notes |
| ------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------- | ------ | ----- |
| UAT-300 | As admin, create department "Operations" employee "Priya Synthetic" (`E-104`), no sign-in account                              | Saved            |        |       |
| UAT-301 | As `uat-am`, register "UAT Laptop 3" (Laptop, Finance, Bengaluru, cost 1000, purchased a year ago, warranty ending in 20 days) | Saved; Available |        |       |

## A. Transfers (US-44, US-45)

| ID      | Story | Steps                                                                                                                                                           | Expected                                                                                              | Result | Notes |
| ------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------ | ----- |
| UAT-310 | US-44 | As `uat-am`, open UAT Laptop 1 (held by Ravi) → **Transfer asset**: **To another employee**, receiving employee Uma, today, reason "Role change" → **Transfer** | The transfer waits for Uma; Ravi still holds the laptop                                               |        |       |
| UAT-311 | US-44 | As `uat-dm` (Uma), open My assets → **Incoming transfers** → **Acknowledge receipt**                                                                            | Uma now holds UAT Laptop 1; Ravi's allocation is closed; both show in the laptop's History            |        |       |
| UAT-312 | US-44 | As `uat-am`, open UAT Monitor 1 (not held) → **To another department**: Operations                                                                              | Done straight away; the monitor's department is Operations                                            |        |       |
| UAT-313 | US-44 | Transfer UAT Monitor 1 **To another location**, then try **To another employee** on it                                                                          | The location changes; the employee option is not offered for an asset nobody holds                    |        |       |
| UAT-314 | US-44 | Start a transfer of UAT Laptop 1 to Ravi, then **Cancel transfer**                                                                                              | Cancelled; Uma keeps the laptop                                                                       |        |       |
| UAT-315 | US-45 | As admin, turn on **Require approval for allocations**. As `uat-am`, transfer UAT Laptop 1 from Uma to Ian                                                      | "Awaiting approval"                                                                                   |        |       |
| UAT-316 | US-45 | As `uat-dm` (Uma), open Transfers → that transfer → **Reject** with a reason                                                                                    | Rejected; Uma keeps the laptop. (A manager can never approve a transfer to themselves: SELF_APPROVAL) |        |       |
| UAT-317 | US-45 | As admin, turn approval off again                                                                                                                               | Off                                                                                                   |        |       |
| UAT-318 | US-44 | As `uat-dm`, open Transfers                                                                                                                                     | Only transfers that touch Finance                                                                     |        |       |

## B. Warranty and AMC (US-50)

| ID      | Story | Steps                                                                                                                                                                       | Expected                                         | Result | Notes |
| ------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------ | ----- |
| UAT-320 | US-50 | As `uat-am`, open **Warranty and AMC** → **Warranties expiring**                                                                                                            | UAT Laptop 3 is listed with 20 days left         |        |       |
| UAT-321 | US-50 | Open UAT Laptop 3 → **Warranty and AMC** card → **Add AMC contract**: vendor "UAT Service Co", reference `AMC-001`, start today, end next year, cost 150 → **Add contract** | Saved and listed on the asset                    |        |       |
| UAT-322 | US-50 | Add a second contract whose dates overlap the first                                                                                                                         | Refused: contracts on one asset may not overlap  |        |       |
| UAT-323 | US-50 | Add a contract whose end date is before its start date                                                                                                                      | Refused with a reason                            |        |       |
| UAT-324 | US-50 | Edit the first contract: end it in 15 days → **Save contract**. Open **AMC renewals due**                                                                                   | UAT Laptop 3 is listed                           |        |       |
| UAT-325 | US-50 | As `uat-it`, open UAT Laptop 3                                                                                                                                              | The contract is visible; no add or edit controls |        |       |

## C. Maintenance (US-51, US-52)

| ID      | Story | Steps                                                                                                                                 | Expected                                                                                           | Result | Notes |
| ------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------ | ----- |
| UAT-330 | US-51 | As `uat-dm` (Uma, holding UAT Laptop 1), open My assets → **Report a problem**: "Screen flickers", priority High → **Report problem** | A request is created with status Open; the laptop stays Assigned                                   |        |       |
| UAT-331 | US-51 | Report a second problem on the same laptop                                                                                            | Refused: the asset already has an open request                                                     |        |       |
| UAT-332 | US-51 | As `uat-emp` (Ravi, who no longer holds it), try to report a problem on UAT Laptop 1                                                  | Not offered: only the holder or IT can report                                                      |        |       |
| UAT-333 | US-52 | As `uat-am`, open Maintenance → the request → **Assign**: technician Ian → **Confirm assignment**                                     | Assigned to Ian                                                                                    |        |       |
| UAT-334 | US-52 | As `uat-it` (Ian), open the request → **Start work**                                                                                  | In progress; the laptop's status is Maintenance                                                    |        |       |
| UAT-335 | US-52 | While it is in maintenance, as `uat-am` try to transfer UAT Laptop 1                                                                  | Refused: maintenance is in progress                                                                |        |       |
| UAT-336 | US-52 | As `uat-it`, **Wait for parts**, then **Resume work**; upload a PDF service report on the request                                     | Each change is recorded; the report is listed on the request and not on the asset's Documents card |        |       |
| UAT-337 | US-52 | **Complete**: today, resolution "Replaced panel", repair cost 80, provider "UAT Service Co", condition Good → **Confirm completion**  | Completed; the laptop is Assigned to Uma again with condition Good                                 |        |       |
| UAT-338 | US-52 | Report a problem on UAT Monitor 1 as `uat-it`, then as `uat-am` **Cancel request** with a reason                                      | Cancelled; the monitor stays Available                                                             |        |       |
| UAT-339 | US-52 | As `uat-it`, report a problem on UAT Tablet 1 and leave it unassigned; open it again as `uat-it`                                      | No **Start work**: IT Support works only on requests assigned to them                              |        |       |

## D. Retirement and disposal (US-53)

| ID      | Story | Steps                                                                                                                    | Expected                                                                | Result | Notes |
| ------- | ----- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | ------ | ----- |
| UAT-340 | US-53 | As `uat-am`, open UAT Laptop 1 (held by Uma) and look for **Retire asset**                                               | Not possible while someone holds it                                     |        |       |
| UAT-341 | US-53 | Open UAT Tablet 1 (open request from UAT-339) → **Retire asset**: reason "Beyond repair", today → **Confirm retirement** | Retired; the open maintenance request is cancelled with "Asset retired" |        |       |
| UAT-342 | US-53 | On the retired tablet, look for edit, allocate, transfer, report a problem and AMC                                       | None is offered; uploading a document is still possible                 |        |       |
| UAT-343 | US-53 | **Record disposal**: method Recycled, today, value 0 → **Save disposal**                                                 | The **Retirement** card shows the reason, dates and disposal            |        |       |
| UAT-344 | US-53 | Try a retirement date in the future on another asset                                                                     | Refused with a reason                                                   |        |       |

## E. Lifecycle and depreciation (US-54, US-60)

| ID      | Story | Steps                                                                                                          | Expected                                                                                                              | Result | Notes |
| ------- | ----- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------ | ----- |
| UAT-350 | US-54 | Open UAT Laptop 1 → **Lifecycle** card                                                                         | Nine stages from Procurement to Retirement; the stages it went through (allocation, transfer, maintenance) are marked |        |       |
| UAT-351 | US-60 | Open UAT Laptop 3 → **Depreciation settings**: useful life 4 years, residual value 100 → **Save depreciation** | Book value and accumulated depreciation are shown, with a yearly schedule ending at 100                               |        |       |
| UAT-352 | US-60 | Set the residual value to 2000 (more than the cost)                                                            | Refused with a reason                                                                                                 |        |       |
| UAT-353 | US-60 | As `uat-dm`, open UAT Laptop 3                                                                                 | Depreciation figures are visible; no settings form                                                                    |        |       |

## F. Notifications

| ID      | Steps                                                          | Expected                                                                                       | Result | Notes |
| ------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------ | ----- |
| UAT-360 | As `uat-dm` (Uma), open **Notifications**                      | Entries for the transfer to her and her maintenance request; an unread count in the navigation |        |       |
| UAT-361 | **Mark read** on one, then **Mark all read**                   | The count drops, then disappears                                                               |        |       |
| UAT-362 | As `uat-it`, open Notifications                                | The maintenance assignment from UAT-333 is listed; nothing about other people's allocations    |        |       |
| UAT-363 | As `uat-am` the next morning (after 06:00), open Notifications | Warranty expiry for UAT Laptop 3 and the AMC renewal from UAT-324                              |        |       |

## G. General checks

| ID      | Steps                                                                   | Expected                                              | Result | Notes |
| ------- | ----------------------------------------------------------------------- | ----------------------------------------------------- | ------ | ----- |
| UAT-370 | Run a transfer and a maintenance request using only the keyboard        | Every control is reachable; focus is visible          |        |       |
| UAT-371 | Open a maintenance request and the Warranty and AMC page at phone width | Usable without sideways scrolling of the whole page   |        |       |
| UAT-372 | Read the message from any refusal above                                 | Plain language; no code, stack trace or database text |        |       |

## Sign-off

| Item                        | Value                                                   |
| --------------------------- | ------------------------------------------------------- |
| Steps passed / total        |                                                         |
| Open failures (step ids)    |                                                         |
| Accepted by (name and role) |                                                         |
| Date                        |                                                         |
| Decision                    | ☐ Accepted ☐ Accepted with listed exceptions ☐ Rejected |
