# M2a — Asset register: test cases

Module 4 (REQ §6), FUN-11, FUN-17, FUN-25; threats T43, T55–T57, T59, T66–T70. Tests are written first and run red before the code.

## Design under test

- **Tables:**
  - `assets`: all REQ Module 4 fields, plus `custom_values` (jsonb) and `created_by_id`.
  - `asset_tag_sequences`: one counter row per category.
  - `asset_lifecycle_events`: one row per status change.
- **Enums:**
  - `asset_condition`: new, good, fair, damaged.
  - `asset_status`: available, reserved, assigned, pending_inspection, maintenance, retired, lost (FUN-11). M2a only uses available and lost.
- **Tag** = `<settings prefix>-<category code>-<6-digit sequence>`, for example `AST-LAPTOP-000001`. It is generated inside the create transaction, and nobody can set or change it.
- **Category** is chosen at registration and cannot change later, because the tag embeds its code.
- **Serial number** is optional. When present it is unique, ignoring case (`uq_assets_serial_number_upper`, partial).
- **Purchase cost** is a decimal string with up to 12 digits and 2 decimals, stored as `numeric(14,2)` ≥ 0.
- **Dates** (`purchaseDate`, warranty start and end) are `YYYY-MM-DD`. The warranty end may not be before its start.
- **Custom values** follow the category's custom field definitions: no unknown keys, required keys present, and each value of the right type.
- **Permissions:**
  - `assets.read`: Super Admin, Asset Manager, IT Support.
  - `assets.read.department`: Department Manager.
  - `assets.manage`: Super Admin, Asset Manager.
  - `assets.read.own` arrives in M4, when assignments exist.
- **Scope:**
  - Holders of `assets.read` see every asset.
  - A Department Manager sees assets whose department is theirs. A Department Manager with no department gets 403, because their scope can't be determined.
  - A record outside the caller's scope gets 404 and writes an `authz.denied` log event.
- **Endpoints:**
  - `GET /assets`, `POST /assets`;
  - `GET /assets/:id`, `PATCH /assets/:id`;
  - `PATCH /assets/:id/status` (Available ↔ Lost, with a reason);
  - `GET /assets/:id/history`.

## 1. Database (AST-D)

| ID      | Case                                                                 | Expected                                                    |
| ------- | -------------------------------------------------------------------- | ----------------------------------------------------------- |
| AST-D01 | Two assets with the same tag                                         | `uq_assets_asset_tag`                                       |
| AST-D02 | Serials `abc-1` and `ABC-1`                                          | `uq_assets_serial_number_upper`                             |
| AST-D03 | Two assets with no serial number                                     | both accepted                                               |
| AST-D04 | Negative purchase cost                                               | `ck_assets_purchase_cost_nonnegative`                       |
| AST-D05 | Warranty end before start                                            | `ck_assets_warranty_dates`                                  |
| AST-D06 | Blank name or blank tag                                              | `ck_assets_name_not_blank`, `ck_assets_asset_tag_not_blank` |
| AST-D07 | `custom_values` that is not a JSON object                            | `ck_assets_custom_values_object`                            |
| AST-D08 | Unknown category, location, department or creator                    | `fk_assets_*`                                               |
| AST-D09 | Deleting a category that assets use                                  | refused (`Restrict`)                                        |
| AST-D10 | Lifecycle event for an unknown asset                                 | `fk_asset_lifecycle_events_asset_id`                        |
| AST-D11 | Tag sequence counter below 1                                         | `ck_asset_tag_sequences_last_value_positive`                |
| AST-D12 | An asset and its lifecycle row written in one transaction that fails | neither row exists                                          |

## 2. Unit (AST-U)

| ID      | Case                                                                | Expected                                                                                                                                                                                                  |
| ------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AST-U01 | `formatAssetTag('AST', 'LAPTOP', 7)`                                | `AST-LAPTOP-000007`; a sequence of 1,000,000 is not padded or cut                                                                                                                                         |
| AST-U02 | `resolveAssetScope` with `assets.read`                              | all                                                                                                                                                                                                       |
| AST-U03 | `resolveAssetScope` with `assets.read.department` and a department  | that department                                                                                                                                                                                           |
| AST-U04 | `resolveAssetScope` with `assets.read.department` and no department | 403                                                                                                                                                                                                       |
| AST-U05 | `resolveAssetScope` with neither permission                         | 403                                                                                                                                                                                                       |
| AST-U06 | `isVisible(scope, asset)`                                           | all sees all; a department sees only matching assets, never assets with no department                                                                                                                     |
| AST-U07 | `canChangeStatus`                                                   | available→lost and lost→available allowed; every other pair (including same → same) refused                                                                                                               |
| AST-U08 | `validateCustomValues`                                              | accepts valid values of each type; refuses an unknown key, a missing required key, the wrong type, an impossible date, a non-finite number, text over 500 characters; optional keys may be absent or null |
| AST-U09 | `isValidCost`                                                       | `0`, `0.5`, `1250.00`, `999999999999.99` accepted; `-1`, `1.234`, `1e3`, `''`, `1,000` and 13 integer digits refused                                                                                      |
| AST-U10 | Warranty rule                                                       | end before start → `INVALID_WARRANTY_DATES`; the same day is accepted; either date alone is accepted                                                                                                      |

## 3. API integration (AST-I)

| ID      | Case                                                                                                                                                                       | Expected                                                                            |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| AST-I01 | Create with every field                                                                                                                                                    | 201; tag `AST-<code>-000001`; status available; `createdAt`, `updatedAt`            |
| AST-I02 | Create with only the required fields (name, category, condition)                                                                                                           | 201; optional fields null; `customValues` `{}`                                      |
| AST-I03 | Second asset in the same category; first in another category                                                                                                               | `…-000002`; `…-000001`                                                              |
| AST-I04 | Settings prefix changed to `IT` before create                                                                                                                              | tag starts `IT-`                                                                    |
| AST-I05 | 20 parallel creates in one category                                                                                                                                        | 20 distinct tags 000001–000020                                                      |
| AST-I06 | Create writes one lifecycle row (none → available) and one `asset.create` audit row                                                                                        | yes                                                                                 |
| AST-I07 | Duplicate serial, ignoring case                                                                                                                                            | 409 `SERIAL_TAKEN`                                                                  |
| AST-I08 | Inactive or unknown category; inactive location or department                                                                                                              | 400 `INVALID_CATEGORY`, `INVALID_LOCATION`, `INVALID_DEPARTMENT`                    |
| AST-I09 | Warranty end before start                                                                                                                                                  | 400 `INVALID_WARRANTY_DATES`                                                        |
| AST-I10 | Custom values against the category definitions                                                                                                                             | 400 `INVALID_CUSTOM_VALUES` for each bad case; valid values stored                  |
| AST-I11 | Validation: blank name, 201-character name, bad cost, bad date, bad condition, non-UUID ids                                                                                | 400 `VALIDATION_FAILED`                                                             |
| AST-I12 | List: paging, search (tag, name, serial, manufacturer, model), filters (status, category, department, location, condition), sort (assetTag, name, purchaseDate, createdAt) | correct items and totals                                                            |
| AST-I13 | Get by id; unknown id; non-UUID id                                                                                                                                         | 200; 404; 400                                                                       |
| AST-I14 | Edit every editable field                                                                                                                                                  | 200; one `asset.update` audit row naming the changed fields                         |
| AST-I15 | Edit from a stale copy; two simultaneous edits from one copy                                                                                                               | 409 `STALE_UPDATE`; one 200 and one 409                                             |
| AST-I16 | Edit leaves tag, category, status and creator unchanged                                                                                                                    | yes                                                                                 |
| AST-I17 | Mark lost with a reason, then found                                                                                                                                        | 200 each; two lifecycle rows with reasons; two `asset.status` audit rows            |
| AST-I18 | Status change to anything else, or to the current status                                                                                                                   | 409 `INVALID_STATUS_TRANSITION`                                                     |
| AST-I19 | Status change without a reason, or with a reason over 500 characters                                                                                                       | 400                                                                                 |
| AST-I20 | History lists the lifecycle rows newest first, with the actor's email                                                                                                      | yes                                                                                 |
| AST-I21 | Settings: changing the currency once an asset has a purchase cost (T64)                                                                                                    | 409 `CURRENCY_IN_USE`; allowed while no asset has a cost; other settings still save |

## 4. Security (AST-S)

| ID      | Case                                                                                          | Expected                                                                                    |
| ------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| AST-S01 | Role matrix for each endpoint (5 roles)                                                       | reads: SA, AM, IT 200; DM 200 in scope; Employee 403. Writes: SA, AM 200 or 201; others 403 |
| AST-S02 | Anonymous; pending password change; deactivated user; foreign origin on a write               | 401; 403; 401; 403                                                                          |
| AST-S03 | A Department Manager reads an asset of another department, or one with no department          | 404, plus an `authz.denied` log event                                                       |
| AST-S04 | A Department Manager's list ignores a `departmentId` filter for another department            | only their own department's assets, or none                                                 |
| AST-S05 | A Department Manager with no department                                                       | 403 on list and get                                                                         |
| AST-S06 | Mass assignment: `assetTag`, `status`, `id`, `createdById`, `categoryId` on edit, `createdAt` | 400 `VALIDATION_FAILED`; nothing stored                                                     |
| AST-S07 | Markup, SQL text and emoji in text fields                                                     | stored literally and returned as text                                                       |
| AST-S08 | Error bodies                                                                                  | stable code and trace id; no SQL, stack trace or table names                                |
| AST-S09 | Over-sized body                                                                               | 413                                                                                         |
| AST-S10 | Audit rows hold no cost, serial or invoice values                                             | changed-field names only                                                                    |

## 5. Frontend (AST-F)

| ID      | Case                                                                                               | Expected                                                         |
| ------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| AST-F01 | Asset form shows labelled fields, the category's custom fields and their types                     | yes                                                              |
| AST-F02 | Form sends exact field names; empty optional fields as null; cost as a string; custom values typed | yes                                                              |
| AST-F03 | Changing the category on the create form swaps the custom fields                                   | yes                                                              |
| AST-F04 | Edit form has no category, tag or status controls, and sends `expectedUpdatedAt`                   | yes                                                              |
| AST-F05 | API errors are shown: validation details, `SERIAL_TAKEN`, `STALE_UPDATE`, `FORBIDDEN`              | readable alert                                                   |
| AST-F06 | The save button is disabled while saving                                                           | yes                                                              |
| AST-F07 | Status panel: "Mark as lost" needs a reason, then sends it; a lost asset offers "Mark as found"    | yes                                                              |
| AST-F08 | Cost and date formatting helpers                                                                   | `1250.00` shown with the organization's currency; null shows `—` |
| AST-F09 | Navigation shows Assets to `assets.read` or `assets.read.department` holders only                  | yes                                                              |

## 6. E2E (AST-E)

| ID      | Case                                                                                    | Expected       |
| ------- | --------------------------------------------------------------------------------------- | -------------- |
| AST-E01 | Asset Manager registers an asset through the API and opens `/assets` and `/assets/<id>` | 200; tag shown |
| AST-E02 | The Employee gets 403 on `/assets` (API) and sees the access-denied page                | yes            |
| AST-E03 | Asset Manager marks the asset lost, then found; history shows both                      | yes            |
| AST-E04 | Audit: exactly one `asset.create` and two `asset.status` rows for the run               | yes            |

## 7. Regression (AST-R)

All Week 1 and M1 suites and end-to-end checks pass unchanged, except for pinned grant lists, which gain the approved asset permissions.

## 8. Coverage (AST-C)

- `src/assets/**` has a 90% line and 90% branch floor, because it holds the scope resolver and the status machine.
- Global floors stay at 80% lines and 70% branches; web at 80% / 70%.
