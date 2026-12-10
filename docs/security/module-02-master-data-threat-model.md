# Module 2 Threat Model — Master Data

**Status:** Draft for human and Security review. Written on 2026-12-10, **after** the implementation on `feature/master-data-api` (see the process note in `threat-model.md`). Every control below was checked against the code and its tests.
**Scope:** Departments, locations, asset categories (with custom field definitions) and employees: their API and, from S5, their screens.
**Out of scope:** Authentication and users (Module 1 model); assets that will reference these records (Week 2 model).

## 1. Classification

| Item         | Value                                                                                                                                                                                     |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data handled | Employee personal data: full name, work email, contact number, designation, department, location, reporting line, linked user account. Reference data: departments, locations, categories |
| Risk tier    | Security-sensitive: authorization scoping and personal data (SEC §10)                                                                                                                     |
| ASVS target  | Level 2, proposed (SEC-10)                                                                                                                                                                |

## 2. Assets

1. Employee personal data.
2. Integrity of the organization structure (departments, heads, reporting lines), which later decides approvals and data scope.
3. Integrity of reference data used by assets (categories and their custom fields).
4. History: records that later assets and audit rows refer to.

## 3. Actors

| Actor                     | Permissions (Week 1)                                 |
| ------------------------- | ---------------------------------------------------- |
| Super Admin               | Read and manage all four resources                   |
| Asset Manager, IT Support | Read reference data; read all employees              |
| Department Manager        | Read reference data; read own department's employees |
| Employee                  | Read reference data only                             |

## 4. Threats and controls

| #   | Threat                                                                                                              | STRIDE                 | Control                                                                                                                                                                                                                  | Verified by                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| T21 | Department Manager reads employees of another department (IDOR)                                                     | Information disclosure | `resolveEmployeeScope` in the use case: department scope applied to lists and single reads; a manager without a department sees none                                                                                     | `master-data.integration.spec.ts` ("a department manager")   |
| T22 | Existence of out-of-scope employees revealed through 403 versus 404                                                 | Information disclosure | Out-of-scope reads return 404, the same as missing records; a list filtered by another department returns empty                                                                                                          | `master-data.integration.spec.ts`                            |
| T23 | A role without permission changes master data                                                                       | Elevation of privilege | Every write requires an `admin.*.manage` permission; only Super Admin holds them                                                                                                                                         | "who may call what" in `master-data.integration.spec.ts`     |
| T24 | Mass assignment: setting `isActive`, `isSystem` or `code` through create or update                                  | Tampering              | Strict DTOs reject unknown fields; `code` exists only on create; status only through `/status`; `isSystem` is never accepted                                                                                             | `master-data.integration.spec.ts`                            |
| T25 | Reporting-line loop breaks approval routing and scope logic                                                         | Tampering              | `wouldCreateCycle` walks the chain (with a depth limit) in the same transaction; `ck_employees_not_own_manager` in the database                                                                                          | `reporting-chain.spec.ts`, `master-data.integration.spec.ts` |
| T26 | Deactivating a department or location orphans active people; deactivating a department head                         | Tampering              | Refused while active employees remain (`DEPARTMENT_HAS_EMPLOYEES`, `LOCATION_HAS_EMPLOYEES`) or while the employee heads an active department (`EMPLOYEE_MANAGES_DEPARTMENT`), checked inside a serializable transaction | `master-data.integration.spec.ts`                            |
| T27 | Linking an employee to someone else's user account, to inherit their scope                                          | Elevation of privilege | A user links to at most one employee (`uq_employees_user_id`, `USER_ALREADY_LINKED`); linking requires `admin.employees.manage`                                                                                          | `master-data.integration.spec.ts`                            |
| T28 | Oversized or malformed custom field definitions stored in `jsonb` (storage abuse, later injection into asset forms) | Tampering              | At most 20 fields; key pattern `^[a-z][a-zA-Z0-9]{0,39}$`; label ≤60; type from an allow-list; unique keys; `ck_asset_categories_custom_fields_array`; body ≤100 kB                                                      | `custom-fields.spec.ts`, `master-data.integration.spec.ts`   |
| T29 | Lost update when two administrators edit the same record                                                            | Tampering              | `expectedUpdatedAt` precondition (`STALE_UPDATE`)                                                                                                                                                                        | `master-data.integration.spec.ts`                            |
| T30 | History lost by deleting records that assets and audit rows refer to                                                | Repudiation            | No delete endpoints; foreign keys `ON DELETE RESTRICT`; every change audited in the same transaction                                                                                                                     | `database-schema.integration.spec.ts`                        |

Also applies from Module 1: T8 (deny by default), T15 (no personal data beyond the allow-list in logs), T16 (error contract), T19 (allow-listed sort fields, parameterized filters).

## 5. Personal data handling

- Lists return only the fields in `input-output.md`; there is no bulk export of employees in Week 1.
- Request logs never contain bodies, so names, emails and phone numbers stay out of logs.
- Audit rows for employee changes record the actor, target id and outcome, not the personal values.
- Tests and seed data use synthetic `example.test` identities only.
- Retention and classification are open (FUN-26).

## 6. Failure modes

| Failure                                                     | Behaviour                                                   |
| ----------------------------------------------------------- | ----------------------------------------------------------- |
| Cycle check cannot finish (depth limit)                     | The change is refused as a cycle (fails closed)             |
| Serialization conflict on deactivation                      | The transaction fails with a generic error; nothing changes |
| Caller has the department permission but no employee record | Sees no employees                                           |

## 7. Residual risks and open items

| #   | Item                                                                                                                                             | Owner     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| R4  | Asset Managers and IT Support read every employee's contact number. Needed for asset handover; Privacy to confirm (FUN-26).                      | Privacy   |
| R5  | All signed-in users can list departments, locations and categories. Reference data only, no personal data except department head names (FUN-10). | Developer |
| O5  | Deactivating an employee who holds assets must be blocked once assets exist (FUN-21).                                                            | Week 2    |
