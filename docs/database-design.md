# Database Design

PostgreSQL 18 with Prisma 7. The schema is in `apps/api/prisma/schema.prisma`; every change is a migration in `apps/api/prisma/migrations/`. Week 1 tables are described in full; the tables REQ §5 suggests for later weeks are shown as **planned**.

## 1. Conventions

- Tables and columns are `snake_case`; Prisma models map to them with `@@map` and `@map`.
- Constraint names are fixed: `pk_`, `fk_`, `uq_`, `ck_`, `idx_` (CG §11).
- Primary keys are UUIDs from `gen_random_uuid()`.
- Instants are `timestamptz(3)`; every table has `created_at`, and mutable tables also have `updated_at`.
- Money will be `numeric(14,2)` (asset tables, planned).
- Emails and category names are `citext`, so uniqueness ignores case.
- Foreign keys use `ON DELETE RESTRICT`: nothing cascades away history.
- **No hard deletes** where history matters: rows are deactivated (`is_active`, `employment_status`) (FUN-02).
- `CHECK` constraints, the `citext` extension and the audit trigger are written by hand in the migration SQL, because Prisma cannot express them.

## 2. ER diagram

Solid entities exist today. Entities under "Planned" follow REQ §5 and will be designed with their module; their columns are not final.

```mermaid
erDiagram
    users ||--o{ user_roles : "holds"
    roles ||--o{ user_roles : "granted in"
    users ||--o{ user_roles : "assigned (assigned_by_id)"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "granted by"
    users ||--o| employees : "is linked to"
    departments ||--o{ employees : "employs"
    locations ||--o{ employees : "based at"
    employees ||--o{ employees : "reports to"
    employees ||--o{ departments : "heads (manager_employee_id)"
    users ||--o{ refresh_tokens : "has sessions"
    refresh_tokens ||--o| refresh_tokens : "replaced by"
    users ||--o{ audit_logs : "acts in"

    users {
        uuid id PK
        citext email UK
        text password_hash
        boolean is_active
        boolean must_change_password
        timestamptz temporary_password_expires_at
        int failed_login_count
        timestamptz locked_until
        timestamptz last_login_at
        timestamptz password_changed_at
        int token_version
        timestamptz created_at
        timestamptz updated_at
    }
    roles {
        uuid id PK
        text code UK
        text name
        boolean is_system
    }
    permissions {
        uuid id PK
        text code UK
        text description
    }
    role_permissions {
        uuid role_id PK,FK
        uuid permission_id PK,FK
    }
    user_roles {
        uuid user_id PK,FK
        uuid role_id PK,FK
        uuid assigned_by_id FK
    }
    employees {
        uuid id PK
        uuid user_id UK,FK
        text employee_code UK
        text full_name
        citext email UK
        text contact_number
        text designation
        uuid department_id FK
        uuid location_id FK
        uuid reporting_manager_id FK
        employment_status employment_status
    }
    departments {
        uuid id PK
        text code UK
        text name
        text description
        uuid manager_employee_id FK
        boolean is_active
    }
    locations {
        uuid id PK
        text code UK
        text name
        text address
        boolean is_active
    }
    asset_categories {
        uuid id PK
        text code UK
        citext name UK
        text description
        jsonb custom_field_definitions
        boolean is_system
        boolean is_active
    }
    refresh_tokens {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        uuid family_id
        timestamptz expires_at
        timestamptz revoked_at
        uuid replaced_by_id UK,FK
        text user_agent
        inet ip_address
    }
    audit_logs {
        uuid id PK
        uuid actor_id FK
        text action
        text entity_type
        text entity_id
        audit_outcome outcome
        jsonb metadata
        inet ip_address
        text trace_id
        timestamptz created_at
    }
```

### Planned tables (Weeks 2–4)

```mermaid
erDiagram
    asset_categories ||--o{ assets : "classifies"
    departments ||--o{ assets : "responsible for"
    locations ||--o{ assets : "holds"
    assets ||--o{ asset_documents : "has"
    assets ||--o{ asset_assignments : "allocated in"
    employees ||--o{ asset_assignments : "receives"
    asset_assignments ||--o| asset_returns : "closed by"
    assets ||--o{ asset_transfers : "moved by"
    assets ||--o{ asset_maintenance_requests : "serviced in"
    asset_maintenance_requests ||--o{ asset_maintenance_events : "history"
    asset_maintenance_requests ||--o{ asset_documents : "reports and invoices"
    assets ||--o| asset_retirements : "retired by"
    assets ||--o{ asset_amc_contracts : "covered by"
    assets ||--o{ asset_lifecycle : "history"
    users ||--o{ notifications : "receives"
```

Design rules already decided for them:

- One active assignment per asset, enforced by a partial unique index (BR-14).
- Unique asset tag, and a unique serial number when present (FUN-17).
- Money is `numeric(14,2)`.
- Lifecycle history is append-only.
- Allocation, return, transfer and retirement each run in one transaction with their history and audit rows (REQ §5).

## 3. Table catalogue (built)

| Table                        | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Keys and constraints                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Indexes                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `users`                      | Sign-in accounts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `pk_users`, `uq_users_email` (citext), `ck_users_email_not_blank`, `ck_users_password_hash_not_blank`, `ck_users_failed_login_count_nonnegative`, `ck_users_token_version_nonnegative`                                                                                                                                                                                                                                                                                                                                                                            | unique email                                                                                                     |
| `roles`                      | The five system roles                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `pk_roles`, `uq_roles_code`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |                                                                                                                  |
| `permissions`                | Permission strings (`admin.users.manage`, …)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `pk_permissions`, `uq_permissions_code`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |                                                                                                                  |
| `role_permissions`           | Role → permission                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `pk_role_permissions` (role_id, permission_id), `fk_role_permissions_role_id`, `fk_role_permissions_permission_id`                                                                                                                                                                                                                                                                                                                                                                                                                                                | `idx_role_permissions_permission_id`                                                                             |
| `user_roles`                 | User → role, with who assigned it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `pk_user_roles` (user_id, role_id), `fk_user_roles_user_id`, `fk_user_roles_role_id`, `fk_user_roles_assigned_by_id`                                                                                                                                                                                                                                                                                                                                                                                                                                              | `idx_user_roles_role_id`                                                                                         |
| `employees`                  | Employee records; optional link to a user                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `pk_employees`, `uq_employees_user_id`, `uq_employees_employee_code`, `uq_employees_email`, `fk_employees_user_id`, `fk_employees_department_id`, `fk_employees_location_id`, `fk_employees_reporting_manager_id`, `ck_employees_not_own_manager`                                                                                                                                                                                                                                                                                                                 | `idx_employees_department_id`, `idx_employees_location_id`, `idx_employees_reporting_manager_id`                 |
| `departments`                | Departments, with an optional head                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `pk_departments`, `uq_departments_code`, `fk_departments_manager_employee_id`, `ck_departments_code_not_blank`, `ck_departments_name_not_blank`                                                                                                                                                                                                                                                                                                                                                                                                                   | `idx_departments_manager_employee_id`                                                                            |
| `locations`                  | Office and asset locations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `pk_locations`, `uq_locations_code`, `ck_locations_code_not_blank`, `ck_locations_name_not_blank`                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |                                                                                                                  |
| `asset_categories`           | Categories and their custom field definitions; optional depreciation defaults (M11, DPR-3): `default_useful_life_years` (1–50) and `default_residual_percent` (`numeric(5,2)`, 0–100), applied to new assets only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `pk_asset_categories`, `uq_asset_categories_code`, `uq_asset_categories_name` (citext), `ck_asset_categories_code_not_blank`, `ck_asset_categories_name_not_blank`, `ck_asset_categories_custom_fields_array`                                                                                                                                                                                                                                                                                                                                                     |                                                                                                                  |
| `refresh_tokens`             | Refresh sessions; only the SHA-256 of each token is stored                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `pk_refresh_tokens`, `uq_refresh_tokens_token_hash`, `uq_refresh_tokens_replaced_by_id`, `fk_refresh_tokens_user_id`, `fk_refresh_tokens_replaced_by_id`, `ck_refresh_tokens_expires_after_created`                                                                                                                                                                                                                                                                                                                                                               | `idx_refresh_tokens_user_id`, `idx_refresh_tokens_family_id`                                                     |
| `organization_settings`      | The one row of organization-wide settings (M1, FUN-16, SET-1, SET-2)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `pk_organization_settings`, `ck_organization_settings_singleton` (id = 1), `ck_organization_settings_name_not_blank`, `ck_organization_settings_currency_format`, `ck_organization_settings_time_zone_not_blank`, `ck_organization_settings_asset_tag_prefix_format`, `ck_organization_settings_warranty_reminder_days` (1–6 days, each 0–365, no NULLs)                                                                                                                                                                                                          |                                                                                                                  |
| `assets`                     | The asset register (M2a, Module 4; FUN-11, FUN-17, AST-1, AST-2). M11 (DEP-1, DPR-1, DPR-2) adds `useful_life_years` (1–50) and `residual_value` (`numeric(14,2)`; needs a purchase cost and may not exceed it, `ck_assets_residual_value`). Depreciation figures are calculated on read and never stored                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `pk_assets`, `uq_assets_asset_tag`, `uq_assets_serial_number_upper` (partial, case-insensitive), `fk_assets_category_id`, `fk_assets_location_id`, `fk_assets_department_id`, `fk_assets_created_by_id` (all restrict), `ck_assets_asset_tag_not_blank`, `ck_assets_name_not_blank`, `ck_assets_purchase_cost_nonnegative` (`numeric(14,2)`), `ck_assets_warranty_dates`, `ck_assets_custom_values_object`; indexes on status, category, department, location                                                                                                     |
| `asset_tag_sequences`        | The last tag number used per category                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `pk_asset_tag_sequences` (category_id), `fk_asset_tag_sequences_category_id`, `ck_asset_tag_sequences_last_value_positive`                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `asset_lifecycle_events`     | One row per asset status change, with reason and actor                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `pk_asset_lifecycle_events`, `fk_asset_lifecycle_events_asset_id`, `fk_asset_lifecycle_events_actor_id`, index on (asset_id, created_at)                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `asset_documents`            | Invoices, documents and images attached to an asset (M3, FUN-15, DOC-1 to DOC-4); the file itself lives under `UPLOAD_DIR` with a UUID name                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `pk_asset_documents`, `uq_asset_documents_storage_name`, `fk_asset_documents_asset_id`, `fk_asset_documents_uploaded_by_id`, `fk_asset_documents_removed_by_id` (all restrict), `ck_asset_documents_name_not_blank`, `ck_asset_documents_size_bytes` (1 byte to 10 MB), `ck_asset_documents_content_type` (PDF, PNG, JPEG), `ck_asset_documents_image_kind` (images are PNG or JPEG), `ck_asset_documents_sha256_format`, `ck_asset_documents_removal` (removed time and remover set together); index on (asset_id, uploaded_at)                                  |
| `asset_assignments`          | Allocations of assets to employees and their workflow (M4, REQ Module 6; ALC-1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `pk_asset_assignments`, `fk_asset_assignments_asset_id`, `fk_asset_assignments_employee_id`, `fk_asset_assignments_allocated_by_id`, `fk_asset_assignments_decided_by_id`, `fk_asset_assignments_cancelled_by_id` (all restrict), `uq_asset_assignments_open_asset` (partial: one open assignment per asset, BR-14), `ck_asset_assignments_decision`, `ck_asset_assignments_cancellation`, `ck_asset_assignments_acknowledgement`, `ck_asset_assignments_text_not_blank`; indexes on (asset_id, allocated_at), (employee_id, allocated_at), status and each actor |
| `asset_returns`              | Returns of assignments and their inspection (M5, REQ Module 7; RET-1 to RET-4)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `pk_asset_returns`, `fk_asset_returns_assignment_id`, `fk_asset_returns_processed_by_id`, `fk_asset_returns_inspected_by_id` (all restrict), `uq_asset_returns_assignment_id` (one return per assignment), `ck_asset_returns_inspection`, `ck_asset_returns_text_not_blank`; indexes on status, processed_at and each actor                                                                                                                                                                                                                                       |
| `asset_transfers`            | Transfers between employees, departments and locations (M7, REQ Module 8; TRF-1, TRF-2)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `pk_asset_transfers`; foreign keys `fk_asset_transfers_*` to assets, assignments, employees, departments, locations and users (all restrict); `uq_asset_transfers_to_assignment_id`; `uq_asset_transfers_open_asset` (partial: one pending transfer per asset); `ck_asset_transfers_target`, `ck_asset_transfers_completion`, `ck_asset_transfers_decision`, `ck_asset_transfers_cancellation`, `ck_asset_transfers_text_not_blank`; indexes on asset, status, requested_at and each actor                                                                        |
| `asset_amc_contracts`        | AMC contracts per asset, never deleted; one asset's contracts never overlap (M8, REQ Module 9; WAR-1). The warranty itself is the `assets` columns `warranty_start_date`, `warranty_end_date`, `warranty_provider` and `warranty_reference`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `pk_asset_amc_contracts`; `fk_asset_amc_contracts_asset_id` and `fk_asset_amc_contracts_created_by_id` (restrict); `ck_asset_amc_contracts_dates` (end ≥ start), `ck_asset_amc_contracts_cost` (null or ≥ 0), `ck_asset_amc_contracts_text` (vendor and reference not blank, notes null or not blank); indexes on asset and end date; `idx_assets_warranty_end_date` on `assets`                                                                                                                                                                                  |
| `asset_maintenance_requests` | Repair requests (M9, REQ Module 10; FUN-18, MNT-1 to MNT-6): asset, issue, priority, status, assigned technician, provider, `repair_cost numeric(14,2) ≥ 0`, start and completion dates, the asset status before work started (`prior_asset_status`), resolution notes, cancel reason, raised by. At most one open request per asset (`uq_asset_maintenance_requests_open_asset`, partial on open, assigned, in progress and pending parts). Checks: completed ⇔ completion date and notes; assigned and later states need a technician; a start date exactly when work has started, with the prior status recorded then; completion not before start.                                                                                                                                      |
| `asset_maintenance_events`   | One row per maintenance status change (BR-29): from and to status, actor, optional short note, time. The asset itself also gets an `asset_lifecycle_events` row when it enters or leaves Maintenance (BR-33).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `asset_retirements`          | One per retired asset (M10, REQ Module 11; FUN-22, RTR-1 to RTR-5, BR-34 to BR-36): reason (≤500), retirement date, optional disposal method, date and `disposal_value numeric(14,2) ≥ 0`, notes (≤1000), retired by, created and updated times. Unique asset (`uq_asset_retirements_asset_id`). Checks: the disposal date is not before the retirement date (`ck_asset_retirements_dates`), the value is not negative (`ck_asset_retirements_value`), the reason is not blank (`ck_asset_retirements_text`). Retiring also writes an `asset_lifecycle_events` row, completes a waiting return with outcome `retired` and cancels an open maintenance request, in one transaction. The lifecycle stages are derived from `asset_lifecycle_events` on read; nothing extra is stored (RTR-4). |
| `audit_logs`                 | Append-only record of security events and state changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `pk_audit_logs`, `fk_audit_logs_actor_id`; trigger `trg_audit_logs_append_only` rejects every `UPDATE` and `DELETE`                                                                                                                                                                                                                                                                                                                                                                                                                                               | `idx_audit_logs_entity` (entity_type, entity_id), `idx_audit_logs_actor_created_at`, `idx_audit_logs_created_at` |

Enums: `employment_status` (`active`, `inactive`), `audit_outcome` (`success`, `failure`), `asset_condition` (`new`, `good`, `fair`, `damaged`), `asset_status` (`available`, `reserved`, `assigned`, `pending_inspection`, `maintenance`, `retired`, `lost`), `asset_document_kind` (`invoice`, `document`, `image`, `service_report`), `document_scan_status` (`quarantined`, `clean`), `assignment_status` (`pending_approval`, `pending_acknowledgement`, `active`, `rejected`, `cancelled`, `returned`), `return_status` (`pending_inspection`, `completed`), `inspection_outcome` (`available`, `maintenance`, `lost`, `retired`; `retired` is set only by retirement, RTR-1), `maintenance_priority` (`low`, `medium`, `high`, `critical`), `maintenance_status` (`open`, `assigned`, `in_progress`, `pending_parts`, `completed`, `cancelled`), `disposal_method` (`sold`, `donated`, `recycled`, `scrapped`, `returned_to_vendor`, `other`).

## 4. Integrity rules enforced in the database

- **Uniqueness** of emails, codes, category names and token hashes, so concurrent requests cannot create duplicates. The API maps a violation to `409` with `CODE_TAKEN`, `NAME_TAKEN` or `EMAIL_TAKEN`.
- **No self-reporting:** `ck_employees_not_own_manager`. Longer reporting cycles are blocked by the use case (`apps/api/src/employees/reporting-chain.ts`).
- **Custom fields are an array:** `ck_asset_categories_custom_fields_array`. The shape of each field is validated by the API (FUN-04).
- **Asset tags and serial numbers are unique:** `uq_assets_asset_tag`, and `uq_assets_serial_number_upper` on `upper(serial_number)`, so `sn-1` and `SN-1` clash (`SERIAL_TAKEN`). Custom values must be a JSON object; their shape is checked by the API against the category.
- **Audit rows cannot be changed or deleted,** even by application code: `reject_audit_log_change()` trigger.

## 5. Transactions

Each state change and its audit row are written in one transaction through `AuditService.record(transaction, …)`. Examples:

- **Create user:** user, roles and audit row.
- **Set roles or status:** the change, `token_version` bump, refresh token revocation and audit row. Serializable, so two administrators cannot remove the last Super Admin at the same time.
- **Organization settings:** the change is written only if `updated_at` still matches the copy the administrator read (conditional update), with its `settings.update` audit row in the same transaction. Saving unchanged values writes nothing.
- **Register an asset:** the tag number comes from an `INSERT … ON CONFLICT DO UPDATE … RETURNING` on `asset_tag_sequences` inside the same transaction as the asset, its first lifecycle event and its `asset.create` audit row, so concurrent registrations get different tags, and a failed registration rolls back its tag number with everything else.
- **Edit or change an asset's status:** conditional on `updated_at` (`STALE_UPDATE`), with the lifecycle event (status changes only) and the `asset.update` or `asset.status` audit row in the same transaction.
- **Upload a document:** the file is checked and written to disk first; the row, the 50-per-asset count check and the `asset.document.upload` audit row then run in one serializable transaction. If anything fails, the file is deleted again. Removal is a soft delete (`removed_at`, `removed_by_id`) with its `asset.document.remove` audit row; the file stays on disk for the record.
- **Allocate, approve, reject, acknowledge, cancel:** serializable. The asset moves only if it is still in the expected status (`Available → Reserved`, `Reserved → Assigned` or `Available`), and the assignment only if it is still in the expected status, with the lifecycle event and audit row in the same transaction (BR-15). Concurrent requests: one wins, the other gets 409. Deactivating an employee checks for open assignments in the same transaction (FUN-21).
- **Process a return, inspect:** serializable. The assignment closes only if still active and the asset moves only if still Assigned (then Pending inspection); inspection completes only a pending return and moves the asset only if still Pending inspection. The return, lifecycle event and audit row are written in the same transaction (BR-15); a concurrent request gets 409.
- **Master data:** create, update and activate or deactivate, each with its audit row. The checks for active employees run inside the same transaction.

## 6. Data lifecycle

| Data           | Kept                                                        |
| -------------- | ----------------------------------------------------------- |
| Users          | Deactivated, never deleted                                  |
| Master data    | Deactivated, never deleted                                  |
| Assets         | Never deleted; lost and, later, retired are statuses        |
| Refresh tokens | Revoked rows kept for reuse detection. Clean-up job planned |
| Audit logs     | Append-only. Retention to be set by Security (FUN-24)       |

## 7. Migrations and seed

| Migration                                  | Content                                                                                                                                                                                                                             |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261209123257_init_auth`                 | `citext`; users, roles, permissions, role and user mappings, employees, departments, refresh tokens, audit logs, append-only trigger                                                                                                |
| `20261209151403_add_master_data`           | `locations`, `asset_categories`; `employees.location_id`; `departments.description` and `manager_employee_id`; check constraints                                                                                                    |
| `20261211090000_add_organization_settings` | `organization_settings` with its checks, and the one default row (My Organization, USD, UTC, AST, approval off, reminders 90, 60, 30, 0). Recovery: restore the pre-migration backup, or drop the table; nothing references it yet. |

| `20261211150000_add_asset_register` | `asset_condition` and `asset_status` enums; `assets`, `asset_tag_sequences`, `asset_lifecycle_events` with their checks and indexes. Recovery: restore the pre-migration backup, or drop the three tables and two enums in reverse order while no assets exist. |
| `20261211180000_add_asset_documents` | `asset_document_kind` and `document_scan_status` enums; `asset_documents` with its checks and index. Recovery: restore the pre-migration backup, or drop the table and two enums while no documents exist; files under `UPLOAD_DIR` are then removed by hand. |
| `20261211210000_add_asset_assignments` | `assignment_status` enum; `asset_assignments` with its checks, indexes and the partial unique index on open assignments. Recovery: restore the pre-migration backup, or drop the table and enum after moving every Reserved or Assigned asset back to Available. |
| `20261211230000_add_asset_returns` | `return_status` and `inspection_outcome` enums; `asset_returns` with its checks, unique assignment and indexes. Recovery: restore the pre-migration backup, or drop the table and enums after inspecting every Pending inspection asset. |
| `20261214100000_add_asset_transfers` | `transfer_kind` and `transfer_status` enums; `transferred` added to `assignment_status` and to `ck_asset_assignments_acknowledgement`; `asset_transfers` with its checks, partial unique index and indexes. Recovery: restore the pre-migration backup; an enum value cannot be dropped in place, so a rollback without the backup needs a new type and a column swap after closing every open transfer. |
| `20261214120000_add_warranty_amc` | `warranty_provider` and `warranty_reference` on `assets` with an index on the warranty end date; `asset_amc_contracts` with its checks and indexes. Recovery: drop the table and the two columns (no other table refers to them), or restore the pre-migration backup to keep the data. |
| `20261214140000_add_maintenance` | `maintenance_priority` and `maintenance_status` enums; `asset_maintenance_requests` and `asset_maintenance_events` with their checks, foreign keys, indexes and the partial unique index on open requests; `service_report` added to `asset_document_kind`; nullable `maintenance_request_id` on `asset_documents` with its foreign key and index. Recovery: before any request exists, drop the two tables, the column and the enums (an added enum value cannot be removed in PostgreSQL, so `service_report` stays unused). Afterwards, roll forward only: the requests are part of the asset history. |
| `20261214160000_add_asset_retirements` | `disposal_method` enum; `retired` added to `inspection_outcome`; `asset_retirements` with its checks, unique asset, foreign keys and indexes on retirement date and retirer. Recovery: before any asset is retired, drop the table and the enum (the added `retired` outcome cannot be removed in PostgreSQL and stays unused). Afterwards, roll forward only: retirements are part of the asset history. |
| `20261215090000_add_depreciation` | `useful_life_years` and `residual_value` on `assets`; `default_useful_life_years` and `default_residual_percent` on `asset_categories`; checks `ck_assets_useful_life`, `ck_assets_residual_value`, `ck_asset_categories_default_life` and `ck_asset_categories_default_residual`. Recovery: drop the four checks and four columns (no other table refers to them; the figures are derived), or restore the pre-migration backup to keep the settings. |

Migrations only add (expand); nothing has been dropped.

The seed (`npm run db:seed`, `apps/api/src/database/seed/`) is idempotent. It creates:

- the permissions and the five roles;
- the 15 default asset categories (`apps/api/src/asset-categories/default-categories.ts`), never overwriting later edits;
- the first Super Admin from `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`, with a forced password change.
