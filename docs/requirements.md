# Requirements Analysis

Stage 01 of the process in `CODING_GUIDELINES.md` §2. It restates the requirements as testable items, shows what is built, and links each open question to `docs/decisions.md`.

**Sources:** REQ = `docs/IT_Asset_Management_Register_Internship_Requirements.md` (the authoritative requirements), SEC = `docs/SECURITY.md`, CG = `docs/CODING_GUIDELINES.md`.

**Labels:** `[M]` mandatory, `[O]` optional, `(inferred)` not stated in the sources and needing confirmation.

**Status:**

- `Built`: implemented and tested.
- `In progress`: started, not yet complete.
- `Planned`: with its REQ §9 week.

## 1. Objectives

1. One register of the organization's IT assets across their lifecycle: procurement, registration, allocation, use, maintenance, return, transfer, retirement and disposal.
2. Always know who holds each asset, which department is responsible, and where it is.
3. Keep warranty and AMC data, and warn before expiry.
4. Keep a complete history of allocations, returns, transfers, maintenance and lifecycle changes.
5. Calculate straight-line depreciation and current book value.
6. Give dashboards and filterable, exportable reports.
7. Keep an audit trail of important operations.
8. Deliver in four weeks with Claude Code as the assistant and a developer who can explain every part (REQ §10).

## 2. Functional requirements by module

| #   | Module (REQ §4)           | Requirements `[M]`                                                                                                                                                                               | Status                                                     | Week |
| --- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- | ---- |
| 1   | Authentication and users  | Login, logout, password change. Hashed passwords. Create and manage users. Assign roles. Activate and deactivate users. Employee profile and department mapping. Role-based page and API access. | API and web built (Week 1)                                 | 1    |
| 2   | Dashboard                 | 11 metrics (total, available, assigned, maintenance, retired, lost or damaged, warranty nearing expiry, warranty expired, by category, by department, by location) and 5 charts.                 | Placeholder page only                                      | 4    |
| 3   | Asset categories          | Create, edit, deactivate, descriptions, 15 default categories seeded, no deletion of categories with assets.                                                                                     | API and web built (deactivation only, nothing deleted)     | 1    |
| 4   | Asset registration        | Create, edit, view with the 20 listed fields. Upload invoices, documents, images. Search and filter. Export. Unique asset tags. No duplicate tags or serial numbers.                             | Planned                                                    | 2    |
| 5   | Employees and departments | Manage employees (9 fields) and departments. Assign employees to departments. Deactivate employees. View an employee's current and past assets.                                                  | API and web built except asset views (need assets, Week 2) | 1–2  |
| 6   | Allocation                | 8-step workflow, record and history, employee acknowledgement, allocation document, current assignments, block unavailable assets.                                                               | Planned                                                    | 2    |
| 7   | Returns                   | 8-step workflow, condition at return, damaged or missing parts, history, available only after inspection and approval.                                                                           | Planned                                                    | 2    |
| 8   | Transfers                 | Between employees, departments and locations; date and reason; history; receiving employee acknowledges; previous ownership kept.                                                                | Planned                                                    | 3    |
| 9   | Warranty and AMC          | Dates, vendor, contract reference; nearing-expiry, expired and renewal-due; notifications at 90, 60, 30 and 0 days, intervals configurable.                                                      | Planned                                                    | 3    |
| 10  | Maintenance and repair    | Requests, assignment to IT Support, issue, priority, status, provider, cost, dates, attachments, history. Statuses: Open, Assigned, In Progress, Pending Parts, Completed, Cancelled.            | Planned                                                    | 3    |
| 11  | Lifecycle                 | 9 stages with history; retirement reason, disposal date and value; no allocation of retired assets; history kept.                                                                                | Planned                                                    | 3    |
| 12  | Depreciation              | Purchase cost, useful life, residual value; annual, accumulated, book value; straight-line; defined partial-year rule.                                                                           | Planned                                                    | 3    |
| 13  | Notifications             | In-app centre, read and unread, history, role-based visibility, 8 events.                                                                                                                        | Planned                                                    | 3    |
| 14  | Reports and export        | 14 reports; filters by date, category, department, location, status; CSV and Excel; print views.                                                                                                 | Planned                                                    | 4    |

### Supporting requirements

| Requirement                                                                                                               | Source           | Status                                                 |
| ------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------ |
| Locations: create and manage `[M]`                                                                                        | REQ §3.1, §5, §7 | API and web built                                      |
| Organization settings `[M]`                                                                                               | REQ §3.1         | Planned; contents open (FUN-16)                        |
| Organization logo: upload, replace, remove; shown in the sidebar and on the sign-in page (developer-requested addition)   | REQ §3.1         | Built (BRAND-1, BRAND-2)                               |
| Software licences: own register with seats, holders and expiry alerts (developer-requested addition)                      | REQ §4 Module 3  | Built (LIC-1, LIC-2)                                   |
| Audit log written for important operations `[M]`                                                                          | REQ §3.1, §8     | Built for Week 1 actions; the viewer screen is planned |
| Database: PostgreSQL, Prisma, constraints, indexes, timestamps, transactions, soft deletion, migrations, ER diagram `[M]` | REQ §5           | Built for Week 1 tables; see `database-design.md`      |
| Unit and API integration tests for REQ §11 scenarios `[M]`                                                                | REQ §11          | Week 1 scenarios built; see `test-plan.md`             |
| Deliverables in REQ §12 `[M]`                                                                                             | REQ §12          | See §7                                                 |
| Claude Code practices `[M]`                                                                                               | REQ §10          | See `claude-code-usage.md`                             |

### Optional features (REQ §15, only after the mandatory workflows work)

QR codes, barcode scanning, bulk import from Excel, bulk allocation, physical verification, digital-signature acknowledgement, movement tracking, multi-organization support, configurable approval workflows, advanced analytics, email notifications (may be simulated).

## 3. Non-functional requirements

| Area              | Requirement                                                                                                 | Source               | How it is met so far                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------- |
| Stack             | Next.js, TypeScript, NestJS, PostgreSQL, Prisma, Tailwind, shadcn/ui, JWT, REST, Swagger                    | REQ §2               | All in use; shadcn/ui as a pattern without its libraries (ARC-06)             |
| No AI in product  | No LLM APIs, keys or paid AI services inside the application                                                | REQ §2               | None used                                                                     |
| Security baseline | ASVS 5.0 Level 2 (proposed), OWASP Top 10:2025 as a checklist, threat model before each feature             | SEC §2, §4           | `docs/security/`                                                              |
| Authorization     | Server-side, deny by default, action and object checked                                                     | SEC §9, CG §3.3      | Global guards and use-case scoping                                            |
| Validation        | DTOs reject unknown fields; business rules in use cases                                                     | CG §3.1              | Global `ValidationPipe` with `whitelist` and `forbidNonWhitelisted`           |
| Sessions          | `HttpOnly`, `Secure`, `SameSite` cookies; rate limits; generic failure messages                             | CG §3.3              | SEC-01, SEC-04                                                                |
| Configuration     | Environment variables validated at startup; no secrets in code                                              | REQ §8, CG §3.4      | `apps/api/src/config/app-config.ts`; `.env.example` has no values for secrets |
| Errors            | Stable code and trace id; no stack traces, SQL or paths                                                     | CG §3.4              | `apps/api/src/common/all-exceptions.filter.ts`                                |
| Data integrity    | Transactions for critical operations; database constraints; `timestamptz`; `numeric(14,2)` for money        | REQ §5, §8, CG §11   | Audit rows in the same transaction; named constraints                         |
| Performance       | Paged lists with a maximum page size; indexes on access paths                                               | REQ §8, CG §11       | Page size at most 100                                                         |
| API               | REST under `/api/v1`, Swagger, consistent responses, response DTOs                                          | REQ §7, CG §10       | `/api/docs`                                                                   |
| UI and UX         | Responsive layout, sidebar, paged tables, search and filters, dialogs, toasts, loading, empty, error states | REQ §6               | See `ui-design.md`                                                            |
| Accessibility     | WCAG 2.2 AA                                                                                                 | CG §3.8              | Labelled controls, skip link, focus styles; no automated check yet            |
| Test thresholds   | 80% lines and 70% branches; 90% branches on security-critical code                                          | CG §3.8, `CLAUDE.md` | Enforced by the API Jest configuration                                        |

## 4. Module dependencies and build order

| Module                 | Depends on                                                           |
| ---------------------- | -------------------------------------------------------------------- |
| Auth and users         | Roles (seed), employees, departments                                 |
| Departments, locations | Auth                                                                 |
| Employees              | Departments, locations, users                                        |
| Asset categories       | Auth                                                                 |
| Assets and documents   | Categories, departments, locations                                   |
| Allocation             | Assets, employees, notifications, lifecycle                          |
| Returns                | Allocation, assets, lifecycle, notifications                         |
| Transfers              | Allocation, assets, employees, departments, locations, notifications |
| Warranty and AMC       | Assets, organization settings, scheduled jobs, notifications         |
| Maintenance            | Assets, employees and users, documents, notifications                |
| Lifecycle              | Assets; events from allocation, returns, transfers, maintenance      |
| Depreciation           | Assets, categories                                                   |
| Notifications          | Auth; events from the workflow modules                               |
| Dashboard, reports     | Read-only over every asset module                                    |
| Audit log              | Written by every module; read by Super Admin                         |

**Build order:**

1. Auth, roles and audit.
2. Master data.
3. Assets and documents.
4. Allocation.
5. Returns.
6. Transfers.
7. Maintenance.
8. Warranty and AMC.
9. Lifecycle and depreciation.
10. Notifications.
11. Dashboard.
12. Reports.

Authorization and audit are cross-cutting and were built first.

## 5. Business rules

Rules marked `*` are inferred and depend on a decision in `docs/decisions.md`. "Built" rules have tests; see `test-plan.md`.

### Authentication and users

| Id     | Rule                                                                                                     | Status              |
| ------ | -------------------------------------------------------------------------------------------------------- | ------------------- |
| BR-01  | Passwords are stored only as Argon2id hashes and never returned or logged.                               | Built               |
| BR-02  | An inactive user cannot sign in; deactivation ends existing sessions on the next request.                | Built               |
| BR-03  | A user reaches only the APIs their permissions allow; a direct call without permission returns 403.      | Built               |
| BR-04  | Data scope is enforced on the server (Department Manager: own department).                               | Built for employees |
| BR-01a | Nobody can deactivate themself or change their own roles; the last active Super Admin cannot be removed. | Built               |
| BR-01b | Temporary passwords expire after 72 hours and must be changed at first sign-in.                          | Built               |

### Master data

| Id     | Rule                                                                                                                                  | Status                                 |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| BR-05  | Categories are deactivated, never deleted; a deactivated category cannot be chosen for new assets.                                    | Deactivation built; asset part planned |
| BR-06  | Employees, departments and locations are deactivated, never deleted.                                                                  | Built                                  |
| BR-06a | A department or location with active employees cannot be deactivated; an employee heading an active department cannot be deactivated. | Built                                  |
| BR-06b | Reporting lines cannot form a cycle; new links must point to active records.                                                          | Built                                  |
| BR-07* | An employee holding assets cannot be deactivated until they are returned or transferred.                                              | Planned (FUN-21)                       |

### Assets and workflows (planned)

| Id     | Rule                                                                                                               |
| ------ | ------------------------------------------------------------------------------------------------------------------ |
| BR-08  | Asset id is system generated and immutable; asset tag is unique (API and database constraint).                     |
| BR-09* | A serial number, when present, is unique.                                                                          |
| BR-10  | Condition is New, Good, Fair or Damaged; status is Available, Assigned, Maintenance, Retired or Lost, plus FUN-11. |
| BR-11  | Uploads accept only allow-listed types and sizes and are stored under generated names.                             |
| BR-12  | Warranty end is not before start; purchase cost and residual value are not negative.                               |
| BR-13  | Only an Available asset can be allocated.                                                                          |
| BR-14  | An asset has at most one active assignment, even under concurrent requests.                                        |
| BR-15  | Allocation writes the record, history, lifecycle entry, notification and audit row in one transaction.             |
| BR-16  | The employee acknowledges the allocation (FUN-12).                                                                 |
| BR-17* | Only active employees can receive assets.                                                                          |
| BR-18  | Only a currently assigned asset can be returned.                                                                   |
| BR-19  | A returned asset is not Available until inspection and approval are recorded.                                      |
| BR-20* | The inspection outcome sets the next status.                                                                       |
| BR-21  | Condition at return and missing or damaged parts are recorded.                                                     |
| BR-22  | An employee-to-employee transfer closes the old assignment and opens the new one atomically.                       |
| BR-23  | Each transfer records date, reason, source and destination.                                                        |
| BR-24  | The receiving employee acknowledges an employee transfer.                                                          |
| BR-25* | Retired and Lost assets cannot be transferred.                                                                     |
| BR-26  | "Nearing expiry" means the end date falls within the configured intervals (default 90, 60, 30, 0 days).            |
| BR-27* | Each interval produces one notification per asset per contract.                                                    |
| BR-29* | Maintenance status follows allowed transitions only.                                                               |
| BR-30  | An employee raises maintenance only for assets assigned to them.                                                   |
| BR-31* | IT Support updates only the requests assigned to them.                                                             |
| BR-33  | Every status change writes a lifecycle entry with actor and time.                                                  |
| BR-34  | A retired asset cannot be allocated; its history stays visible.                                                    |
| BR-35  | Retirement requires a reason; disposal date and value are recorded.                                                |
| BR-36* | An assigned asset must be returned before retirement.                                                              |
| BR-37  | Annual depreciation = (purchase cost − residual value) ÷ useful life.                                              |
| BR-38  | Book value never falls below residual value; residual ≤ cost; useful life > 0.                                     |
| BR-39* | Partial years are prorated by full months (FUN-14).                                                                |
| BR-40  | A user sees only their own or their role's notifications.                                                          |
| BR-41  | Reports respect the user's data scope; exports contain the same rows as the filtered view.                         |
| BR-42  | Exported cells starting with a formula character are neutralized.                                                  |
| BR-43  | Audit rows record actor, action, target, time and outcome; cannot be changed or deleted; hold no secrets.          |

BR-43 is already enforced for Week 1: an append-only trigger on `audit_logs` and an allow-list of metadata fields.

## 6. Week 1 acceptance criteria

From the Week 1 plan; REQ §9 asks for architecture and ER diagrams, authentication and master data.

1. Each of the five roles can sign in and sees only its permitted navigation and pages.
2. Every protected endpoint returns 401 without a session and 403 without the permission.
3. An inactive user cannot sign in; deactivating a user ends their session on the next request.
4. A Super Admin can manage users, roles, departments, locations, employees and asset categories from the UI.
5. The 15 default asset categories exist after seeding; nothing can be hard-deleted.
6. Any user can change their own password; a seeded or reset account is forced to.
7. Each state-changing action writes one audit row with no password, hash or token.
8. Swagger documents every endpoint.
9. Architecture and ER diagrams, requirement analysis and the Claude Code usage log exist in `docs/`.
10. Format, lint, typecheck, tests and build pass; production `npm audit` is clean.

## 7. Final deliverables (REQ §12)

| #   | Deliverable                     | Where                                          | Status                 |
| --- | ------------------------------- | ---------------------------------------------- | ---------------------- |
| 1   | GitHub repository               | This repository                                | Local only; not pushed |
| 2   | Deployed application            | —                                              | Planned (SEC-11)       |
| 3–4 | Frontend and backend source     | `apps/web`, `apps/api`                         | In progress            |
| 5   | Database schema                 | `apps/api/prisma/schema.prisma`                | Week 1 tables          |
| 6   | ER diagram                      | `docs/database-design.md`                      | Week 1 tables          |
| 7   | System architecture diagram     | `docs/architecture.md`                         | Done                   |
| 8   | Swagger API documentation       | `/api/docs`; summary in `docs/api-contract.md` | Week 1 endpoints       |
| 9   | README and setup                | `README.md`                                    | Kept current           |
| 10  | `.env.example`                  | `.env.example`                                 | Done                   |
| 11  | Migration scripts               | `apps/api/prisma/migrations/`                  | Week 1                 |
| 12  | Test cases and execution report | `docs/test-plan.md`                            | Week 1                 |
| 13  | Technical documentation         | `docs/`                                        | In progress            |
| 14  | Claude Code usage documentation | `docs/claude-code-usage.md`                    | In progress            |
| 15  | Final demonstration             | —                                              | Week 4                 |
