# Role-Based Access Control Matrix

Who may do what. Sections 1–3 describe what the code enforces today; section 4 is the agreed plan for later modules.

**The source of truth is code:** permissions in `apps/api/src/auth/permission-definitions.ts`, role grants in `apps/api/src/roles/role-definitions.ts` (seeded into `roles`, `permissions` and `role_permissions`). The test `apps/api/src/roles/role-definitions.spec.ts` and the seed integration tests guard them. If this file and the code disagree, the code wins and this file is wrong.

**Model** (SEC-02): roles grant permission strings; endpoints require permissions; the API loads the caller's permissions from the database on every request; anything not granted is denied. A user may hold several roles and gets the union of their permissions (FUN-01). Hiding a link in the web app is a convenience, never the control.

## 1. Permissions by role (built)

| Permission                    | What it allows                                                 | Super Admin | Asset Manager | IT Support | Department Manager | Employee |
| ----------------------------- | -------------------------------------------------------------- | :---------: | :-----------: | :--------: | :----------------: | :------: |
| `admin.users.manage`          | Create, update, activate and deactivate users; reset passwords |      ✔      |               |            |                    |          |
| `admin.roles.assign`          | Assign and remove roles                                        |      ✔      |               |            |                    |          |
| `users.read`                  | View the user list and user details                            |      ✔      |       ✔       |            |                    |          |
| `roles.read`                  | View roles and their permissions                               |      ✔      |               |            |                    |          |
| `departments.read`            | View departments                                               |      ✔      |       ✔       |     ✔      |         ✔          |    ✔     |
| `admin.departments.manage`    | Create, update, activate and deactivate departments            |      ✔      |               |            |                    |          |
| `locations.read`              | View locations                                                 |      ✔      |       ✔       |     ✔      |         ✔          |    ✔     |
| `admin.locations.manage`      | Create, update, activate and deactivate locations              |      ✔      |               |            |                    |          |
| `categories.read`             | View asset categories and their custom fields                  |      ✔      |       ✔       |     ✔      |         ✔          |    ✔     |
| `admin.categories.manage`     | Create, update, activate and deactivate categories             |      ✔      |               |            |                    |          |
| `employees.read`              | View every employee                                            |      ✔      |       ✔       |     ✔      |                    |          |
| `employees.read.department`   | View employees in your own department only                     |      ✔      |               |            |         ✔          |          |
| `admin.employees.manage`      | Create, update, activate and deactivate employees              |      ✔      |               |            |                    |          |
| `settings.read`               | View the organization settings                                 |      ✔      |       ✔       |     ✔      |         ✔          |    ✔     |
| `admin.settings.manage`       | Change the organization settings                               |      ✔      |               |            |                    |          |
| `assets.read`                 | View every asset                                               |      ✔      |       ✔       |     ✔      |                    |          |
| `assets.read.department`      | View the assets of your own department only                    |      ✔      |               |            |         ✔          |          |
| `assets.manage`               | Register assets, edit them and mark them lost or found         |      ✔      |       ✔       |            |                    |          |
| `assets.export`               | Export the asset register as a CSV file                        |      ✔      |       ✔       |            |                    |          |
| `assets.retire`               | Retire assets and record their disposal (M10)                  |      ✔      |       ✔       |            |                    |          |
| `depreciation.read`           | View depreciation and book values (M11)                        |      ✔      |       ✔       |            |                    |          |
| `depreciation.manage`         | Set useful life and residual value (M11)                       |      ✔      |       ✔       |            |                    |          |
| `assets.read.own`             | View the assets you currently hold                             |      ✔      |       ✔       |     ✔      |         ✔          |    ✔     |
| `assignments.read`            | View every asset assignment                                    |      ✔      |       ✔       |     ✔      |                    |          |
| `assignments.read.department` | View the assignments of your own department's employees        |      ✔      |               |            |         ✔          |          |
| `assignments.manage`          | Allocate assets and cancel pending allocations                 |      ✔      |       ✔       |            |                    |          |
| `assignments.approve`         | Approve or reject allocations to your department's employees   |      ✔      |               |            |         ✔          |          |
| `assignments.acknowledge`     | Acknowledge allocations made to you                            |      ✔      |       ✔       |     ✔      |         ✔          |    ✔     |
| `returns.manage`              | Process asset returns and inspect returned assets              |      ✔      |       ✔       |            |                    |          |
| `returns.acknowledge`         | Acknowledge the return of an asset you held                    |      ✔      |       ✔       |     ✔      |         ✔          |    ✔     |
| `transfers.read`              | See every transfer                                             |      ✔      |       ✔       |     ✔      |                    |          |
| `transfers.read.department`   | See transfers into or out of your department                   |             |               |            |         ✔          |          |
| `transfers.manage`            | Request and cancel transfers                                   |      ✔      |       ✔       |            |                    |          |
| `transfers.approve`           | Approve or reject transfers into your department               |      ✔      |               |            |         ✔          |          |
| `warranty.manage`             | Record AMC contracts                                           |      ✔      |       ✔       |            |                    |          |
| `maintenance.request`         | Report a problem with an asset you hold                        |      ✔      |       ✔       |     ✔      |         ✔          |    ✔     |
| `maintenance.read`            | See every maintenance request                                  |      ✔      |       ✔       |     ✔      |                    |          |
| `maintenance.read.department` | See your department's maintenance requests                     |      ✔      |               |            |         ✔          |          |
| `maintenance.manage`          | Assign, cancel and work any request                            |      ✔      |       ✔       |            |                    |          |
| `maintenance.work`            | Work the tickets assigned to you; report for any asset         |      ✔      |               |     ✔      |                    |          |

Every signed-in user, whatever their roles, may also:

- sign out and change their own password;
- read their session (`GET /auth/me`);
- read their profile (`GET /profile`) and update their own contact number (`PATCH /profile`).

## 2. Endpoint → permission

| Endpoint                                                                                              | Requires                                                                                          |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /health`                                    | Public                                                                                            |
| `GET /auth/me`, `POST /auth/change-password`                                                          | Session (allowed while a password change is pending)                                              |
| `GET`, `PATCH /profile`                                                                               | Session                                                                                           |
| `GET /users`, `GET /users/:id`                                                                        | `users.read`                                                                                      |
| `POST /users`, `PATCH /users/:id`, `PATCH /users/:id/status`, `POST /users/:id/reset-password`        | `admin.users.manage`                                                                              |
| `PUT /users/:id/roles`                                                                                | `admin.roles.assign`                                                                              |
| `GET /roles`                                                                                          | `roles.read`                                                                                      |
| `GET /departments`, `/departments/:id`                                                                | `departments.read`                                                                                |
| `POST`, `PATCH /departments…`                                                                         | `admin.departments.manage`                                                                        |
| `GET /locations`, `/locations/:id`                                                                    | `locations.read`                                                                                  |
| `POST`, `PATCH /locations…`                                                                           | `admin.locations.manage`                                                                          |
| `GET /asset-categories`, `/asset-categories/:id`                                                      | `categories.read`                                                                                 |
| `POST`, `PATCH /asset-categories…`                                                                    | `admin.categories.manage`                                                                         |
| `GET /employees`, `/employees/:id`                                                                    | `employees.read` **or** `employees.read.department`                                               |
| `POST`, `PATCH /employees…`                                                                           | `admin.employees.manage`                                                                          |
| `GET /settings`                                                                                       | `settings.read`                                                                                   |
| `PATCH /settings`                                                                                     | `admin.settings.manage`                                                                           |
| `GET /assets`, `/assets/:id`, `/assets/:id/history`                                                   | `assets.read` **or** `assets.read.department` **or** `assets.read.own`                            |
| `POST /assets`, `PATCH /assets/:id`, `PATCH /assets/:id/status`                                       | `assets.manage`                                                                                   |
| `GET /assets/export`                                                                                  | `assets.export`, then the asset read scope                                                        |
| `POST /assets/:id/retirement`, `PATCH /assets/:id/retirement`                                         | `assets.retire`                                                                                   |
| `GET /assets/:id/retirement`, `GET /assets/:id/lifecycle`                                             | `assets.read` **or** `assets.read.department` **or** `assets.read.own`, then the asset read scope |
| `GET /assets/:id/depreciation`                                                                        | `depreciation.read`, then the asset read scope                                                    |
| `PATCH /assets/:id/depreciation`                                                                      | `depreciation.manage`                                                                             |
| `POST /assets/:id/documents`, `DELETE /assets/:id/documents/:documentId`                              | `assets.manage`, then the asset read scope                                                        |
| `GET /assets/:id/documents`, `GET /assets/:id/documents/:documentId/download`                         | `assets.read` **or** `assets.read.department`, then the asset read scope                          |
| `GET /assignments`                                                                                    | `assignments.read` **or** `assignments.read.department`                                           |
| `GET /assignments/:id`                                                                                | `assignments.read` **or** `assignments.read.department` **or** `assets.read.own`                  |
| `GET /me/assignments`                                                                                 | `assets.read.own`                                                                                 |
| `POST /assignments`, `POST /assignments/:id/cancel`                                                   | `assignments.manage`                                                                              |
| `POST /assignments/:id/approve`, `/reject`                                                            | `assignments.approve`                                                                             |
| `POST /assignments/:id/acknowledge`                                                                   | `assignments.acknowledge`                                                                         |
| `GET /returns`                                                                                        | `assignments.read` **or** `assignments.read.department`                                           |
| `GET /returns/:id`                                                                                    | `assignments.read` **or** `assignments.read.department` **or** `assets.read.own`                  |
| `GET /me/returns`                                                                                     | `assets.read.own`                                                                                 |
| `POST /returns`, `POST /returns/:id/inspect`                                                          | `returns.manage`                                                                                  |
| `POST /returns/:id/acknowledge`                                                                       | `returns.acknowledge`                                                                             |
| `GET /transfers`                                                                                      | `transfers.read` **or** `transfers.read.department`                                               |
| `GET /transfers/:id`                                                                                  | `transfers.read` **or** `transfers.read.department` **or** `assets.read.own`                      |
| `GET /me/transfers`                                                                                   | `assets.read.own`                                                                                 |
| `POST /transfers`, `POST /transfers/:id/cancel`                                                       | `transfers.manage`                                                                                |
| `POST /transfers/:id/approve`, `POST /transfers/:id/reject`                                           | `transfers.approve` (receiving department only; SOD-2)                                            |
| `POST /transfers/:id/acknowledge`                                                                     | `assignments.acknowledge` (the receiver only)                                                     |
| `GET /assets/:assetId/warranty`, `GET /warranties/expiring`, `GET /amc/expiring`                      | `assets.read`                                                                                     |
| `POST /assets/:assetId/amc-contracts`, `PATCH /assets/:assetId/amc-contracts/:contractId`             | `warranty.manage`                                                                                 |
| `GET /maintenance-requests`, its documents                                                            | `maintenance.read` **or** `maintenance.read.department` **or** `maintenance.work` (scoped)        |
| `GET /maintenance-requests/:id`, `/history`                                                           | any of the above **or** `maintenance.request` (own tickets only)                                  |
| `POST /maintenance-requests`                                                                          | `maintenance.request` (held assets only unless also `maintenance.manage` or `maintenance.work`)   |
| `GET /me/maintenance-requests`                                                                        | `maintenance.request` **or** `maintenance.work`                                                   |
| `GET /maintenance-requests/technicians`, `POST /maintenance-requests/:id/assign`                      | `maintenance.manage`                                                                              |
| `PATCH /maintenance-requests/:id`, `POST …/start`, `…/pause`, `…/resume`, `…/complete`, `…/documents` | `maintenance.manage` **or** `maintenance.work` (assigned technician only)                         |
| `POST /maintenance-requests/:id/cancel`                                                               | `maintenance.manage` **or** `maintenance.request` (the requester, while Open)                     |

## 3. Object-level and business rules

These are checked in use cases, after the permission check.

| Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Where                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| A caller with only `employees.read.department` sees only employees of their own department. Other employees return **404**, as if they did not exist. A caller with no employee record or no department sees none.                                                                                                                                                                                                                                         | `apps/api/src/employees/use-cases/employee-queries.use-case.ts` (`resolveEmployeeScope`) |
| A caller with only `assets.read.department` sees only assets whose department is their own; others return **404** and log `authz.denied`. A Department Manager with no department gets **403**. A Department Manager also sees assets held by employees of their department (ALC-6). A caller with only `assets.read.own` sees the assets they hold through an open assignment, but not their documents (ALC-4); with no employee record they get **403**. |
| Documents follow their asset: a document on an asset outside the caller's scope returns **404**. A removed document returns 404; a document not yet cleared by the malware scan returns 409 `DOCUMENT_NOT_AVAILABLE` and is never sent.                                                                                                                                                                                                                    | `apps/api/src/assets/documents/manage-documents.use-case.ts`                             |
| Assignments follow the same scopes: all, the employees of the caller's department, or the caller's own; others **404** and `authz.denied` is logged.                                                                                                                                                                                                                                                                                                       | `apps/api/src/assignments/assignment-scope.ts`                                           |
| Nobody allocates an asset to their own employee record (SOD-1, `SELF_ALLOCATION`). Only a manager of the assignee's department approves or rejects (others **404**), never their own allocation (SOD-2, `SELF_APPROVAL`). Only the assignee acknowledges (others **404**).                                                                                                                                                                                 | `apps/api/src/assignments/use-cases/manage-assignment.use-case.ts`                       |
| An employee with an open assignment cannot be deactivated (FUN-21, `EMPLOYEE_HOLDS_ASSETS`).                                                                                                                                                                                                                                                                                                                                                               | `apps/api/src/employees/use-cases/manage-employee.use-case.ts`                           |
| Returns follow the assignment scopes. Nobody processes or inspects the return of an asset they held (SOD-3, RET-4, `SELF_RETURN`). Only the returning employee acknowledges (others **404**).                                                                                                                                                                                                                                                              | `apps/api/src/returns/use-cases/manage-return.use-case.ts`                               |
| Nobody can change their own status or their own roles (`CANNOT_CHANGE_OWN_STATUS`, `CANNOT_CHANGE_OWN_ROLES`).                                                                                                                                                                                                                                                                                                                                             | `apps/api/src/users/user-rules.ts`                                                       |
| An administrator resets their own password through change-password, not reset (`USE_CHANGE_PASSWORD`).                                                                                                                                                                                                                                                                                                                                                     | `reset-user-password.use-case.ts`                                                        |
| Only a Super Admin can change a Super Admin account or grant the Super Admin role.                                                                                                                                                                                                                                                                                                                                                                         | `user-rules.ts` (`assertMayManage`, `resolveRoleIds`)                                    |
| The last active Super Admin cannot be deactivated or lose the role (`LAST_SUPER_ADMIN`). Checked in a serializable transaction.                                                                                                                                                                                                                                                                                                                            | `user-rules.ts` (`assertNotLastSuperAdmin`)                                              |
| A user with a pending password change can call only `me`, `change-password` and `logout`.                                                                                                                                                                                                                                                                                                                                                                  | `apps/api/src/auth/jwt-auth.guard.ts`                                                    |
| Deactivation and role changes take effect on the caller's next request (token version and database permission lookup).                                                                                                                                                                                                                                                                                                                                     | `jwt-auth.guard.ts`, `permissions.guard.ts`                                              |

## 4. Whole-project capability matrix (planned)

From the Stage 01 analysis. `Full` create, update and act. `Read` view only. `Dept` own department only. `Own` own records only. `Tkt` only maintenance tickets assigned to them. `—` denied. `*` inferred: needs confirmation under FUN-10 before the module is built. Rows marked ✔ in the last column match §1 today.

| Capability                                               | SA       | AM        | IT                                  | DM                 | EMP             |                 Built                  |
| -------------------------------------------------------- | -------- | --------- | ----------------------------------- | ------------------ | --------------- | :------------------------------------: |
| Sign in, sign out, change own password, view own profile | Full     | Full      | Full                                | Full               | Full            |                   ✔                    |
| Manage users, roles, activation                          | Full     | —         | —                                   | —                  | —               |                   ✔                    |
| View users                                               | Full     | Read*     | —                                   | —                  | —               |                   ✔                    |
| Organization settings                                    | Full     | —         | —                                   | —                  | —               |                                        |
| Departments and locations                                | Full     | Read*     | Read*                               | Read*              | Read*           |                   ✔                    |
| Employees                                                | Full     | Read*     | Read*                               | Dept read*         | Own read        | ✔ (EMP own read is through `/profile`) |
| Asset categories                                         | Full     | Read      | Read*                               | Read*              | Read (see note) |                   ✔                    |
| Register and edit assets, upload documents               | Full     | Full      | —                                   | —                  | —               |                                        |
| View assets                                              | All      | All       | All*                                | Dept               | Own             |                                        |
| Update asset condition                                   | Full     | Full      | Tkt                                 | —                  | —               |                                        |
| Export the asset register                                | Full     | Full      | —                                   | —*                 | —               |                                        |
| Allocate assets                                          | Full*    | Full      | —                                   | —                  | —               |                                        |
| Approve allocation or transfer (when enabled)            | —*       | —         | —                                   | Dept               | —               |                                        |
| Acknowledge allocation, return or transfer               | —        | —         | —                                   | —                  | Own             |                                        |
| Process returns and inspection                           | Full*    | Full      | —*                                  | —                  | —               |                                        |
| Transfer assets                                          | Full*    | Full      | —                                   | —                  | —               |                                        |
| Manage warranty and AMC                                  | Full*    | Full      | Read*                               | —                  | —               |                                        |
| Raise a maintenance request                              | Full     | Full      | Full (any serviceable asset, MNT-5) | Own assets (MNT-1) | Own assets      |                                        |
| Assign maintenance to IT Support                         | Full     | Full      | —                                   | —                  | —               |                                        |
| Update maintenance records                               | Full     | Full      | Tkt                                 | —                  | —               |                                        |
| Retire and dispose                                       | Full     | Full      | —                                   | —                  | —               |                                        |
| Configure and view depreciation                          | Full     | Full      | —                                   | —                  | —               |                                        |
| Dashboard                                                | Org-wide | Org-wide* | Maintenance view*                   | Dept*              | Own*            |                                        |
| Reports                                                  | All 14   | All 14*   | Maintenance only*                   | Dept               | —               |                                        |
| Notifications                                            | Own      | Own       | Own                                 | Own                | Own             |                                        |
| Audit log                                                | Read     | —         | —                                   | —                  | —               |                                        |

Notes:

- **Categories for Employees:** Stage 01 proposed no access. Week 1 grants all roles read access to departments, locations and categories, because forms and asset views need them as reference data and they hold no personal data. This is a deliberate difference, recorded here for confirmation under FUN-10.
- **Asset holders:** any user who holds an asset acts as an Employee for that asset (acknowledge, view), whatever their other roles.

## 5. Differences from REQ §3

| REQ §3 says                                                | Built                                                                                        | Why                                                                        |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Super Admin "manages roles and permissions"                | Roles and their permissions are fixed in code and seeded; Super Admin assigns roles to users | Editable roles add risk with no Week 1 need. Revisit if asked.             |
| Asset Manager: no mention of users                         | Asset Manager can read users (`users.read`)                                                  | Needed later to allocate assets to people with accounts (inferred, FUN-10) |
| Department Manager "views department assets and employees" | Employees: built with department scoping. Assets: planned                                    | Assets arrive in Week 2                                                    |
| Employee "views own profile"                               | `/profile` for every role                                                                    | —                                                                          |
