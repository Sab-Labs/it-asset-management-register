# UI Design

The web app (`apps/web`, Next.js 16 App Router, React 19, Tailwind CSS 4): its design-system rules, components, screens and states. Week 1 screens are specified; later screens are listed as planned.

## 1. Rules

1. **All styling lives in `apps/web/src/design-system`.** Pages (`src/app`) and feature components (`src/features`) import from `@/design-system` and carry no Tailwind classes (`CLAUDE.md`, ARC-05).
2. **Server Components by default.** `'use client'` only where a component needs state, effects or event handlers: forms, the sidebar's active link, dialogs, the session refresher.
3. **No third-party UI or form libraries** (ARC-06). Components follow shadcn/ui's API and visual style, built on native elements:
   - `<dialog>` for modal dialogs;
   - `<select>` for dropdowns;
   - native form validation (`required`, `minLength`, `maxLength`, `type="email"`) for early feedback.

   The API's validation is the control; the browser's is a convenience.

4. **Filters and paging live in the URL** (`?search=…&isActive=true&page=2`), so pages are shareable and the back button works. Filter forms submit as plain `GET`.
5. **Navigation shows only what the user's permissions allow** (`src/lib/navigation.ts`). Every page still handles a `403` from the API, because hidden links are not a control.
6. **Errors shown to users never include stack traces or internal messages.** API errors are mapped to plain text by code (`src/lib/api-error.ts`); unexpected failures show a reference id.

## 2. Visual language

| Aspect  | Choice                                                                                                                                                 |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Colour  | Slate neutrals; blue 700 for primary actions and links; red 700 for destructive actions; green, amber, red and blue tints for status badges and alerts |
| Type    | System font stack; 14 px body (`text-sm`), 24 px page titles                                                                                           |
| Spacing | 4 px grid; stacks of 8, 16 or 24 px                                                                                                                    |
| Shape   | 6 px radius on controls, 8 px on cards; 1 px slate borders; light shadows                                                                              |
| Layout  | Sidebar (256 px) on wide screens; top navigation bar that scrolls sideways on narrow screens; content up to 1152 px wide                               |
| Focus   | Visible 2 px blue outline on every interactive element                                                                                                 |

## 3. Components

| Component                                                                                            | REQ §6 item                          | File                 | Status                                                                                            |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------ | -------------------- | ------------------------------------------------------------------------------------------------- |
| `AppShell`                                                                                           | Sidebar navigation, dashboard layout | `app-shell.tsx`      | Built                                                                                             |
| `Button`, `ButtonLink`, `TextLink`                                                                   | Forms                                | `button.tsx`         | Built                                                                                             |
| `Form`, `Field`, `Input`, `Textarea`, `Select`, `Checkbox`, `FormActions`, `FilterBar`               | Forms, dropdowns, search and filters | `form.tsx`           | Built                                                                                             |
| `DataTable`                                                                                          | Data tables                          | `table.tsx`          | Built                                                                                             |
| `Pagination`                                                                                         | Pagination                           | `table.tsx`          | Built                                                                                             |
| `Card`, `DetailList`, `PageHeader`, `Stack`, `Inline`, `Columns`, `CenteredPanel`, `Heading`, `Text` | Cards, consistent spacing            | `layout.tsx`         | Built                                                                                             |
| `Badge`                                                                                              | Badges                               | `feedback.tsx`       | Built                                                                                             |
| `Alert`                                                                                              | Error handling                       | `feedback.tsx`       | Built                                                                                             |
| `EmptyState`                                                                                         | Empty states                         | `feedback.tsx`       | Built                                                                                             |
| `LoadingBlock`                                                                                       | Loading states                       | `feedback.tsx`       | Built                                                                                             |
| `ConfirmDialog`                                                                                      | Dialogs, confirmation dialogs        | `confirm-dialog.tsx` | Built                                                                                             |
| Toast                                                                                                | Toast notifications                  | —                    | Planned. Week 1 shows results inline with `Alert` (`role="status"`)                               |
| Tabs                                                                                                 | Tabs                                 | —                    | Planned (asset detail, Week 2)                                                                    |
| Date picker                                                                                          | Date pickers                         | —                    | Planned: native `<input type="date">` wrapped in `Field` (Week 2)                                 |
| `StatTile`, `StatGrid`, `BarChart`                                                                   | Charts                               | `charts.tsx`         | Built (M13): one-hue horizontal bars with values, hover titles and a table view; no chart library |

## 4. Screens

### Week 1

| Route                     | Who sees it                                                                           | Content                                                                                                                                                                                                                                                                                                                                            | States                                                        |
| ------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `/login`                  | Anyone                                                                                | Email and password form. Follows `?next=` only for same-site paths.                                                                                                                                                                                                                                                                                | Busy button; error alert (the same message for every refusal) |
| `/change-password`        | Signed-in users; forced when a password change is pending                             | Current, new and confirm fields; warning when forced                                                                                                                                                                                                                                                                                               | Mismatch and policy errors                                    |
| `/` (dashboard)           | Every signed-in user                                                                  | Welcome and the dashboard in the caller's scope (M13): summary tiles; status, warranty, category, department, location and monthly procurement charts; purchase cost per month organization-wide only; the open maintenance panel for maintenance readers. A failed load keeps the welcome and shows an error; an empty scope explains itself.     | —                                                             |
| `/reports`                | `reports.read`, `reports.read.department` or `reports.maintenance`                    | The reports the user may run (M14a, RPT-1), each with what its date filter applies to                                                                                                                                                                                                                                                              |
| `/reports/[reportId]`     | as above, for a report the user may run (otherwise not found)                         | Filters (from and to dates, category, department, location, asset status; a filter with nothing to choose is left out); table with dates and money formatted; pagination; Download CSV and Download Excel with the same filters, replaced by a hint over 5,000 rows; Print. Navigation, filters, paging and header actions are hidden when printed |
| `/audit-log`              | `admin.audit.read` (Super Admin)                                                      | Filters (from and to dates, actor email, action, target type and id, outcome); table (time linking to the entry, actor or "System", action, target, outcome badge), newest first, 50 a page; reversed dates or a refused filter explained without a 404 (M14b)                                                                                     |
| `/audit-log/[auditLogId]` | as above (otherwise not found)                                                        | Every field, including IP address and trace id, and the recorded details; nothing editable                                                                                                                                                                                                                                                         |
| `/users`                  | `users.read`                                                                          | Filters (search, status, role); table (email, employee, roles, status badges, last sign-in); "New user" for `admin.users.manage`                                                                                                                                                                                                                   | Empty, loading, forbidden, error                              |
| `/users/new`              | `admin.users.manage`                                                                  | Email, temporary password with a generate button, role checkboxes                                                                                                                                                                                                                                                                                  | Field and API errors                                          |
| `/users/[userId]`         | `users.read`; actions need `admin.users.manage` or `admin.roles.assign`               | Details; edit email; roles; activate or deactivate with confirmation; reset password                                                                                                                                                                                                                                                               | Not found, stale update, last Super Admin                     |
| `/profile`                | Every signed-in user                                                                  | Own account and employee details; edit contact number; link to change password                                                                                                                                                                                                                                                                     | No employee record                                            |
| `/departments`            | `departments.read`; writes need `admin.departments.manage`                            | List with filters, create and edit, activate or deactivate                                                                                                                                                                                                                                                                                         | Blocked deactivation shown as a message                       |
| `/locations`              | `locations.read`; writes need `admin.locations.manage`                                | As departments                                                                                                                                                                                                                                                                                                                                     | As departments                                                |
| `/asset-categories`       | `categories.read`; writes need `admin.categories.manage`                              | As departments, plus the custom field editor                                                                                                                                                                                                                                                                                                       | Duplicate field key                                           |
| `/employees`              | `employees.read` or `employees.read.department`; writes need `admin.employees.manage` | List with department and location filters, create and edit, activate or deactivate                                                                                                                                                                                                                                                                 | Reporting cycle, invalid links                                |

The signed-in area (`src/app/(app)`) has one `loading.tsx` and one `error.tsx` that cover every page inside it. The app has a shared `not-found.tsx`.

### Planned

`/assets` and asset detail (tabs: details, documents, assignments, maintenance, warranty, lifecycle, depreciation; M11: a Depreciation card with figures and yearly schedule for `depreciation.read`, and a settings form for `depreciation.manage`, hidden on retired assets; the category form takes default useful life and residual percent), allocation and return flows, transfers, maintenance requests (M9: `/maintenance` queue with status, priority and "assigned to me" filters; `/maintenance/[id]` ticket page with its actions, service reports and history; a Maintenance card with "Report a problem" on the asset page; "My maintenance requests" on My assets), lifecycle and retirement (M10: a Retire card with reason, date and optional disposal for `assets.retire`; a Retirement card with a later-disposal form on a retired asset; a Lifecycle card with the nine REQ stages and the current one; a retired asset hides its edit, status, allocation, transfer, report and contract forms but keeps document upload), notifications (M12: a Notifications link with an unread badge in the navigation; `/notifications` with an All, Unread or Read filter, links to each record, and Mark read and Mark all read), dashboard metrics and charts, `/reports`, audit log viewer, organization settings.

## 5. Navigation by role (Week 1)

| Link             | Super Admin | Asset Manager | IT Support | Department Manager | Employee |
| ---------------- | :---------: | :-----------: | :--------: | :----------------: | :------: |
| Dashboard        |      ✔      |       ✔       |     ✔      |         ✔          |    ✔     |
| Users            |      ✔      |       ✔       |            |                    |          |
| Employees        |      ✔      |       ✔       |     ✔      | ✔ (own department) |          |
| Departments      |      ✔      |       ✔       |     ✔      |         ✔          |    ✔     |
| Locations        |      ✔      |       ✔       |     ✔      |         ✔          |    ✔     |
| Asset categories |      ✔      |       ✔       |     ✔      |         ✔          |    ✔     |
| My profile       |      ✔      |       ✔       |     ✔      |         ✔          |    ✔     |

Derived from `NAV_ITEMS` in `apps/web/src/lib/navigation.ts` and the grants in `rbac-matrix.md`. Create, edit and status actions appear only with the matching `admin.*` permission.

## 6. Session handling in the UI

| Situation                                 | Behaviour                                                                                                             |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| No session on a signed-in page            | `SessionRefresher` tries one refresh; on success the page reloads its data, otherwise it goes to `/login?next=<path>` |
| Password change pending                   | Signed-in layout redirects to `/change-password`                                                                      |
| A write gets 401                          | `apiRequest` refreshes once and retries once                                                                          |
| A page's API read gets 403                | The page shows "You do not have access to this page"                                                                  |
| A record is missing or out of scope (404) | Not-found page                                                                                                        |
| Sign out                                  | Calls logout, then goes to `/login` even if the API is unreachable                                                    |

## 7. Accessibility (WCAG 2.2 AA target, CG §3.8)

Built in:

- Every control has a `<label>`; hints and errors are linked with `aria-describedby`; invalid fields have `aria-invalid`.
- Errors use `role="alert"`; status messages use `role="status"`.
- A "Skip to content" link; the current page in the navigation has `aria-current="page"`.
- Tables have a caption and `scope="col"` headers.
- Pagination is a labelled `<nav>`; disabled links are marked `aria-disabled`.
- Dialogs use native `<dialog>` with `showModal()`, so focus moves into them, Escape closes them, and the background is inert.
- Loading placeholders announce "Loading" to screen readers.

Not yet done: automated checks (axe) and a manual screen-reader pass. Both are needed before release (test plan §6).
