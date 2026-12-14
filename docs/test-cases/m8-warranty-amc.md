# M8 — Warranty and AMC: test cases

REQ Module 9 (warranty and AMC), BR-12, BR-26; US-50; decisions WAR-1, SET-1; RBAC matrix row "Manage warranty and AMC" (SA, AM full; IT read; DM and EMP none); threats T97 to T103. Tests are written first and run red before the code. Notifications (BR-27, NOT-1) are M12.

## Design under test

- **Warranty on the asset (WAR-1):** two new optional asset fields, `warrantyProvider` (≤ 200) and `warrantyReference` (≤ 100), edited with the asset (`assets.manage`), alongside the existing start and end dates (end not before start, BR-12).
- **Table `asset_amc_contracts`:** asset; vendor (1–200, required); contract reference (1–100, required); start and end dates (end not before start); cost (`numeric(14,2)`, optional, not negative); notes (≤ 1,000, optional); created by; created and updated times. No delete: history is kept. Contracts of one asset may not overlap (`AMC_OVERLAP`, checked in a serializable transaction).
- **Contracts API:** `GET /assets/:id/warranty` (`assets.read`) returns the asset's warranty with its expiry state and its contracts, latest end first, each with its expiry state; `POST /assets/:id/amc-contracts` and `PATCH /assets/:id/amc-contracts/:contractId` (`warranty.manage`; PATCH replaces every field and needs `expectedUpdatedAt`, `STALE_UPDATE` otherwise). Unknown asset or contract, or a contract of another asset: 404.
- **Expiry state (BR-26):** from the end date, today in the organization's time zone, and the reminder days in settings (SET-1). `daysLeft = end − today`. `expired` when `daysLeft < 0`; `expiring` when `0 ≤ daysLeft ≤ max(reminder days)`; otherwise `active`. An expiring item also names its reminder interval: the smallest configured interval not below `daysLeft` (on the expiry day, interval 0).
- **Expiry views** (`assets.read`): `GET /warranties/expiring?state=expiring|expired` lists assets by warranty end; `GET /amc/expiring?state=due|expired` lists each asset's latest contract (latest end date) when it is due for renewal or has expired. Both paged; `expiring` and `due` soonest first, `expired` most recent first.
- **Permission:** new `warranty.manage`, granted to Super Admin and Asset Manager. IT Support reads through `assets.read`; Department Manager and Employee get 403 on the views and the contract list.
- **Audit:** `amc.create` and `amc.update` once each, with ids and dates only; never notes or cost.
- **Web:** warranty provider and reference in the asset form; a "Warranty and AMC" card on the asset page (warranty state, contract history, add and edit for `warranty.manage`); `/warranty` with "Expiring soon", "Expired" and "AMC renewals due" tabs; a Warranty link for `assets.read`.

## 1. Database

| Id      | Case                                                               | Kind     |
| ------- | ------------------------------------------------------------------ | -------- |
| WAR-D01 | Contract asset and creator must exist (`fk_asset_amc_contracts_*`) | negative |
| WAR-D02 | End before start refused (`ck_asset_amc_contracts_dates`)          | negative |
| WAR-D03 | Negative cost refused (`ck_asset_amc_contracts_cost`)              | negative |
| WAR-D04 | Blank vendor or reference refused (`ck_asset_amc_contracts_text`)  | negative |
| WAR-D05 | Same-day contract (start = end) accepted                           | boundary |
| WAR-D06 | Asset warranty provider and reference stored and nullable          | positive |

## 2. Unit

| Id      | Case                                                                                                       | Kind              |
| ------- | ---------------------------------------------------------------------------------------------------------- | ----------------- |
| WAR-U01 | Expiry state at max interval, max + 1, 0 (expiry day), −1, and between intervals                           | boundary          |
| WAR-U02 | Reminder interval chosen: 90/60/30/0 at 75 → 90, 60 → 60, 1 → 30, 0 → 0; unsorted and custom intervals     | positive          |
| WAR-U03 | Empty reminder list: expiring only on the expiry day                                                       | edge              |
| WAR-U04 | Days counted across a month end and a leap day                                                             | boundary          |
| WAR-U05 | Overlap test: touching on one day overlaps; adjacent days do not; contained; same contract ignored on edit | positive/negative |
| WAR-U06 | Window dates for the views: expiring from today to today + max; expired before today                       | positive          |

## 3. API integration

| Id      | Case                                                                                                                                                                  | Kind              |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| WAR-A01 | Create a contract: 201, stored fields, cost as a decimal string, one `amc.create` audit row                                                                           | positive          |
| WAR-A02 | Read an asset's warranty and contracts, latest end first, with expiry states; no contracts and no warranty end date                                                   | positive          |
| WAR-A03 | Edit with the current `expectedUpdatedAt`: 200, one `amc.update` row; with an old one: 409 `STALE_UPDATE`                                                             | positive/negative |
| WAR-A04 | Overlapping create or edit: 409 `AMC_OVERLAP`; adjacent contract accepted                                                                                             | negative          |
| WAR-A05 | Two simultaneous overlapping creates: exactly one 201                                                                                                                 | negative          |
| WAR-A06 | End before start, bad date, negative or malformed cost, over-long text: 400                                                                                           | negative          |
| WAR-A07 | Unknown asset, unknown contract, contract of another asset, malformed id: 404 / 400                                                                                   | negative          |
| WAR-A08 | Asset warranty provider and reference saved on create; an edit must send them (left out → 400), and null clears them                                                  | positive          |
| WAR-A09 | Warranty view: expiring and expired states, days left and interval, window edges, assets without an end date left out, settings reminder days honoured after a change | positive/boundary |
| WAR-A10 | AMC view: only each asset's latest contract; renewed contract (later one exists) not due; due and expired                                                             | positive          |
| WAR-A11 | Today is taken in the organization's time zone                                                                                                                        | boundary          |
| WAR-A12 | Paging and ordering of both views                                                                                                                                     | positive          |

## 4. Security

| Id      | Case                                                                                         | Kind     |
| ------- | -------------------------------------------------------------------------------------------- | -------- |
| WAR-S01 | Matrix: each endpoint against the five roles, anonymous (401), pending password change (403) | negative |
| WAR-S02 | Create and edit only with `warranty.manage` (SA, AM); IT Support 403; DM and EMP 403         | negative |
| WAR-S03 | Views and contract list: SA, AM, IT 200; DM and EMP 403                                      | negative |
| WAR-S04 | Unknown fields (`assetId`, `createdById`, `id`) refused (400)                                | negative |
| WAR-S05 | Audit rows hold ids and dates only: no notes, no cost                                        | negative |
| WAR-S06 | `warranty.manage` pinned per role in `role-definitions.spec.ts`                              | negative |
| WAR-S07 | Writes from another origin refused (403)                                                     | negative |

## 5. Frontend

| Id      | Case                                                                                               | Kind              |
| ------- | -------------------------------------------------------------------------------------------------- | ----------------- |
| WAR-F01 | Asset form sends warranty provider and reference                                                   | positive          |
| WAR-F02 | Contract form: create and edit bodies; `AMC_OVERLAP`, `STALE_UPDATE` and validation messages shown | positive/negative |
| WAR-F03 | Expiry badge text per state and days left                                                          | positive          |
| WAR-F04 | Asset page card: warranty details and contract history; add and edit only with `warranty.manage`   | positive          |
| WAR-F05 | `/warranty` tabs, empty states, 403 for a Department Manager, paging links keep the tab            | positive/negative |
| WAR-F06 | Warranty nav link only with `assets.read`                                                          | positive          |

## 6. End to end

| Id      | Case                                                                                               | Kind     |
| ------- | -------------------------------------------------------------------------------------------------- | -------- |
| WAR-E01 | Asset Manager records a warranty expiring in 20 days; it appears under "expiring" with interval 30 | positive |
| WAR-E02 | Asset Manager adds an AMC contract; an overlapping one is refused; it appears under renewals due   | positive |
| WAR-E03 | IT Support reads the views; Department Manager and Employee get 403                                | negative |
| WAR-E04 | `/warranty` page answers 200 for the admin and the audit has exactly one `amc.create`              | positive |

## 7. Regression

All earlier API, web and end-to-end checks pass unchanged, except the pinned role-permission lists, which gain `warranty.manage` for SA and AM.

## 8. Coverage

Whole API 80/70 and web 80/70; `src/warranty/` added to the API's 90/90 floors.
