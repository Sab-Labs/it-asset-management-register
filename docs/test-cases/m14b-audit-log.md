# M14b — Audit log viewer: test cases

REQ §3.1 and US-63; business rule BR-43; decisions AUD-1 to AUD-3 and RPT-3; threats T146 to T150. Tests are written first and run red before the code.

## Design under test

- **Permission (AUD-1):** `admin.audit.read`, Super Admin only. Every other role, an anonymous caller and a caller with a pending password change are refused.
- **Endpoints:**
  - `GET /audit-logs`: newest first, at most 100 rows a page.
  - `GET /audit-logs/:auditLogId`: one row; an unknown or malformed id → 404 or 400.
  - No write route (AUD-3): `PATCH`, `PUT` and `DELETE` answer 404.
- **Row (AUD-2):** `{ id, createdAt, actor: { id, email } | null, action, entityType, entityId, outcome, ipAddress, traceId, metadata }`. `outcome` is `success` or `failure`. Nothing else about the actor is returned.
- **Filters (all optional, ANDed):**
  - `dateFrom`, `dateTo`: YYYY-MM-DD, whole UTC days, inclusive; a start after the end → 400 `INVALID_DATE_RANGE`;
  - `actor`: text in the actor's email, case-insensitive (at most 254 characters);
  - `action`: the action, or its start (`asset.` matches `asset.create`); lower case, digits, dots and underscores, at most 100;
  - `entityType`: exact, same characters;
  - `entityId`: exact, at most 100;
  - `outcome`: `success` or `failure`.

  Unknown fields → 400.

- **Not audited (AUD-3):** reading the log adds no audit row.
- **Web:** `/audit-log` for holders of `admin.audit.read`, with the filters, a table (time, actor, action, target, outcome) linking to `/audit-log/[auditLogId]`, which shows every field, metadata included. A navigation link appears for the permission.

## 1. Database

| Id      | Case                                       | Expected                                                                                                                 |
| ------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| AUD-D01 | UPDATE and DELETE on `audit_logs` directly | Refused by the append-only trigger (existing; covered by `test/database-schema.integration.spec.ts`, re-run in the gate) |

## 2. Unit

| Id      | Case                                                           | Expected                                                    |
| ------- | -------------------------------------------------------------- | ----------------------------------------------------------- |
| AUD-U01 | Filter building: each filter alone, all together, none         | The matching Prisma condition; nothing for an absent filter |
| AUD-U02 | Date range: from only, to only, both; to is the end of its day | `gte` start of day; `lt` the next day                       |
| AUD-U03 | Mapping a row: system action (no actor), failed sign-in        | `actor` null; outcome lower case; fields copied one by one  |

## 3. API integration

| Id      | Case                                               | Expected                                                  |
| ------- | -------------------------------------------------- | --------------------------------------------------------- |
| AUD-A01 | Super Admin lists the log                          | 200, newest first, every field of AUD-2                   |
| AUD-A02 | Each filter, and a combination                     | Only the matching rows; `action=asset.` matches by prefix |
| AUD-A03 | Date range: one day; a range; the end day included | Rows inside the UTC days only                             |
| AUD-A04 | Paging: page 2; past the end; `pageSize=101`       | The right slice; empty page; 400                          |
| AUD-A05 | One row by id; an unknown id; a malformed id       | 200; 404; 400                                             |
| AUD-A06 | Reading the log                                    | No new audit row                                          |

## 4. Security

| Id      | Case                                                                                                                   | Expected                                    |
| ------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| AUD-S01 | Asset Manager, IT Support, Department Manager, Employee; anonymous; pending password change                            | 403 ×4; 401; 403                            |
| AUD-S02 | `PATCH`, `PUT`, `DELETE` on a row                                                                                      | 404; the row unchanged                      |
| AUD-S03 | Malformed filters: bad date, impossible date, upper case or `%` in action, bad outcome, unknown field, over-long actor | 400 each                                    |
| AUD-S04 | The response for a user's sign-in row                                                                                  | No password hash, token or other user field |

## 5. Frontend

| Id      | Case                                          | Expected                                                                                                            |
| ------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| AUD-F01 | The log page with rows                        | Table of time, actor, action, target, outcome; links to detail; filters keep their values; paging keeps the filters |
| AUD-F02 | A system row; an empty result; reversed dates | "System"; empty state; an explanation and no API call                                                               |
| AUD-F03 | The detail page                               | Every field, metadata listed; unknown id → not found                                                                |
| AUD-F04 | No permission                                 | Access denied; no navigation link                                                                                   |

## 6. End-to-end

| Id      | Case                                                           | Expected                                       |
| ------- | -------------------------------------------------------------- | ---------------------------------------------- |
| AUD-E01 | Super Admin filters the log for the asset creations of the run | Exactly the rows the audit check counts        |
| AUD-E02 | Asset Manager                                                  | 403 from the API; the page shows access denied |
| AUD-E03 | The log and detail pages for the Super Admin                   | 200 with the rows                              |

## 7. Regression and 8. Coverage

All existing suites and end-to-end checks. `src/audit-logs/` has a 90% line and branch floor; overall floors 80% lines and 70% branches.
