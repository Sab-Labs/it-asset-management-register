# Module 3 Threat Model — Assets, Allocation and Returns (Week 2)

**Status:** Draft for human and Security review. Written on 2026-12-10, **before** any Week 2 code (SEC §4 step 2). The "Verified by" column names the planned test; each module updates it to the real test file once that test passes.
**Scope:** Organization settings (M1), the asset register and export (M2), asset documents (M3), allocation (M4) and returns (M5): their API, database and screens.
**Out of scope:** Transfers, maintenance, warranty alerts, depreciation and notifications (Week 3); reports and the audit-log screen (Week 4).

## 1. Classification

| Item         | Value                                                                                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Data handled | Asset records, including purchase cost, vendor and invoice number (internal). Uploaded invoices, documents and images (confidential: may contain names, addresses or prices). Who holds which asset (personal data, internal). |
| Risk tier    | Security-sensitive: authorization scoping, file handling, workflow integrity (SEC §10)                                                                                                                                         |
| ASVS target  | Level 2, proposed (SEC-10)                                                                                                                                                                                                     |

## 2. Assets

1. Integrity of the register: tags, serial numbers, status and condition.
2. Custody: who holds an asset, and since when. This decides accountability for loss and damage.
3. Uploaded files, and the server that stores them.
4. Confidentiality of cost, invoice and holder data outside a user's scope.
5. History: lifecycle and audit rows that prove what happened.

## 3. Actors and trust boundaries

| Actor              | Week 2 permissions (decision SEC-13)                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Super Admin        | Settings; read, manage and export all assets; allocate, cancel, process and inspect returns; own read and acknowledge |
| Asset Manager      | As Super Admin, except settings                                                                                       |
| IT Support         | Read all assets and assignments; own read and acknowledge                                                             |
| Department Manager | Read assets and assignments of their department; approve allocations for their department; own read and acknowledge   |
| Employee           | Own read and acknowledge                                                                                              |

Trust boundaries:

- the browser and the web server;
- the web server and the API (`/api` rewrite);
- the API and PostgreSQL;
- the API and the upload directory (`UPLOAD_DIR`);
- the API and the malware scanner (SEC-12).

Uploaded file content is untrusted until the scanner marks it clean.

## 4. Threats and controls

| #   | Threat                                                                                                    | STRIDE                 | Control                                                                                                                                                                                              | Verified by (planned)                                    |
| --- | --------------------------------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| T40 | A user reads an asset, assignment or return outside their scope (IDOR)                                    | Information disclosure | Scope resolver per resource from trusted auth context only (all, department, own, none); applied to lists, single reads, history, documents and export; out of scope returns 404                     | Scope unit tests (≥90% branches); authorization matrix   |
| T41 | Scope is guessed when the caller's context is incomplete                                                  | Elevation of privilege | Uncertain scope is denied: a department permission without a department, or own-only without an employee record, returns 403                                                                         | Authorization matrix ("no employee record" caller)       |
| T42 | A role performs an action it was not granted                                                              | Elevation of privilege | Every endpoint declares a permission (SEC-13); role permission sets pinned by `role-definitions.spec.ts`                                                                                             | Authorization matrix; role-definitions spec              |
| T43 | Mass assignment: setting status, tag, id, creator or approval fields through a request                    | Tampering              | Strict DTOs refuse unknown fields; status changes only through workflow endpoints guarded by a state machine                                                                                         | Integration tests per endpoint                           |
| T44 | An asset is allocated twice, or allocated while not Available                                             | Tampering              | Conditional `UPDATE … WHERE status = 'available'` in a serializable transaction; partial unique index allowing one open assignment per asset                                                         | Concurrency test (two simultaneous allocations)          |
| T45 | Someone other than the assignee acknowledges an allocation or return                                      | Spoofing               | Acknowledge requires the permission **and** that the assignment's employee is the caller's own employee record                                                                                       | Object-level tests                                       |
| T46 | Self-dealing: allocating to oneself, approving one's own allocation, returning one's own asset            | Elevation of privilege | SOD-1 to SOD-3 checked in the use cases                                                                                                                                                              | Use-case unit tests; integration tests                   |
| T47 | A Department Manager approves an allocation outside their department                                      | Elevation of privilege | Approval checks that the assignee is in the approver's department, and that the assignment is `pending_approval`                                                                                     | Object-level tests                                       |
| T48 | A returned asset is allocated again before inspection                                                     | Tampering              | Return sets the asset to `pending_inspection`; only an inspection with outcome `available` makes it allocatable                                                                                      | State-machine tests; integration test                    |
| T49 | Malicious upload: type spoofing, polyglot, SVG or HTML with script, oversize, many files                  | Tampering, DoS         | Signature allow-list (PDF, PNG, JPEG); declared type and extension ignored; size limits (10 MB, 5 MB, no empty files); one file per request; 50 per asset; upload rate limit                         | Upload security tests                                    |
| T50 | Malware stored and later downloaded by staff                                                              | Tampering              | Files are quarantined until a scanner marks them clean (SEC-14); downloads of quarantined or rejected files are refused                                                                              | Quarantine tests with a test-only scanner                |
| T51 | Path traversal or overwrite through the file name                                                         | Tampering              | Stored under a generated UUID name; resolved path checked to stay inside `UPLOAD_DIR`; original name is display-only and sanitized                                                                   | Upload security tests                                    |
| T52 | Stored content runs in the browser when downloaded; header injection through the file name                | Tampering              | Downloads send `Content-Disposition: attachment` (RFC 6266 encoded), `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`                                                | Download header tests                                    |
| T53 | CSV export opens a formula in a spreadsheet (CSV injection)                                               | Tampering              | Cells starting with `=`, `+`, `-`, `@`, tab or carriage return are prefixed with `'`; all cells quoted                                                                                               | Export unit tests                                        |
| T54 | Bulk data exfiltration through export or large lists                                                      | Information disclosure | Export requires `assets.export` and the read scope; capped at 5,000 rows; every export audited; lists keep the page-size cap                                                                         | Export integration tests                                 |
| T55 | Duplicate tags or serial numbers, or tag collisions under load                                            | Tampering              | Tags generated inside the create transaction from a per-category sequence row; unique constraint on tag; partial unique index on the upper-case serial                                               | Concurrency test (20 parallel creates); constraint tests |
| T56 | Partial state after a failure mid-workflow (status changed, record missing)                               | Tampering              | Each workflow step, its lifecycle row and its audit row run in one transaction                                                                                                                       | Rollback test with an injected failure                   |
| T57 | Lost update on asset or settings edits                                                                    | Tampering              | `expectedUpdatedAt` precondition (`STALE_UPDATE`)                                                                                                                                                    | Integration tests                                        |
| T58 | Changing settings to break tag generation or enable approval silently                                     | Tampering              | `admin.settings.manage` only (Super Admin); see T61–T65 for validation, singleton and audit                                                                                                          | Integration tests                                        |
| T59 | Unnoticed probing of other users' records                                                                 | Repudiation            | 403 and out-of-scope 404 responses write an `authz.denied` security event (no body, no personal data); downloads and exports audited                                                                 | Audit and log tests                                      |
| T60 | Deactivating an employee who still holds assets loses custody                                             | Repudiation            | FUN-21: deactivation refused with `EMPLOYEE_HOLDS_ASSETS` while an assignment is open                                                                                                                | Integration test                                         |
| T61 | Invalid settings stored (unknown currency or time zone, bad prefix) break tag generation or display later | Tampering              | Currency checked against ISO 4217 and time zone against IANA (`Intl.supportedValuesOf`); prefix `^[A-Z0-9]{1,10}$`; database checks repeat each rule; reminder days 1–6 distinct whole numbers 0–365 | M1 unit, integration and database tests                  |
| T62 | A second settings row, or none, makes behaviour depend on which row is read                               | Tampering              | Singleton table: primary key `id = 1` with `ck_organization_settings_singleton`; the migration inserts the default row and the seed restores it without overwriting                                  | M1 database tests                                        |
| T63 | A prefix change produces duplicate asset tags                                                             | Tampering              | The prefix applies to new tags only; sequences are per category, so a reused prefix cannot repeat a number; the unique tag constraint backs this (M2a)                                               | M2a integration test                                     |
| T64 | Changing the currency silently changes the meaning of recorded purchase costs                             | Tampering              | Allowed in M1, where no costs exist yet. From M2a a currency change is refused with `CURRENCY_IN_USE` once any asset has a cost                                                                      | M2a integration test                                     |
| T66 | A Department Manager reads assets of another department by id, list filter or search                      | Information disclosure | `resolveAssetScope` from the trusted session only; the department filter is forced to the caller's own; out-of-scope ids answer 404 and log `authz.denied`; no department → 403                      | M2a unit and security tests                              |
| T67 | Custom values carry unexpected keys, wrong types or bulk data                                             | Tampering              | Checked against the category's field definitions: no unknown keys, required keys present, typed values, text ≤ 500 characters; the column must be a JSON object                                      | M2a unit and integration tests                           |
| T68 | Moving an asset to another category leaves its tag pointing at the wrong category                         | Tampering              | Category is set at registration only; the edit DTO has no category field, so an attempt is refused as an unknown field                                                                               | M2a security test                                        |
| T69 | Purchase costs lose precision or turn negative                                                            | Tampering              | Cost travels as a decimal string (≤ 12 digits, 2 decimals) and is stored as `numeric(14,2)` with `ck_assets_purchase_cost_nonnegative`                                                               | M2a unit and database tests                              |
| T70 | An asset is marked lost or found without a trace or reason                                                | Repudiation            | Status changes only through `PATCH /assets/:id/status` with a required reason; the change, its lifecycle row and its audit row share one transaction                                                 | M2a integration test                                     |
| T71 | An exported cell is run as a formula when opened in a spreadsheet (CSV injection)                         | Tampering              | Every cell starting with `=`, `+`, `-`, `@`, tab or CR is prefixed with `'`; quoting per RFC 4180                                                                                                    | M2b unit and integration tests                           |
| T72 | An export leaks assets outside the caller's scope, or to a role that should not export                    | Information disclosure | `assets.export` (Super Admin, Asset Manager) plus the asset read scope; filters applied inside the scope                                                                                             | M2b security tests                                       |
| T73 | A huge export exhausts memory or the database                                                             | Denial of service      | At most 5,000 rows; more is refused with 409 `EXPORT_TOO_LARGE` before any file is built                                                                                                             | M2b boundary test                                        |
| T74 | Bulk data leaves the system without a trace                                                               | Repudiation            | One `asset.export` audit row with the row count, columns and filter names                                                                                                                            | M2b integration test                                     |
| T75 | A document is read through another asset's id, or after removal                                           | Information disclosure | The document must belong to the asset in the path and not be removed; the asset read scope applies first; otherwise 404                                                                              | M3 security tests                                        |
| T76 | Upload storage fills the disk, or a failed write leaves orphan files                                      | Denial of service      | 10 MB per file, 50 current documents per asset, strict rate limit; a failed database write deletes the stored file                                                                                   | M3 integration tests                                     |
| T77 | Documents are removed without a trace, or lost for an investigation                                       | Repudiation            | Removal is soft: the row and bytes stay, with remover and time; upload, download and removal are audited without file names                                                                          | M3 integration tests                                     |
| T78 | Confidential invoices are readable on the server disk                                                     | Information disclosure | Stored outside the web root under UUID names; disk encryption and file permissions are an operations control (residual risk, SEC-11)                                                                 | Not testable in code                                     |
| T65 | A settings change is made but cannot be attributed                                                        | Repudiation            | One `settings.update` audit row per real change, in the same transaction, listing the changed field names only; a request that changes nothing writes nothing                                        | M1 integration test                                      |

Also applies from earlier models: T8 (deny by default), T15 (no personal data in logs), T16 (error contract), T19 (allow-listed sort fields), T29 (stale updates), T30 (no deletes).

## 5. Personal and confidential data

- Asset responses show the holder's name and employee code only within the caller's read scope.
- Uploaded files may contain personal data. They are never logged, never sent to the browser inline, and kept with soft removal only. Retention is set by Security (FUN-24, FUN-26).
- Audit rows record ids and outcomes, never file content or document names.
- Tests, seed data and end-to-end runs use synthetic data only.

## 6. Failure modes

| Failure                                         | Behaviour                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| Scanner not configured or unreachable           | Files stay quarantined; downloads refused (fails closed)            |
| `UPLOAD_DIR` missing or not writable at startup | The API refuses to start                                            |
| Serialization conflict in a workflow            | 409 `CONFLICT`; nothing changes; the caller retries                 |
| Tag sequence row missing for a category         | Created inside the same transaction; the unique constraint backs it |
| Export over the row cap                         | 409 `EXPORT_TOO_LARGE`; nothing exported                            |

## 7. Residual risks and open items

| #   | Item                                                                                                       | Owner     |
| --- | ---------------------------------------------------------------------------------------------------------- | --------- |
| O6  | Malware scanner not chosen (SEC-12). Uploads cannot be downloaded until it is; M3 cannot merge until then. | Security  |
| R6  | IT Support reads every asset and assignment (FUN-10 approved). Needed for support work.                    | Developer |
| R7  | Rate limits are per process (as SEC-06 R2), so they are weaker if the API runs on several instances.       | Developer |
