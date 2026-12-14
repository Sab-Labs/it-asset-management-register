# API Contract

The REST API the web app and any other client use. **The generated OpenAPI document at `/api/docs` (Swagger UI, off in production unless `SWAGGER_ENABLED=true`) is the source of truth** for field-level schemas; this file states the conventions and lists every endpoint with its permission and errors.

Request and response fields, with their limits, are in `input-output.md`; which role holds which permission is in `rbac-matrix.md`.

## 1. Conventions

| Topic              | Rule                                                                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base path          | `/api/v1`. A breaking change gets `/api/v2`; fields are only added within a version.                                                                                               |
| Format             | JSON request and response bodies, `Content-Type: application/json`, body at most 100 kB.                                                                                           |
| Authentication     | Cookies only: `itam_access` (JWT, 15 min, path `/`) and `itam_refresh` (opaque, 7 days, path `/api/v1/auth`). Both `HttpOnly; Secure; SameSite=Strict`. No `Authorization` header. |
| Authorization      | Every endpoint needs a session unless marked public. Each declares the permission it needs. Missing session → `401`; missing permission → `403 FORBIDDEN`.                         |
| Pending password   | A user who must change their password can call only `GET /auth/me`, `POST /auth/change-password` and `POST /auth/logout`; anything else returns `403 PASSWORD_CHANGE_REQUIRED`.    |
| Origin             | Writes (`POST`, `PUT`, `PATCH`, `DELETE`) from another origin, or with `Sec-Fetch-Site: cross-site`, are refused with `403 ORIGIN_NOT_ALLOWED`.                                    |
| Unknown fields     | Rejected with `400 VALIDATION_FAILED` (no mass assignment).                                                                                                                        |
| Lists              | `page` (≥1, default 1), `pageSize` (1–100, default 20), `search`, `isActive=true\|false`, `sortBy` (allow-listed per resource), `sortDirection=asc\|desc`.                         |
| List response      | `{ items, page, pageSize, totalItems, totalPages }`                                                                                                                                |
| Optimistic locking | Every `PATCH` and `PUT` that edits a record carries `expectedUpdatedAt` (the `updatedAt` the client read). A mismatch returns `409 STALE_UPDATE`.                                  |
| Deletion           | No `DELETE` endpoints. Records are deactivated with `PATCH …/status`.                                                                                                              |
| Ids                | UUIDs. A malformed id returns `400`; an id outside the caller's scope returns `404`, the same as one that does not exist.                                                          |
| Rate limits        | 120 requests per minute per client; 10 per minute on `login`, `refresh`, `change-password` and `reset-password`. Over the limit → `429 RATE_LIMITED`.                              |
| Tracing            | Every response has `X-Request-Id`; error bodies carry the same value as `traceId`.                                                                                                 |

### Error body

```json
{
  "code": "STALE_UPDATE",
  "message": "This record was changed by someone else.",
  "traceId": "6f1c…",
  "details": ["…"]
}
```

`details` appears only for `VALIDATION_FAILED`. Errors never contain stack traces, SQL, file paths, or the internal message of a 500.

## 2. Endpoints (built)

`P` = public (no session). Permission names are explained in `rbac-matrix.md`.

### Health

| Method | Path            | Permission | Success  | Notes                                                                                                                                                  |
| ------ | --------------- | ---------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/health`       | P          | 200      | Liveness for probes                                                                                                                                    |
| GET    | `/health/ready` | P          | 200, 503 | Readiness: the database answers and the upload folder is writable, each checked within 2 s. `503 NOT_READY` names nothing about the failing dependency |

### Auth

| Method | Path                    | Permission                                   | Success                        | Errors                                                                |
| ------ | ----------------------- | -------------------------------------------- | ------------------------------ | --------------------------------------------------------------------- |
| POST   | `/auth/login`           | P, strict rate limit                         | 200 current user, sets cookies | 401 `INVALID_CREDENTIALS` (same for unknown, wrong, locked, inactive) |
| POST   | `/auth/refresh`         | P, strict rate limit                         | 204, new cookies               | 401 `SESSION_EXPIRED` (cookies cleared)                               |
| POST   | `/auth/logout`          | P                                            | 204, cookies cleared           | —                                                                     |
| GET    | `/auth/me`              | session (pending allowed)                    | 200 current user               | 401                                                                   |
| POST   | `/auth/change-password` | session (pending allowed), strict rate limit | 204, new cookies               | 400 `INVALID_CURRENT_PASSWORD`, `WEAK_PASSWORD`, `PASSWORD_UNCHANGED` |

### Users, roles, profile

| Method | Path                            | Permission                              | Success                    | Errors                                                                                                                              |
| ------ | ------------------------------- | --------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/users`                        | `users.read`                            | 200 page of users          | 400                                                                                                                                 |
| POST   | `/users`                        | `admin.users.manage`                    | 201 user                   | 409 `EMAIL_TAKEN`; 400 `WEAK_PASSWORD`, `UNKNOWN_ROLE`; 403 (granting Super Admin without being one)                                |
| GET    | `/users/:userId`                | `users.read`                            | 200 user                   | 404                                                                                                                                 |
| PATCH  | `/users/:userId`                | `admin.users.manage`                    | 200 user                   | 409 `EMAIL_TAKEN`, `STALE_UPDATE`; 404                                                                                              |
| PATCH  | `/users/:userId/status`         | `admin.users.manage`                    | 200 user                   | 409 `CANNOT_CHANGE_OWN_STATUS`, `LAST_SUPER_ADMIN`, `STALE_UPDATE`                                                                  |
| PUT    | `/users/:userId/roles`          | `admin.roles.assign`                    | 200 user                   | 409 `CANNOT_CHANGE_OWN_ROLES`, `LAST_SUPER_ADMIN`, `STALE_UPDATE`; 400 `UNKNOWN_ROLE`; 403 (granting Super Admin without being one) |
| POST   | `/users/:userId/reset-password` | `admin.users.manage`, strict rate limit | 204                        | 400 `WEAK_PASSWORD`; 409 `USE_CHANGE_PASSWORD` (own account)                                                                        |
| GET    | `/roles`                        | `roles.read`                            | 200 roles with permissions | —                                                                                                                                   |
| GET    | `/profile`                      | session                                 | 200 own user               | —                                                                                                                                   |
| PATCH  | `/profile`                      | session                                 | 200 own user               | 409 `NO_EMPLOYEE_RECORD`; 400                                                                                                       |

### Organization settings

| Method | Path        | Permission                            | Success                                                                                                      | Errors                                                                                                                  |
| ------ | ----------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| GET    | `/settings` | `settings.read` (every role)          | 200 `{name, currency, timeZone, assetTagPrefix, allocationApprovalEnabled, warrantyReminderDays, updatedAt}` | 401, 403                                                                                                                |
| PATCH  | `/settings` | `admin.settings.manage` (Super Admin) | 200, same body                                                                                               | 400 `VALIDATION_FAILED`, `INVALID_CURRENCY`, `INVALID_TIME_ZONE`, `INVALID_REMINDER_DAYS`; 409 `STALE_UPDATE`; 401, 403 |

The PATCH body holds every field plus `expectedUpdatedAt`; a missing or null field is `VALIDATION_FAILED`, and unknown fields are refused. Currency is an ISO 4217 code; the time zone is a canonical IANA name or `UTC`; the tag prefix is 1–10 capital letters or digits; reminder days are 1–6 different whole numbers from 0 to 365, stored furthest first. One `settings.update` audit row names the changed fields, never their values.

### Assets

| Method | Path                                         | Permission                                | Success                                    | Errors                                                                                                                                                                 |
| ------ | -------------------------------------------- | ----------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/assets`                                    | `assets.read` or `assets.read.department` | 200 page of assets                         | 400, 401, 403                                                                                                                                                          |
| GET    | `/assets/:id`                                | same                                      | 200 asset                                  | 404 (missing or outside scope), 401, 403                                                                                                                               |
| GET    | `/assets/:id/history`                        | same                                      | 200 status history, newest first           | 404, 401, 403                                                                                                                                                          |
| POST   | `/assets`                                    | `assets.manage`                           | 201 asset                                  | 400 `VALIDATION_FAILED`, `INVALID_CATEGORY`, `INVALID_LOCATION`, `INVALID_DEPARTMENT`, `INVALID_WARRANTY_DATES`, `INVALID_CUSTOM_VALUES`; 409 `SERIAL_TAKEN`; 401, 403 |
| PATCH  | `/assets/:id`                                | `assets.manage`                           | 200 asset                                  | as POST, plus 404 and 409 `STALE_UPDATE`                                                                                                                               |
| PATCH  | `/assets/:id/status`                         | `assets.manage`                           | 200 asset                                  | 400; 404; 409 `INVALID_STATUS_TRANSITION`, `STALE_UPDATE`; 401, 403                                                                                                    |
| GET    | `/assets/export`                             | `assets.export` plus the read scope       | 200 CSV download                           | 400 `VALIDATION_FAILED`; 409 `EXPORT_TOO_LARGE`; 401, 403                                                                                                              |
| POST   | `/assets/:id/documents`                      | `assets.manage` (strict rate limit)       | 201 document (`quarantined` until scanned) | 400 `VALIDATION_FAILED`, `FILE_REQUIRED`, `UNSUPPORTED_FILE`; 404; 409 `TOO_MANY_DOCUMENTS`; 413 `PAYLOAD_TOO_LARGE`; 422 `FILE_REJECTED`; 401, 403, 429               |
| GET    | `/assets/:id/documents`                      | `assets.read` or `assets.read.department` | 200 current documents, newest first        | 404, 401, 403                                                                                                                                                          |
| GET    | `/assets/:id/documents/:documentId/download` | same                                      | 200 file download                          | 404; 409 `DOCUMENT_NOT_AVAILABLE`; 401, 403                                                                                                                            |
| DELETE | `/assets/:id/documents/:documentId`          | `assets.manage`                           | 204                                        | 404, 401, 403                                                                                                                                                          |

The export takes the list filters (no paging) and an optional `columns` list. It sends UTF-8 CSV with a byte-order mark, CRLF line ends, `Content-Disposition: attachment` and `Cache-Control: no-store`. A cell that could run as a spreadsheet formula is prefixed with `'`. More than 5,000 matching rows is refused (EXP-1). Each export writes one `asset.export` audit row with the count, columns and filter names.

The list filters are `search` (tag, name, serial, manufacturer, model), `status`, `condition`, `categoryId`, `departmentId`, `locationId`, with `sortBy` `assetTag`, `name`, `purchaseDate` or `createdAt`. A Department Manager always gets their own department, whatever `departmentId` says. The tag (`PREFIX-CATEGORY-000001`), status and creator are never accepted from the client. The cost is a decimal string with at most 2 decimals; dates are `YYYY-MM-DD`. PATCH needs every editable field plus `customValues` and `expectedUpdatedAt`; the category cannot change (AST-1). The status endpoint allows only Available ↔ Lost, with a reason. A settings PATCH that changes the currency once any asset has a cost is refused with 409 `CURRENCY_IN_USE`.

Document uploads are `multipart/form-data` with one `file` part and a `kind` of `invoice`, `document` or `image`. The type is decided from the file's bytes, never its name or declared type: PDF up to 10 MB, PNG or JPEG up to 5 MB; HTML, SVG and other markup are refused. At most 50 current documents per asset. Every upload is stored `quarantined` and cannot be downloaded until a malware scanner marks it `clean` (DOC-1, SEC-12); no scanner is configured yet. Downloads send `Content-Disposition: attachment` with an RFC 6266 file name, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'` and `Cache-Control: no-store`, and write an `asset.document.download` audit row: SUCCESS only after the bytes are read, and FAILURE with a `reason` (`DOCUMENT_NOT_FOUND`, `DOCUMENT_NOT_AVAILABLE` or `FILE_UNREADABLE`) when a download on a visible asset is refused or fails.

### Assignments

| Method | Path                           | Permission                                          | Success                      | Errors                                                                                                                                                                                                  |
| ------ | ------------------------------ | --------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/assignments`                 | `assignments.read` or `assignments.read.department` | 200 page, newest first       | 400, 401, 403                                                                                                                                                                                           |
| GET    | `/assignments/:id`             | those, or `assets.read.own` for one's own           | 200 assignment               | 404 (missing or outside scope), 401, 403                                                                                                                                                                |
| GET    | `/me/assignments`              | `assets.read.own`                                   | 200 page of the caller's own | 401, 403 (no employee record)                                                                                                                                                                           |
| POST   | `/assignments`                 | `assignments.manage`                                | 201 assignment               | 400 `VALIDATION_FAILED`, `INVALID_ASSET`, `INVALID_EMPLOYEE`, `INVALID_ALLOCATION_DATE`; 403 `SELF_ALLOCATION`; 409 `ASSET_NOT_AVAILABLE`, `EMPLOYEE_INACTIVE`, `CATEGORY_INACTIVE`, `NO_APPROVER`; 401 |
| POST   | `/assignments/:id/approve`     | `assignments.approve`                               | 200 assignment               | 403 `SELF_APPROVAL`; 404; 409 `INVALID_ASSIGNMENT_STATE`; 401                                                                                                                                           |
| POST   | `/assignments/:id/reject`      | `assignments.approve`                               | 200 assignment               | 400 (reason required); as approve                                                                                                                                                                       |
| POST   | `/assignments/:id/acknowledge` | `assignments.acknowledge`                           | 200 assignment               | 403 (no employee record); 404 (not the assignee); 409 `INVALID_ASSIGNMENT_STATE`; 401                                                                                                                   |
| POST   | `/assignments/:id/cancel`      | `assignments.manage`                                | 200 assignment               | 400 (reason required); 404; 409 `INVALID_ASSIGNMENT_STATE`; 401, 403                                                                                                                                    |

An allocation takes `assetId`, `employeeId`, `allocatedOn` (YYYY-MM-DD, not in the future in the organization's time zone and not before the purchase date), `condition` and optional `remarks`. It starts `pending_approval` when approval is on, otherwise `pending_acknowledgement`; the asset is Reserved until the employee acknowledges, then Assigned (FUN-12, FUN-13). Rejection and cancellation need a `reason` and make the asset Available. Status, allocator and decision fields are never accepted. List filters: `status`, `employeeId`, `assetId`, with paging. Assets now carry `currentAssignment` (id, status, employee) or null. Deactivating an employee with an open assignment is refused with 409 `EMPLOYEE_HOLDS_ASSETS`.

### Returns

| Method | Path                       | Permission                                          | Success                      | Errors                                                                                                                    |
| ------ | -------------------------- | --------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/returns`                 | `assignments.read` or `assignments.read.department` | 200 page, newest first       | 400, 401, 403                                                                                                             |
| GET    | `/returns/:id`             | those, or `assets.read.own` for one's own           | 200 return                   | 404 (missing or outside scope), 401, 403                                                                                  |
| GET    | `/me/returns`              | `assets.read.own`                                   | 200 page of the caller's own | 401, 403 (no employee record)                                                                                             |
| POST   | `/returns`                 | `returns.manage`                                    | 201 return                   | 400 `VALIDATION_FAILED`, `INVALID_ASSIGNMENT`, `INVALID_RETURN_DATE`; 403 `SELF_RETURN`; 409 `ASSIGNMENT_NOT_ACTIVE`; 401 |
| POST   | `/returns/:id/inspect`     | `returns.manage`                                    | 200 return                   | 400 `NOTES_REQUIRED`; 403 `SELF_RETURN`; 404; 409 `INVALID_RETURN_STATE`; 401                                             |
| POST   | `/returns/:id/acknowledge` | `returns.acknowledge`                               | 200 return                   | 403 (no employee record); 404 (not the returning employee); 409 `ALREADY_ACKNOWLEDGED`; 401                               |

### Transfers (M7, REQ Module 8)

| Method | Path                                              | Permission                                                       | Success                                            | Errors                                                                                                                                                                                                                                                                                                                                           |
| ------ | ------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/transfers`                                      | `transfers.read` or `transfers.read.department`                  | 200 page, newest first                             | 400, 401, 403                                                                                                                                                                                                                                                                                                                                    |
| GET    | `/transfers/:id`                                  | those, or `assets.read.own` for a transfer one sends or receives | 200 transfer                                       | 404 (missing or outside scope), 401, 403                                                                                                                                                                                                                                                                                                         |
| GET    | `/me/transfers`                                   | `assets.read.own`                                                | 200 page of transfers the caller sends or receives | 401, 403 (no employee record)                                                                                                                                                                                                                                                                                                                    |
| POST   | `/transfers`                                      | `transfers.manage`                                               | 201 transfer                                       | 400 `VALIDATION_FAILED`, `INVALID_TRANSFER_TARGET`, `INVALID_ASSET`, `INVALID_EMPLOYEE`, `INVALID_DEPARTMENT`, `INVALID_LOCATION`, `SAME_HOLDER`, `SAME_DEPARTMENT`, `SAME_LOCATION`, `INVALID_TRANSFER_DATE`; 403 `SELF_TRANSFER`; 409 `ASSET_NOT_HELD`, `EMPLOYEE_INACTIVE`, `NO_APPROVER`, `TRANSFER_FOLLOWS_HOLDER`, `TRANSFER_PENDING`; 401 |
| POST   | `/transfers/:id/approve`, `/transfers/:id/reject` | `transfers.approve`                                              | 200 transfer                                       | 400 (reject without reason); 403 `SELF_APPROVAL`; 404 (not the receiving department); 409 `INVALID_TRANSFER_STATE`; 401                                                                                                                                                                                                                          |
| POST   | `/transfers/:id/acknowledge`                      | `assignments.acknowledge`                                        | 200 transfer                                       | 403 (no employee record); 404 (not the receiver); 409 `INVALID_TRANSFER_STATE`; 401                                                                                                                                                                                                                                                              |
| POST   | `/transfers/:id/cancel`                           | `transfers.manage`                                               | 200 transfer                                       | 400 (no reason); 404; 409 `INVALID_TRANSFER_STATE`; 401                                                                                                                                                                                                                                                                                          |
| GET    | `/assets/:assetId/warranty`                       | `assets.read`                                                    | 200 `{ warranty, contracts }` with expiry states   | 400 (bad id), 404, 401, 403                                                                                                                                                                                                                                                                                                                      |
| POST   | `/assets/:assetId/amc-contracts`                  | `warranty.manage`                                                | 201 contract                                       | 400 `VALIDATION_FAILED`, `INVALID_CONTRACT_DATES`; 404; 409 `AMC_OVERLAP`; 401, 403                                                                                                                                                                                                                                                              |
| PATCH  | `/assets/:assetId/amc-contracts/:contractId`      | `warranty.manage`                                                | 200 contract                                       | 400 `VALIDATION_FAILED`, `INVALID_CONTRACT_DATES`; 404; 409 `AMC_OVERLAP`, `STALE_UPDATE`; 401, 403                                                                                                                                                                                                                                              |
| GET    | `/warranties/expiring?state=expiring\|expired`    | `assets.read`                                                    | 200 page of assets with their warranty expiry      | 400, 401, 403                                                                                                                                                                                                                                                                                                                                    |
| GET    | `/amc/expiring?state=due\|expired`                | `assets.read`                                                    | 200 page of each asset's latest contract           | 400, 401, 403                                                                                                                                                                                                                                                                                                                                    |

A transfer takes `assetId`, `kind` (`employee`, `department`, `location`), exactly the matching target (`toEmployeeId`, `toDepartmentId` or `toLocationId`), `transferDate` (YYYY-MM-DD, not in the future in the organization's time zone and, for an employee transfer, not before the allocation date) and `reason`. Department and location transfers complete at once; a held asset changes department only by an employee transfer (TRF-1). An employee transfer waits for the receiving Department Manager's approval when approval is on and the department changes, then for the receiver's acknowledgement; the holder keeps the asset until then (TRF-2). One pending transfer per asset, and a return waits until it is finished (`TRANSFER_PENDING`). List filters: `status`, `kind`, `assetId`, `employeeId`, with paging.

An AMC contract takes `vendor`, `contractReference`, `startDate` and `endDate` (YYYY-MM-DD, end not before start), and optional `cost` (decimal string) and `notes`; an edit sends every field with `expectedUpdatedAt`. Contracts are never deleted, and one asset's contracts may not overlap (`AMC_OVERLAP`). Each expiry carries `state` (`active`, `expiring`, `expired`), `daysLeft` and `reminderDay`, counted from today in the organization's time zone against `warrantyReminderDays`: "expiring" means within the largest interval, and `reminderDay` is the smallest interval not yet passed. Assets also take `warrantyProvider` and `warrantyReference`, required on an asset edit like every nullable field (null clears them). Audit: `amc.create` and `amc.update` with the contract id and dates only.

A return takes `assignmentId`, `returnedOn` (YYYY-MM-DD, not in the future in the organization's time zone and not before the allocation date), `condition` and optional `missingItems`, `damageNotes` and `remarks`. The assignment becomes `returned` and the asset Pending inspection (BR-19). Inspection takes `outcome` (`available`, `maintenance`, `lost`), `condition` and `notes` (required for `lost`); the asset takes that status and condition (BR-20). The employee's acknowledgement is optional and never blocks inspection (RET-3). List filters: `status`, `employeeId`, `assetId`, with paging.

### Master data

Each of the four resources has the same five endpoints.

| Resource         | Path                | Read permission                                 | Write permission           | `sortBy`                                |
| ---------------- | ------------------- | ----------------------------------------------- | -------------------------- | --------------------------------------- |
| Departments      | `/departments`      | `departments.read`                              | `admin.departments.manage` | `code`, `name`, `createdAt`             |
| Locations        | `/locations`        | `locations.read`                                | `admin.locations.manage`   | `code`, `name`, `createdAt`             |
| Asset categories | `/asset-categories` | `categories.read`                               | `admin.categories.manage`  | `code`, `name`, `createdAt`             |
| Employees        | `/employees`        | `employees.read` or `employees.read.department` | `admin.employees.manage`   | `employeeCode`, `fullName`, `createdAt` |

| Method | Path suffix   | Success    | Errors                                                                                                  |
| ------ | ------------- | ---------- | ------------------------------------------------------------------------------------------------------- |
| GET    | `/`           | 200 page   | 400                                                                                                     |
| GET    | `/:id`        | 200 record | 404 (also for an employee outside a Department Manager's department)                                    |
| POST   | `/`           | 201 record | 409 `CODE_TAKEN`, `NAME_TAKEN`, `EMAIL_TAKEN`; 400 resource-specific codes below                        |
| PATCH  | `/:id`        | 200 record | as POST, plus 409 `STALE_UPDATE`; 404                                                                   |
| PATCH  | `/:id/status` | 200 record | 409 `DEPARTMENT_HAS_EMPLOYEES`, `LOCATION_HAS_EMPLOYEES`, `EMPLOYEE_MANAGES_DEPARTMENT`, `STALE_UPDATE` |

Resource-specific `400` codes:

| Resource              | Codes                                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Departments           | `INVALID_MANAGER`                                                                                                              |
| Categories            | `INVALID_CATEGORY`, `INVALID_WARRANTY_DATES`, `INVALID_CUSTOM_VALUES`                                                          | 400 | Asset category inactive or missing; warranty ends before it starts; extra field values do not match the category |
| `DUPLICATE_FIELD_KEY` |
| Employees             | `INVALID_DEPARTMENT`, `INVALID_LOCATION`, `INVALID_MANAGER`, `REPORTING_CYCLE`, `INVALID_USER` (and 409 `USER_ALREADY_LINKED`) |

Employee lists also accept `departmentId` and `locationId` filters.

## 3. Error-code catalogue

| Code                                                                                | HTTP | Meaning                                                                                                                                                        |
| ----------------------------------------------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VALIDATION_FAILED`                                                                 | 400  | Input failed DTO validation, or had unknown fields; see `details`                                                                                              |
| `BAD_REQUEST`                                                                       | 400  | Malformed request (for example invalid JSON)                                                                                                                   |
| `INVALID_CURRENT_PASSWORD`                                                          | 400  | Current password wrong on change-password                                                                                                                      |
| `WEAK_PASSWORD`                                                                     | 400  | New password fails the policy                                                                                                                                  |
| `PASSWORD_UNCHANGED`                                                                | 400  | New password equals the current one                                                                                                                            |
| `UNKNOWN_ROLE`                                                                      | 400  | A role code does not exist                                                                                                                                     |
| `INVALID_MANAGER`, `INVALID_DEPARTMENT`, `INVALID_LOCATION`, `INVALID_USER`         | 400  | A linked record does not exist or is inactive                                                                                                                  |
| `REPORTING_CYCLE`                                                                   | 400  | The reporting manager would create a loop                                                                                                                      |
| `DUPLICATE_FIELD_KEY`                                                               | 400  | Two custom fields share a key                                                                                                                                  |
| `INVALID_CREDENTIALS`                                                               | 401  | Sign-in refused                                                                                                                                                |
| `UNAUTHENTICATED`                                                                   | 401  | No valid session                                                                                                                                               |
| `SESSION_EXPIRED`                                                                   | 401  | Refresh refused                                                                                                                                                |
| `FORBIDDEN`                                                                         | 403  | Missing permission                                                                                                                                             |
| `PASSWORD_CHANGE_REQUIRED`                                                          | 403  | The user must change their password first                                                                                                                      |
| `ORIGIN_NOT_ALLOWED`                                                                | 403  | Cross-origin write                                                                                                                                             |
| `NOT_FOUND`                                                                         | 404  | Missing or out of scope                                                                                                                                        |
| `METHOD_NOT_ALLOWED`                                                                | 405  |                                                                                                                                                                |
| `CODE_TAKEN`, `NAME_TAKEN`, `EMAIL_TAKEN`                                           | 409  | Unique value already used                                                                                                                                      |
| `STALE_UPDATE`                                                                      | 409  | `expectedUpdatedAt` does not match                                                                                                                             |
| `SERIAL_TAKEN`                                                                      | 409  | Another asset has this serial number (case-insensitive)                                                                                                        |
| `EXPORT_TOO_LARGE`                                                                  | 409  | More than 5,000 assets match; narrow the filters                                                                                                               |
| `ASSET_NOT_AVAILABLE`                                                               | 409  | Only an Available asset can be allocated                                                                                                                       |
| `EMPLOYEE_INACTIVE`                                                                 | 409  | Only an active employee can receive an asset                                                                                                                   |
| `CATEGORY_INACTIVE`                                                                 | 409  | The asset's category is inactive                                                                                                                               |
| `NO_APPROVER`                                                                       | 409  | Approval is on and nobody could approve: the employee has no department, or no active user there holds the approve permission other than the recipient (CC-01) |
| `INVALID_ASSIGNMENT_STATE`                                                          | 409  | The assignment is not in a state that allows this step                                                                                                         |
| `EMPLOYEE_HOLDS_ASSETS`                                                             | 409  | The employee holds or is about to receive assets                                                                                                               |
| `INVALID_ASSET`, `INVALID_EMPLOYEE`                                                 | 400  | The asset or employee does not exist                                                                                                                           |
| `INVALID_ALLOCATION_DATE`                                                           | 400  | In the future, or before the purchase date                                                                                                                     |
| `SELF_ALLOCATION`, `SELF_APPROVAL`                                                  | 403  | Separation of duties (SOD-1, SOD-2)                                                                                                                            |
| `ASSIGNMENT_NOT_ACTIVE`                                                             | 409  | Only an active assignment can be returned                                                                                                                      |
| `INVALID_RETURN_STATE`                                                              | 409  | The return has already been inspected                                                                                                                          |
| `ALREADY_ACKNOWLEDGED`                                                              | 409  | The return was already acknowledged                                                                                                                            |
| `INVALID_ASSIGNMENT`, `INVALID_RETURN_DATE`, `NOTES_REQUIRED`                       | 400  | Unknown assignment; date in the future or before allocation; a lost asset without notes                                                                        |
| `SELF_RETURN`                                                                       | 403  | Separation of duties (SOD-3, RET-4)                                                                                                                            |
| `TOO_MANY_DOCUMENTS`                                                                | 409  | The asset already has 50 documents                                                                                                                             |
| `DOCUMENT_NOT_AVAILABLE`                                                            | 409  | The document has not been cleared by the malware scan                                                                                                          |
| `FILE_REQUIRED`                                                                     | 400  | No file part was sent                                                                                                                                          |
| `UNSUPPORTED_FILE`                                                                  | 400  | Not a PDF, PNG or JPEG within the size limit, or empty                                                                                                         |
| `FILE_REJECTED`                                                                     | 422  | The malware scan rejected the file                                                                                                                             |
| `PAYLOAD_TOO_LARGE`                                                                 | 413  | The request body is over the size limit                                                                                                                        |
| `INVALID_STATUS_TRANSITION`                                                         | 409  | The asset cannot move to that status from its current one                                                                                                      |
| `CURRENCY_IN_USE`                                                                   | 409  | The currency cannot change while assets have costs                                                                                                             |
| `LAST_SUPER_ADMIN`                                                                  | 409  | Would leave no active Super Admin                                                                                                                              |
| `CANNOT_CHANGE_OWN_STATUS`, `CANNOT_CHANGE_OWN_ROLES`                               | 409  | Self-action refused                                                                                                                                            |
| `USE_CHANGE_PASSWORD`                                                               | 409  | An administrator tried to reset their own password; use change-password                                                                                        |
| `USER_ALREADY_LINKED`                                                               | 409  | The user account belongs to another employee                                                                                                                   |
| `NO_EMPLOYEE_RECORD`                                                                | 409  | Profile edit for a user without an employee record                                                                                                             |
| `DEPARTMENT_HAS_EMPLOYEES`, `LOCATION_HAS_EMPLOYEES`, `EMPLOYEE_MANAGES_DEPARTMENT` | 409  | Deactivation blocked by active links                                                                                                                           |
| `PAYLOAD_TOO_LARGE`                                                                 | 413  | Body over 100 kB                                                                                                                                               |
| `UNSUPPORTED_MEDIA_TYPE`                                                            | 415  |                                                                                                                                                                |
| `RATE_LIMITED`                                                                      | 429  |                                                                                                                                                                |
| `INTERNAL_ERROR`                                                                    | 500  | Unexpected failure; only the `traceId` helps support find it in the logs                                                                                       |
| `SERVICE_UNAVAILABLE`                                                               | 503  | The database cannot be reached or no connection came free within 5 s; safe to retry. The web app also shows this when it cannot reach the API                  |
| `TIMEOUT`                                                                           | 503  | A database statement passed its 15 s limit or a transaction expired; safe to retry. The web app also shows this when the API does not answer in time (504)     |
| `NOT_READY`                                                                         | 503  | `/health/ready` only: a dependency the API needs is not usable. The log line `readiness.failed` names the check (`database` or `uploads`)                      |

Codes are stable: clients may depend on them; messages may change.

## 4. Planned endpoints

Named now so the shape stays consistent; details are fixed when each module is designed.

| Week | Module                  | Endpoints                                                                 |
| ---- | ----------------------- | ------------------------------------------------------------------------- |
| 3    | Transfers               | `/transfers` (create, acknowledge, approve, list)                         |
| 3    | Maintenance             | `/maintenance-requests` (create, assign, update status, attachments)      |
| 3    | Warranty and AMC        | `/assets/:id/warranties`, `/assets/:id/amc`, `/warranties/expiring`       |
| 3    | Lifecycle, depreciation | `/assets/:id/lifecycle`, `/assets/:id/retire`, `/assets/:id/depreciation` |
| 3    | Notifications           | `/notifications` (list, mark read)                                        |
| 4    | Dashboard, reports      | `/dashboard/summary`, `/reports/:reportId` (+ CSV and Excel export)       |
| 4    | Audit, settings         | `/audit-logs` (Super Admin), `/settings`                                  |
