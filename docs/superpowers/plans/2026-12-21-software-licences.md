# Software Licences Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Software licences section inside the Asset Register page, with licence details, seat tracking and expiry alerts.

**Architecture:** A new API feature folder, `apps/api/src/software-licenses/`, with its own tables, following the warranty module's layout (controller → use case → repository). The existing employee, seed and notification code gets small additions. The web pages live under `/assets/licences` and use the existing form, table and action patterns.

**Tech Stack:** NestJS 11, Prisma 7, PostgreSQL 18, Next.js 16, React 19, Jest, Vitest. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-21-software-licences-design.md`

## Global Constraints

- TypeScript `strict`; no `any`, non-null `!` or `@ts-ignore`; avoid `as`.
- Every handler: validate → authorize the action and the object → act. Unknown fields are refused. Responses are DTOs.
- Changes and their audit rows share one transaction. Only repositories touch Prisma.
- Tailwind stays in `apps/web/src/design-system`.
- Screen text says "licence"; code, permissions, routes under `/api/v1` and error codes say `license`.
- Total seats: 1 to 100,000. Money: `numeric(14,2)`. Instants: `timestamptz(3)`.
- Synthetic data only. Never store or log a licence key.
- **No Git commits, branches or pushes** (standing developer instruction). Each task ends with a checkpoint instead.
- Run only the touched specs during the work, and never two Jest runs at once: they share one test database.
- Security-sensitive: permissions, validation, personal-data reads and audit.

## Review Focus

1. A licence on its expiry day, in the organization's time zone, is still valid: assigning works. (Tasks 2 and 4)
2. An employee gets a seat again after releasing it: a second row is created and the first stays. (Task 4)
3. A double click on Release: the second request gets 409 `SEAT_ALREADY_RELEASED`, and one audit row exists. (Task 4)
4. A licence with a 200-character name still produces an expiry alert within the 300-character limit. (Task 5)
5. An impossible date such as `2027-02-30` gets 400, not 500. (Task 3)

## File Structure

| File                                                                                                        | Responsibility                                     |
| ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `apps/api/prisma/schema.prisma`, `prisma/migrations/20261221120000_add_software_licenses/migration.sql`     | Tables, enum value, category change                |
| `apps/api/src/software-licenses/license-rules.ts`                                                           | State and validation rules, no I/O                 |
| `apps/api/src/software-licenses/software-license.repository.ts`                                             | All queries for both tables                        |
| `apps/api/src/software-licenses/dto/software-license.dto.ts`                                                | Request and response DTOs                          |
| `apps/api/src/software-licenses/use-cases/{manage-license,manage-license-seat,license-queries}.use-case.ts` | Writes, seat writes, reads                         |
| `apps/api/src/software-licenses/software-licenses.controller.ts`                                            | Both controllers and the module                    |
| `apps/web/src/design-system/section-links.tsx`                                                              | The two section links                              |
| `apps/web/src/features/licences/`                                                                           | Format helpers, form, seat and status actions      |
| `apps/web/src/app/(app)/assets/licences/`                                                                   | `page.tsx`, `new/page.tsx`, `[licenceId]/page.tsx` |

---

### Task 1: Schema, permissions and the old category

**Files:**

- Create: the migration above
- Modify: `apps/api/prisma/schema.prisma`, `src/auth/permission-definitions.ts`, `src/roles/role-definitions.ts`, `src/asset-categories/default-categories.ts`, `src/database/seed/seed-database.ts`, `test/support/test-database.ts`
- Test: `src/roles/role-definitions.spec.ts`, `test/database-schema.integration.spec.ts`, `test/seed-database.integration.spec.ts`

**Interfaces:**

- Produces: Prisma models `SoftwareLicense`, `SoftwareLicenseSeat`; enum `LicenseType { SUBSCRIPTION PERPETUAL }`; `NotificationType.LICENSE_EXPIRY`; permissions `licenses.read`, `licenses.manage`; `DefaultCategory.isActive: boolean`.

`software_licenses`: `id`, `name varchar(200)`, `publisher varchar(100)?`, `vendor varchar(200)?`, `type license_type`, `total_seats int`, `start_date date?`, `expiry_date date?`, `cost numeric(14,2)?`, `invoice_number varchar(100)?`, `key_reference varchar(200)?`, `notes varchar(1000)?`, `is_closed boolean default false`, `created_by_id`, `created_at`, `updated_at`.

`software_license_seats`: `id`, `license_id`, `employee_id`, `assigned_by_id`, `assigned_at`, `released_by_id?`, `released_at?`. All foreign keys are `ON DELETE RESTRICT`, named `fk_…`, and indexed.

- [ ] **Step 1: Write the failing tests**
  - Schema spec, one case per constraint, each expecting rejection by name:
    - `ck_software_licenses_seats`: 0 and 100,001 refused; 1 and 100,000 accepted
    - `ck_software_licenses_expiry`: subscription without an expiry, and perpetual with one
    - `ck_software_licenses_dates`: expiry before start; same day accepted
    - `ck_software_licenses_cost`: `-0.01`
    - `ck_software_licenses_text`: a name of only spaces
    - `ck_software_license_seats_release`: `released_at` without `released_by_id`, and the reverse
    - `uq_software_license_seats_open`: a second open seat for the same licence and employee; accepted once the first is released
  - Role spec: `licenses.read` is held by exactly `super_admin`, `asset_manager`, `it_support`; `licenses.manage` by exactly `super_admin`, `asset_manager`.
  - Seed spec: 15 categories still exist, all system; `SOFTWARE_LICENSE` is the only inactive one. This replaces the "every category is active" assertion, because the approved design changes that behaviour. A re-run doesn't undo an administrator's reactivation.
- [ ] **Step 2: Run them; expect failures for the missing model and permissions**

  `npm test --workspace @it-asset-management/api -- role-definitions database-schema seed-database`

- [ ] **Step 3: Write the schema, migration, permissions and seed change**
  - The partial index is `UNIQUE ("license_id","employee_id") WHERE "released_at" IS NULL`.
  - The migration also runs `ALTER TYPE "notification_type" ADD VALUE 'license_expiry'` and sets `is_active = false, updated_at = now()` on category code `SOFTWARE_LICENSE`. It must not use the new enum value itself.
  - Put a recovery note at the top, as in `20261214120000_add_warranty_amc`.
  - Add both tables to the `TRUNCATE` list in `clearTestData`.
- [ ] **Step 4: Run `npm run db:generate --workspace @it-asset-management/api`, then Step 2 again; expect PASS**
- [ ] **Step 5: Checkpoint:** `npm run typecheck` passes.

---

### Task 2: Licence rules

**Files:**

- Create: `apps/api/src/software-licenses/license-rules.ts`
- Test: `apps/api/src/software-licenses/license-rules.spec.ts`

**Interfaces:**

- Consumes: `expiryOf`, `expiryWindow` from `../warranty/warranty-rules`; `badRequest`, `conflict` from `../common/app-error`.
- Produces:

```ts
export const LICENSE_TYPES = ['subscription', 'perpetual'] as const;
export type LicenseTypeCode = (typeof LICENSE_TYPES)[number];
export const LICENSE_STATES = ['active', 'expiring', 'expired', 'closed'] as const;
export type LicenseState = (typeof LICENSE_STATES)[number];
export interface LicenseTerm {
  readonly isClosed: boolean;
  readonly expiryDate: string | null;
}
export function licenseState(
  term: LicenseTerm,
  today: string,
  reminderDays: readonly number[],
): LicenseState;
export function assertLicenseDates(
  type: LicenseTypeCode,
  startDate: string | null,
  expiryDate: string | null,
): void;
export function assertSeatAssignable(
  term: LicenseTerm,
  today: string,
  totalSeats: number,
  usedSeats: number,
): void;
export function assertSeatTotal(totalSeats: number, usedSeats: number): void;
```

- [ ] **Step 1: Write the failing tests**, with today `2026-12-21` and reminders `[90, 60, 30, 0]`
  - `licenseState`: no expiry → `active`; `2027-03-22` (91 days) → `active`; `2027-03-21` (90 days) → `expiring`; `2026-12-21` → `expiring`; `2026-12-20` → `expired`; closed always → `closed`.
  - `assertLicenseDates` throws 400 `INVALID_LICENSE_DATES` for a subscription without expiry, a perpetual with one, and an expiry before the start. The same day passes.
  - `assertSeatAssignable` throws 409, checked in this order: `LICENSE_CLOSED`, `LICENSE_EXPIRED` (expiry `2026-12-20`), `NO_SEATS_FREE` (5 of 5). Expiry today with 4 of 5 used passes.
  - `assertSeatTotal(4, 5)` throws 409 `SEATS_IN_USE`; `(5, 5)` passes.
- [ ] **Step 2: Run `npm test --workspace @it-asset-management/api -- license-rules`; expect FAIL (module not found)**
- [ ] **Step 3: Implement the functions**
- [ ] **Step 4: Run it again; expect PASS**

---

### Task 3: Licence API

**Files:**

- Create: the repository, DTO, `manage-license.use-case.ts`, `license-queries.use-case.ts` and controller files
- Modify: `apps/api/src/app.module.ts` (add `SoftwareLicensesModule`)
- Test: `apps/api/test/software-licenses.integration.spec.ts`

**Interfaces:**

- Consumes: Task 2's rules; `staleUnlessWritten`, `Trim`, `TrimOrNull`, `EXPECTED_UPDATED_AT_PROPERTY`; `PageQueryDto`, `PageMetaDto`, `toSkipTake`; `AuditService`; `todayInTimeZone`.
- Produces:

```ts
// repository
export interface LicenseData { name: string; publisher: string | null; vendor: string | null;
  type: LicenseTypeCode; totalSeats: number; startDate: Date | null; expiryDate: Date | null;
  cost: string | null; invoiceNumber: string | null; keyReference: string | null; notes: string | null }
findById(id: string, database?: DatabaseClient): Promise<LicenseRecord | null>  // includes usedSeats: number
countOpenSeats(database: DatabaseClient, licenseId: string): Promise<number>
// use cases (every property of LicenseInput is as LicenseData, with dates as YYYY-MM-DD strings)
ManageLicenseUseCase.create(auth, input: LicenseInput, origin): Promise<LicenseRecord>
ManageLicenseUseCase.update(auth, id: string, input: LicenseInput, expectedUpdatedAt: Date, origin): Promise<LicenseRecord>
ManageLicenseUseCase.setClosed(auth, id: string, isClosed: boolean, expectedUpdatedAt: Date, origin): Promise<LicenseRecord>
LicenseQueriesUseCase.list(filter: { search?; type?; state? }, page: PageRequest): Promise<PageResult<LicenseView>>
LicenseQueriesUseCase.get(id: string): Promise<LicenseView>   // LicenseView = { license: LicenseRecord; state: LicenseState }
```

Response JSON: `id, name, publisher, vendor, type, totalSeats, usedSeats, startDate, expiryDate, cost, invoiceNumber, keyReference, notes, isClosed, state, createdAt, updatedAt`.

- [ ] **Step 1: Write the failing integration tests**
  - **Access:** for all five roles, and signed out: reads give 200 to Super Admin, Asset Manager and IT Support; writes give 201 or 200 to Super Admin and Asset Manager; everyone else gets 403, or 401 when signed out.
  - **Create:** all fields round-trip; cost `"12000"` returns `"12000.00"`; blank optional text returns `null`. 400 for no name, 0 seats, 100,001 seats, `1.5` seats, cost `-1`, type `trial`, date `2027-02-30` and an unknown field.
  - **List:** search matches name, publisher or vendor, ignoring case, with `%` treated as text. The `type` and each `state` filter return only their own rows. Order is name, then id. `pageSize=101` gives 400.
  - **Update:** every field is sent; omitting one gives 400. An old `expectedUpdatedAt` gives 409 `STALE_UPDATE`. A closed licence gives 409 `LICENSE_CLOSED`. An unknown id gives 404.
  - **Close and reopen:** both work; repeating the same status returns 200 with no new audit row.
  - **Audit:** `license.create`, `license.update`, `license.close` and `license.reopen`, one row each, `entityType` `software_license`. Update metadata is `{ changedFields: [...] }`. The serialized rows contain none of the key reference, notes, cost or invoice values.
- [ ] **Step 2: Run `npm test --workspace @it-asset-management/api -- software-licenses.integration`; expect 404s**
- [ ] **Step 3: Implement the repository, DTOs, use cases and controller**
  - Routes and permissions are those in the spec's API table. The status body is `{ isClosed: boolean, expectedUpdatedAt }`.
  - `update` and `setClosed` use a serializable transaction. `setClosed(true)` gives 409 `SEATS_IN_USE` when a seat is open; `update` calls `assertSeatTotal`.
  - The state filter becomes date bounds in SQL through `expiryWindow`, so paging counts stay right. A perpetual licence counts as `active`.
- [ ] **Step 4: Run it again; expect PASS**
- [ ] **Step 5: Checkpoint:** typecheck and lint pass.

---

### Task 4: Seats, my licences and employee deactivation

**Files:**

- Create: `use-cases/manage-license-seat.use-case.ts`
- Modify: the repository, DTO and controller files; `license-queries.use-case.ts`; `employees/employee.repository.ts`; `employees/use-cases/manage-employee.use-case.ts`; `employees/employees.controller.ts` (409 description)
- Test: `test/software-licenses.integration.spec.ts`, `test/master-data.integration.spec.ts`

**Interfaces:**

- Produces:

```ts
ManageLicenseSeatUseCase.assign(auth, licenseId: string, employeeId: string, origin): Promise<SeatRecord>
ManageLicenseSeatUseCase.release(auth, licenseId: string, seatId: string, origin): Promise<SeatRecord>
LicenseQueriesUseCase.seats(licenseId: string, status: 'current' | 'past', page: PageRequest): Promise<PageResult<SeatRecord>>
LicenseQueriesUseCase.mine(auth: AuthContext, page: PageRequest): Promise<PageResult<MyLicenseView>>
EmployeeRepository.holdsLicenses(database: DatabaseClient, id: string): Promise<boolean>
```

Seat JSON: `id, employee {id, employeeCode, fullName}, assignedAt, releasedAt`. My-licence JSON: `id, name, publisher, type, expiryDate, state, assignedAt`.

- [ ] **Step 1: Write the failing tests**
  - **Assign:** 201, and `usedSeats` rises. 409 for `NO_SEATS_FREE`, `LICENSE_EXPIRED`, `LICENSE_CLOSED`, `SEAT_ALREADY_HELD` and `EMPLOYEE_INACTIVE`; 400 `INVALID_EMPLOYEE` for an unknown employee; 403 `SELF_ALLOCATION` for the caller's own employee record (SOD-1).
  - **Expiry day:** assigning on the expiry date, in the organization's time zone, gives 201.
  - **Race:** two simultaneous requests for the last seat give exactly one 201 and one 409, and one open row.
  - **Release:** 200 sets `releasedAt`. A second release gives 409 `SEAT_ALREADY_RELEASED` and adds no audit row. A seat id from another licence gives 404. Releasing from an expired licence works. Assigning the same employee again creates a second row.
  - **Guards:** reducing seats below those used, or closing with an open seat, gives 409 `SEATS_IN_USE`.
  - **Access:** seats and history follow the role table; IT Support can read but not write.
  - **`GET /me/software-licenses`:** returns only the caller's open seats and exactly the keys above. An account without an employee record behaves as `GET /me/assignments` does.
  - **Audit:** `license.seat.assign` and `license.seat.release`, with metadata `{ seatId, employeeId }`.
  - **Employee:** deactivation with an open seat gives 409 `EMPLOYEE_HOLDS_LICENSES`; it succeeds after release.
- [ ] **Step 2: Run `npm test --workspace @it-asset-management/api -- software-licenses.integration master-data`; expect the new cases to fail**
- [ ] **Step 3: Implement**
  - Both seat writes use serializable transactions. Release is a conditional update on `releasedAt: null`; no match on an existing seat means `SEAT_ALREADY_RELEASED`.
  - A lost race may surface as the existing 409 `CONFLICT` from `P2034`. That is acceptable.
- [ ] **Step 4: Run it again; expect PASS**
- [ ] **Step 5: Mutation check:** remove the `NO_SEATS_FREE` check, confirm a test fails, and restore it.

---

### Task 5: Expiry alerts

**Files:**

- Modify: `apps/api/src/notifications/notification-rules.ts`, `notification.repository.ts`, `dto/notification.dto.ts`, `use-cases/expiry-notifications.use-case.ts`
- Test: `notification-rules.spec.ts`, `test/notifications.integration.spec.ts`

**Interfaces:**

- Produces: notification type `license_expiry`; entity type `software_license`; `NewNotification.assetId: string | null`; `NotificationRepository.licensesEnding(from: Date, to: Date): Promise<{ licenseId: string; name: string; endDate: Date }[]>`.

- [ ] **Step 1: Write the failing tests**
  - Text: title `Licence expiring`; message `The licence Office Suite ends on 2027-01-20 (30-day reminder).`, or `… ends today, 2026-12-21.` on the day. A 200-character name is shortened as asset names are, and the message is at most 300 characters.
  - Job: one alert per active Asset Manager, with `assetId` null and the licence id as entity. A second run adds none. A new expiry date alerts again. Closed, perpetual and expired licences add none. Existing warranty and AMC cases still pass.
- [ ] **Step 2: Run `npm test --workspace @it-asset-management/api -- notification`; expect the new cases to fail**
- [ ] **Step 3: Implement**, with de-duplication key `license:<id>:<expiry date>:<reminder day>`
- [ ] **Step 4: Run it again; expect PASS**

---

### Task 6: Web section: list, add, view and edit

**Files:**

- Create: `design-system/section-links.tsx`; `features/licences/{licence-format.ts,licence-form.tsx,licence-status-action.tsx,register-sections.tsx}`; the three pages
- Modify: `design-system/index.ts`, `lib/api-types.ts`, `lib/api-error.ts`, `app/(app)/assets/page.tsx`
- Test: a sibling test file for each component and page

**Interfaces:**

- Produces:

```tsx
<SectionLinks label="Asset register sections" links={[{ href, label, current }]} />
<RegisterSections current="assets" | "licences" permissions={readonly string[]} />
<LicenceForm licence?: SoftwareLicense />
```

API types `SoftwareLicense`, `LicenseSeat`, `MyLicense`, matching the JSON in Tasks 3 and 4.

- [ ] **Step 1: Write the failing tests**
  - `SectionLinks` renders a labelled `nav`; only the current link has `aria-current="page"`.
  - `/assets` shows **IT assets** and **Software licences** with `licenses.read`. Without it, no section links show, and the rest of the page is unchanged.
  - The list shows name, publisher, type, `8 / 10` seats, expiry (`—` for perpetual) and state. Filters and paging keep the query. It has empty and access-denied states. **Add licence** needs `licenses.manage`.
  - The form posts optional blanks as `null`. Choosing Perpetual hides and clears the expiry date. It refuses a missing name, seats outside 1 to 100,000, a missing subscription expiry and an expiry before the start, without calling the API. It shows `STALE_UPDATE` and `SEATS_IN_USE`.
  - Key reference hint: `Say where the key is kept. Don't enter the key itself.`
  - The detail page shows every field. Edit and Close or Reopen need `licenses.manage`. Close asks for confirmation. An unknown id shows the not-found page.
- [ ] **Step 2: Run `npm test --workspace @it-asset-management/web -- licence section-links assets`; expect FAIL**
- [ ] **Step 3: Implement**, following `amc-contract-form.tsx` for the form and `assets/page.tsx` for the list. Add a plain message to `api-error.ts` for each new error code.
- [ ] **Step 4: Run it again; expect PASS**

---

### Task 7: Web seats, My assets and notification links

**Files:**

- Create: `features/licences/{assign-seat-form.tsx,release-seat-button.tsx}`
- Modify: `assets/licences/[licenceId]/page.tsx`, `my-assets/page.tsx`, `features/notifications/notification-format.ts`, `lib/api-types.ts`
- Test: sibling tests, `my-assets/page.test.tsx`, `notification-format.test.ts`

- [ ] **Step 1: Write the failing tests**
  - The detail page lists current and past holders in separate tables, each paged.
  - The assign form offers active employees from `employeeOptions()`, posts `{ employeeId }`, then refreshes. It is replaced by a short reason when the licence is closed, expired or full.
  - Release asks for confirmation, posts to `/seats/:seatId/release`, and refreshes. Both actions need `licenses.manage`.
  - My assets shows **My software licences** only when the list isn't empty.
  - `license_expiry` is labelled `Licence`, and `software_license` opens `/assets/licences/<id>`.
- [ ] **Step 2: Run `npm test --workspace @it-asset-management/web -- licence seat my-assets notification`; expect FAIL**
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run it again; expect PASS**

---

### Task 8: Documents, sample data and final checks

**Files:**

- Modify: `scripts/sample-data/plan.mjs` and its test; the documents listed in the spec
- Create: `docs/test-cases/m15-software-licences.md`

- [ ] **Step 1: Sample data.** Remove `SOFTWARE_LICENSE` from the asset plan, because the register now refuses that category. Run the `sample-data` tests; expect PASS.
- [ ] **Step 2: Documents.** Record LIC-1 (separate register, replaces FUN-25) and LIC-2 (seat rules, including SOD-1) in `decisions.md`. Add threats from T168 to `module-03-assets-threat-model.md`. Update the other documents named in the spec.
- [ ] **Step 3: Whole-repository checks:** `npm run format:check`, `npm run lint`, `npm run typecheck`; expect no errors.
- [ ] **Step 4: Touched specs, API then web,** as listed in Tasks 1 to 7, plus `assets.integration` and `audit-logs`; expect PASS.
- [ ] **Step 5: Local development database.**
  - Back it up with `pg_dump` to a folder outside the repository.
  - Run `db:migrate`, then `db:seed`, which adds the new permissions and leaves accounts and passwords alone.
  - Expect 16 migrations applied and user, asset and audit counts unchanged.
- [ ] **Step 6: Try it at `http://localhost:3000`:** add a licence, assign and release a seat, and check the section links as Asset Manager and Employee.
- [ ] **Step 7: Report** results with their output, naming anything not run (production build, full test suite, full Semgrep scan).
