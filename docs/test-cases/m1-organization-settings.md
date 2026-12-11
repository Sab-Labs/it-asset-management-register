# M1 — Organization settings: test cases

**Status:** Written on 2026-12-10, before any M1 code, for the developer's review. Each case becomes a failing test first. The test results are filled in at the M1 gate.
**Requirements:** REQ §3.1 "Manage organization settings"; FUN-16 (contents), FUN-13 (approval setting, off by default); REQ Module 9, "notification intervals should be configurable"; US-64.
**Threats:** T57, T58 and T61–T65 in [module-03-assets-threat-model.md](../security/module-03-assets-threat-model.md). **ASVS:** V2, V8 and V16 rows in [asvs-mapping.md](../security/asvs-mapping.md) §1a.

## 1. What M1 builds

**Table `organization_settings`:** one row only.

| Column                        | Type              | Rule                                                                                                                           |
| ----------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `id`                          | `smallint`, `pk_` | Always 1: `ck_organization_settings_singleton`                                                                                 |
| `name`                        | `varchar(200)`    | Not blank: `ck_organization_settings_name_not_blank`                                                                           |
| `currency`                    | `char(3)`         | `^[A-Z]{3}$` in the database; an ISO 4217 code known to the runtime in the API                                                 |
| `time_zone`                   | `varchar(64)`     | Not blank in the database; an IANA zone known to the runtime in the API                                                        |
| `asset_tag_prefix`            | `varchar(10)`     | `^[A-Z0-9]{1,10}$` in both                                                                                                     |
| `allocation_approval_enabled` | `boolean`         | Default `false` (FUN-13)                                                                                                       |
| `warranty_reminder_days`      | `smallint[]`      | 1–6 values, each 0–365, no nulls (database); distinct, stored in descending order (API). Default `{90,60,30,0}` (REQ Module 9) |
| `created_at`, `updated_at`    | `timestamptz(3)`  | `updated_at` drives the stale-update check                                                                                     |

The migration inserts the default row. The seed restores it if it is missing and never overwrites it.

**API:**

| Endpoint                 | Permission                            | Behaviour                                                                                                |
| ------------------------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/settings`   | `settings.read` (every role)          | Returns the settings                                                                                     |
| `PATCH /api/v1/settings` | `admin.settings.manage` (Super Admin) | Every field is required, plus `expectedUpdatedAt`; unknown fields refused; one audit row per real change |

**Web:** a `/settings` page. A Super Admin sees an edit form; other roles see the values read-only. The navigation link shows only to holders of `admin.settings.manage`.

## 2. Test cases

Kinds: **+** positive, **−** negative, **E** edge case.

### Layer 1 — Database (`test/database-schema.integration.spec.ts`)

| ID      | Kind | Case                                                          | Expected                                         |
| ------- | ---- | ------------------------------------------------------------- | ------------------------------------------------ |
| SET-D01 | +    | After migrations, exactly one row exists with the defaults    | `id = 1`, approval off, `{90,60,30,0}`           |
| SET-D02 | −    | Insert a second row with `id = 2`                             | Rejected by `ck_organization_settings_singleton` |
| SET-D03 | −    | Insert a second row with `id = 1`                             | Rejected by `pk_organization_settings`           |
| SET-D04 | −    | Update the name to `'   '`                                    | Rejected by `ck_…_name_not_blank`                |
| SET-D05 | −    | Currency `'usd'`, `'US'` or `'USDX'`                          | Rejected by `ck_…_currency_format`               |
| SET-D06 | −    | Prefix `'ab'`, `'A-B'`, `''` or 11 characters                 | Rejected by `ck_…_asset_tag_prefix_format`       |
| SET-D07 | −    | Reminder days empty, 7 values, `{-1}`, `{366}` or `{30,NULL}` | Rejected by `ck_…_warranty_reminder_days`        |
| SET-D08 | E    | Reminder days `{0}` and `{365}`                               | Accepted (boundaries)                            |
| SET-D09 | −    | Time zone `''`                                                | Rejected by `ck_…_time_zone_not_blank`           |
| SET-D10 | +    | A failure after the settings update inside one transaction    | Settings and audit both rolled back              |

### Layer 2 — Unit (`src/settings/*.spec.ts`)

| ID      | Kind | Case                                                                                                         | Expected                                                          |
| ------- | ---- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| SET-U01 | +    | `isKnownCurrency('INR')`, `('USD')`                                                                          | true                                                              |
| SET-U02 | −    | `isKnownCurrency('usd')`, `('XYZ')`, `('')`                                                                  | false                                                             |
| SET-U03 | +    | `isKnownTimeZone('Asia/Kolkata')`, `('UTC')`                                                                 | true                                                              |
| SET-U04 | −    | `isKnownTimeZone('Mars/Base')`, `('../etc')`, `('')`                                                         | false                                                             |
| SET-U05 | +    | `normalizeReminderDays([30, 90, 0, 60])`                                                                     | `[90, 60, 30, 0]`                                                 |
| SET-U06 | −    | Duplicates `[30, 30]`                                                                                        | Refused: `INVALID_REMINDER_DAYS`                                  |
| SET-U07 | +    | `changedFields(current, input)` with two changes                                                             | Exactly those two field names                                     |
| SET-U08 | E    | `changedFields` with the reminder days only re-ordered                                                       | No change after normalizing                                       |
| SET-U09 | +    | The use case with a valid change                                                                             | Repository update and one audit row, in one transaction           |
| SET-U10 | E    | The use case with no change                                                                                  | No write and no audit row; the current settings are returned      |
| SET-U11 | −    | The use case with a stale `expectedUpdatedAt`                                                                | 409 `STALE_UPDATE`; no write                                      |
| SET-U12 | −    | The use case with an unknown currency or time zone                                                           | 400 `INVALID_CURRENCY` / `INVALID_TIME_ZONE`                      |
| SET-U13 | −    | The settings row is missing                                                                                  | 500 `INTERNAL_ERROR` (database defect); no row is created on read |
| SET-U14 | +    | `role-definitions.spec.ts`: `settings.read` for all five roles; `admin.settings.manage` for Super Admin only | Pinned permission sets                                            |

### Layer 3 — API integration (`test/settings.integration.spec.ts`)

| ID      | Kind | Case                                                             | Expected                                                                          |
| ------- | ---- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| SET-I01 | +    | `GET /settings` as Super Admin                                   | 200, all seven fields; no `id` or `createdAt`                                     |
| SET-I02 | +    | `PATCH` every field                                              | 200, values stored, `updatedAt` advances                                          |
| SET-I03 | +    | `PATCH` then `GET` as an Employee                                | The Employee sees the new values                                                  |
| SET-I04 | +    | A real change writes exactly one `settings.update` audit row     | Actor, `entityType = organization_settings`, trace id, `changedFields` names only |
| SET-I05 | E    | `PATCH` with identical values                                    | 200; `updatedAt` unchanged; no audit row                                          |
| SET-I06 | −    | `PATCH` with an old `expectedUpdatedAt`                          | 409 `STALE_UPDATE`; nothing changes                                               |
| SET-I07 | −    | Two concurrent `PATCH`es from the same starting copy             | One 200, one 409; one audit row                                                   |
| SET-I08 | E    | Prefix `'it'` (lower case)                                       | 400 (the API does not silently upper-case it)                                     |
| SET-I09 | E    | Name with surrounding spaces                                     | Stored trimmed                                                                    |
| SET-I10 | E    | Name 200 characters / 201 characters                             | 200 / 400                                                                         |
| SET-I11 | −    | Each field missing in turn, or `null`                            | 400 `VALIDATION_FAILED`, naming the field                                         |
| SET-I12 | −    | Reminder days `[]`, 7 values, `[-1]`, `[366]`, `[1.5]`, `['30']` | 400                                                                               |

### Layer 4 — Security (`test/settings.integration.spec.ts`, "who may call what")

| ID      | Kind | Case                                                                                               | Expected                                                                           |
| ------- | ---- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| SET-S01 | +/−  | Matrix: `GET` and `PATCH` for Super Admin, Asset Manager, IT Support, Department Manager, Employee | `GET` 200 for all; `PATCH` 200 for Super Admin, 403 `FORBIDDEN` for the other four |
| SET-S02 | −    | Anonymous `GET` and `PATCH`                                                                        | 401 `UNAUTHENTICATED`                                                              |
| SET-S03 | −    | User with a pending password change                                                                | 403 `PASSWORD_CHANGE_REQUIRED`                                                     |
| SET-S04 | −    | Deactivated user, with a token issued before deactivation                                          | 401                                                                                |
| SET-S05 | +    | User with a role but no employee record                                                            | Same as their role (settings are not employee-scoped)                              |
| SET-S06 | −    | Super Admin `PATCH` with a foreign `Origin` header                                                 | 403 `ORIGIN_NOT_ALLOWED`; nothing changes                                          |
| SET-S07 | −    | Mass assignment: `id`, `createdAt`, `updatedAt` or an unknown field in the body                    | 400; nothing changes                                                               |
| SET-S08 | −    | A 403 on `PATCH` writes an `authz.denied` log event and no audit success row                       | Event with ids and route only                                                      |
| SET-S09 | E    | Name containing `<script>`, SQL text or emoji                                                      | Stored and returned literally; no error                                            |
| SET-S10 | −    | Errors carry a code and trace id, never a stack, SQL or file path                                  | Error contract holds                                                               |
| SET-S11 | −    | `PATCH` body over the size limit                                                                   | 413                                                                                |

### Layer 5 — Frontend (`apps/web/src/features/settings/*.test.tsx`, `apps/web/src/lib/navigation.test.ts`)

| ID      | Kind | Case                                                                    | Expected                                   |
| ------- | ---- | ----------------------------------------------------------------------- | ------------------------------------------ |
| SET-F01 | +    | The form renders the current values; currency and time zone are selects | Values shown; labels linked to inputs      |
| SET-F02 | +    | Save sends exactly the seven fields and `expectedUpdatedAt`             | One `PATCH`; reminder days sent as numbers |
| SET-F03 | +    | Success shows a confirmation and refreshes the page data                | Status message; `router.refresh` called    |
| SET-F04 | −    | Reminder days `'90, abc'` or `'400'`                                    | Field error; no request sent               |
| SET-F05 | −    | API answers 400 with details                                            | Details shown next to the form             |
| SET-F06 | −    | API answers 409 `STALE_UPDATE`                                          | The "reload and try again" message         |
| SET-F07 | −    | API answers 403                                                         | The permission message                     |
| SET-F08 | E    | While saving, the button is disabled                                    | No double submit                           |
| SET-F09 | +    | Read-only view for roles without `admin.settings.manage`                | Values listed; no form                     |
| SET-F10 | +/−  | Navigation: the Settings link for Super Admin only                      | Shown / hidden                             |

### Layer 6 — E2E (`scripts/e2e`, new `week-2-settings.mjs`)

| ID      | Kind | Case                                                                                        | Expected                              |
| ------- | ---- | ------------------------------------------------------------------------------------------- | ------------------------------------- |
| SET-E01 | +    | Super Admin opens `/settings` in the built app                                              | 200; the form is shown                |
| SET-E02 | +    | Super Admin changes the prefix and the approval setting through the API, via the web origin | 200; an Employee reads the new values |
| SET-E03 | −    | Asset Manager `PATCH`                                                                       | 403                                   |
| SET-E04 | +    | The audit check finds one `settings.update SUCCESS` row and no secrets                      | Holds                                 |

### Layer 7 — Regression

| ID      | Case                                                                                                      | Expected |
| ------- | --------------------------------------------------------------------------------------------------------- | -------- |
| SET-R01 | The full API suite (617 tests before M1)                                                                  | All pass |
| SET-R02 | The full web suite (138 tests before M1)                                                                  | All pass |
| SET-R03 | The Week 1 e2e checks (121 before M1)                                                                     | All pass |
| SET-R04 | `seed-database.integration.spec.ts`: seeding twice keeps one settings row and leaves changed values alone | Holds    |

### Layer 8 — Coverage

| ID      | Floor                                                                                                                                     |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| SET-C01 | API and web: ≥ 80% lines and ≥ 70% branches overall                                                                                       |
| SET-C02 | `src/settings/**` added to the 90% lines and branches floor, as security-critical code (it controls tag generation and the approval rule) |

## 3. Scans at the gate

Format, lint, typecheck, build; `npm audit --omit=dev`; the instruction-file check's own tests. Secret scanning and SAST wait for Security's tool choice (PRC-13).
