# Week 1 — User Acceptance Testing (Stage 09)

**Purpose:** The developer, as product owner, confirms in the browser that the Week 1 features meet their acceptance criteria (`docs/user-stories.md`, Modules 1, 3 and 5). Developer testing (Stage 08) is complete: 617 API tests, 138 web tests and 121 end-to-end checks pass (`docs/test-plan.md` §8).
**Build under test:** branch `chore/e2e-script`, commit `32aca5b` (Week 1 plus the M0 fixes).
**Environment:** local only. Web app http://localhost:3000, API on port 3001, database `it_asset_management_uat` in the local Docker PostgreSQL. It is separate from the development and e2e databases.
**Data:** synthetic only. Use `@example.test` addresses and made-up names. Never enter real people, real email addresses or real passwords.

## How to record results

For each step, write **Pass** or **Fail** in the Result column. For a failure, add what you saw in Notes (a screenshot is enough). A failure stops sign-off. It is fixed under the module-gated rule, then that step and its neighbours are tested again.

Passwords in these steps are examples. Choose your own synthetic ones of at least 12 characters, and keep them only for this test.

## A. Sign-in and password (US-01, US-03, US-04)

| ID     | Story | Steps                                                                     | Expected                                                                                       | Result | Notes |
| ------ | ----- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------ | ----- |
| UAT-01 | US-01 | Open http://localhost:3000 without signing in                             | You reach the sign-in page                                                                     |        |       |
| UAT-02 | US-01 | Sign in as `uat-admin@example.test` with a wrong password                 | A general "email or password is incorrect" message; nothing reveals whether the account exists |        |       |
| UAT-03 | US-04 | Sign in with the temporary password you were given                        | Only the change-password screen is shown; other pages are not reachable                        |        |       |
| UAT-04 | US-03 | Try `short` as the new password, then a password equal to the current one | Each is refused with a reason                                                                  |        |       |
| UAT-05 | US-03 | Set a strong new password                                                 | You reach the dashboard; the navigation shows every admin page                                 |        |       |
| UAT-06 | US-02 | Sign out, then press the browser's Back button and reload                 | You are on the sign-in page; the previous page does not reopen                                 |        |       |
| UAT-07 | US-01 | Sign in again with the new password                                       | Dashboard                                                                                      |        |       |

## B. Users and roles (US-05 to US-09, US-11)

| ID     | Story | Steps                                                                                                                       | Expected                                                                                          | Result | Notes |
| ------ | ----- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------ | ----- |
| UAT-10 | US-05 | Users → New user: `uat-am@example.test`, role Asset Manager. Note the temporary password shown                              | User created; temporary password shown once                                                       |        |       |
| UAT-11 | US-05 | Create `uat-it@example.test` (IT Support), `uat-dm@example.test` (Department Manager) and `uat-emp@example.test` (Employee) | Three users created                                                                               |        |       |
| UAT-12 | US-05 | Try to create another user with `uat-am@example.test`                                                                       | Refused: the email is already used                                                                |        |       |
| UAT-13 | US-09 | On Users, search for `uat-d`, then filter by role and by status                                                             | The list narrows correctly each time                                                              |        |       |
| UAT-14 | US-07 | Open `uat-emp`, change the role to IT Support, then back to Employee                                                        | Saved each time                                                                                   |        |       |
| UAT-15 | US-07 | Open your own account and try to change your roles                                                                          | Not allowed                                                                                       |        |       |
| UAT-16 | US-06 | Try to deactivate your own account                                                                                          | Not allowed                                                                                       |        |       |
| UAT-17 | US-08 | Reset the password of `uat-it`                                                                                              | A new temporary password is shown                                                                 |        |       |
| UAT-18 | US-11 | In a private browser window, sign in as `uat-am` (set its own password when asked)                                          | Navigation shows Users, Employees and the reference pages, but no create or edit actions on Users |        |       |
| UAT-19 | US-11 | Still as `uat-am`, type http://localhost:3000/users/new into the address bar                                                | A permission message or not-found page; no form that can save                                     |        |       |
| UAT-20 | US-06 | Leave `uat-am` signed in. In the admin window, deactivate `uat-am`. Then click any page in the `uat-am` window              | `uat-am` is sent to sign-in and cannot sign in again                                              |        |       |
| UAT-21 | US-06 | Reactivate `uat-am`                                                                                                         | `uat-am` can sign in again                                                                        |        |       |
| UAT-22 | US-01 | In the private window, sign in as `uat-emp` with a wrong password five times, then with the right one                       | After the fifth failure the account is locked; the right password is still refused for 15 minutes |        |       |

## C. Profile (US-10)

| ID     | Story | Steps                                                                         | Expected                       | Result | Notes |
| ------ | ----- | ----------------------------------------------------------------------------- | ------------------------------ | ------ | ----- |
| UAT-30 | US-10 | As admin, open My profile                                                     | Your email and roles are shown |        |       |
| UAT-31 | US-10 | After UAT-45 links an employee to `uat-dm`: as `uat-dm`, set a contact number | Saved; shown after reloading   |        |       |

## D. Master data (US-20 to US-27)

| ID     | Story | Steps                                                                                                                     | Expected                                                                      | Result | Notes |
| ------ | ----- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------ | ----- |
| UAT-40 | US-23 | Open Asset categories                                                                                                     | The 15 standard categories are listed                                         |        |       |
| UAT-41 | US-22 | Create category `TABLET` with custom fields "Screen size" (number) and "Stylus" (yes/no)                                  | Saved with both fields                                                        |        |       |
| UAT-42 | US-22 | Create another category named `tablet` (different case)                                                                   | Refused: the code or name is taken                                            |        |       |
| UAT-43 | US-21 | Locations → create `BLR` "Bengaluru Office"; create `BLR` again                                                           | First saved; second refused                                                   |        |       |
| UAT-44 | US-20 | Departments → create `FIN` "Finance" and `OPS` "Operations"                                                               | Both saved                                                                    |        |       |
| UAT-45 | US-24 | Employees → create "Uma Synthetic" (`E-100`) in Finance at Bengaluru, linked to user `uat-dm`                             | Saved; department, location and user shown                                    |        |       |
| UAT-46 | US-24 | Create "Ravi Synthetic" (`E-101`) in Finance, reporting manager Uma; then create "Omar Synthetic" (`E-102`) in Operations | Both saved                                                                    |        |       |
| UAT-47 | US-24 | Edit Uma: set her reporting manager to Ravi                                                                               | Refused: it would create a reporting loop                                     |        |       |
| UAT-48 | US-20 | Edit Finance: set Uma as department head. Then try to deactivate Uma                                                      | Head saved; deactivation refused while she heads an active department         |        |       |
| UAT-49 | US-20 | Try to deactivate Finance                                                                                                 | Refused while it has active employees                                         |        |       |
| UAT-50 | US-20 | Deactivate Operations after moving Omar to Finance; then reactivate it                                                    | Both changes saved; nothing is deleted                                        |        |       |
| UAT-51 | US-26 | As `uat-dm` (Uma, Finance), open Employees                                                                                | Only Finance employees are listed; Omar's old Operations record does not leak |        |       |
| UAT-52 | US-26 | As `uat-dm`, open the address of an employee outside Finance (copy it from the admin window)                              | Not-found page                                                                |        |       |
| UAT-53 | US-25 | As `uat-it`, open Employees                                                                                               | Every employee is listed; no create or edit actions                           |        |       |
| UAT-54 | US-27 | As `uat-emp`, open Departments, Locations and Asset categories                                                            | Read-only lists; Users and Employees are not in the navigation                |        |       |
| UAT-55 | —     | Open a record address with a made-up id, for example `/departments/00000000-0000-4000-8000-000000000000`                  | Not-found page                                                                |        |       |

## E. General checks

| ID     | Steps                                                         | Expected                                              | Result | Notes |
| ------ | ------------------------------------------------------------- | ----------------------------------------------------- | ------ | ----- |
| UAT-60 | Use the app with the keyboard only for a sign-in and one edit | Every control is reachable; focus is visible          |        |       |
| UAT-61 | Narrow the browser window to phone width                      | Pages remain usable; nothing is cut off               |        |       |
| UAT-62 | Cause any error (for example UAT-12) and read the message     | Plain language; no code, stack trace or database text |        |       |

## Sign-off

| Item                        | Value                                                   |
| --------------------------- | ------------------------------------------------------- |
| Steps passed / total        |                                                         |
| Open failures (step ids)    |                                                         |
| Accepted by (name and role) |                                                         |
| Date                        |                                                         |
| Decision                    | ☐ Accepted ☐ Accepted with listed exceptions ☐ Rejected |

## After sign-off: Week 1 stages 10 and 11

| Stage         | Needed                                                                                                                                                                                 | Owner                          |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| 10 QA testing | Codex review of each Week 1 PR package (`docs/pull-requests/week-1.md`) under PRC-10; a named human reviewer and `CODEOWNERS` (PRC-12); secret scanning and SAST tools chosen (PRC-13) | Developer, reviewers, Security |
| 11 Production | Deployment target and environment (SEC-11); ASVS level confirmed (SEC-10); pull requests merged after QA; production secrets created by their owners, never by Claude                  | Developer, Security            |
