# M15 — Software licences: test cases

Developer-requested addition (REQ §4 Module 3); decisions LIC-1, LIC-2; threats T168 to T171. Design: `docs/superpowers/specs/2026-12-21-software-licences-design.md`.

## 1. Rules and database

| Id      | Case                                                                                  | Expected                                 |
| ------- | ------------------------------------------------------------------------------------- | ---------------------------------------- |
| LIC-U01 | State for each expiry date, on and around the expiry day, and for a closed licence    | Active, expiring, expired or closed      |
| LIC-U02 | Subscription without an expiry, perpetual with one, expiry before start; the same day | Refused; accepted                        |
| LIC-U03 | Assign the last seat on the expiry day; one more; expired; closed                     | Accepted; each refused with its own code |
| LIC-D01 | Rows that break a check, or a second open seat for the same person                    | Refused by the database                  |

## 2. API integration

| Id      | Case                                                                                 | Expected                                                          |
| ------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| LIC-A01 | Create with every field, and with blank optional text                                | Stored; blanks become null                                        |
| LIC-A02 | Invalid, unknown and impossible values such as 2027-02-30                            | 400, nothing stored                                               |
| LIC-A03 | Search with a percent sign, filter by type and each state                            | Correct rows, in name order                                       |
| LIC-A04 | Edit with a stale copy, a closed licence, fewer seats than in use                    | 409 with its code                                                 |
| LIC-A05 | Close with a seat in use; close, reopen, repeat                                      | 409; changed once, no extra audit row                             |
| LIC-A06 | Assign up to the limit; expired, closed, repeat holder, inactive or unknown employee | Seats counted; each refused                                       |
| LIC-A07 | Two requests at once for the last seat                                               | One succeeds                                                      |
| LIC-A08 | Release, release again, assign the same employee again                               | One release and audit row; history kept                           |
| LIC-A09 | Deactivate an employee who holds a seat                                              | 409 `EMPLOYEE_HOLDS_LICENSES` until released                      |
| LIC-A10 | Expiry job, run twice, then renewed; closed licence; a 200-character name            | One alert per interval; alerts again; none; within 300 characters |

## 3. Security

| Id      | Case                                         | Expected                                                                   |
| ------- | -------------------------------------------- | -------------------------------------------------------------------------- |
| LIC-S01 | Every role on every endpoint, and signed out | Only the RBAC matrix's roles; 401 signed out                               |
| LIC-S02 | Assign a seat to oneself                     | 403 `SELF_ALLOCATION`                                                      |
| LIC-S03 | My licences                                  | Own current seats; no cost, invoice, key reference, notes or other holders |
| LIC-S04 | Audit rows after an edit                     | Changed field names, never the values                                      |

## 4. Web

| Id      | Case                                                             | Expected                                              |
| ------- | ---------------------------------------------------------------- | ----------------------------------------------------- |
| LIC-W01 | Section links with and without `licenses.read`                   | Link shown or absent; the page refuses                |
| LIC-W02 | List, filters, empty list; licence page as manager and as reader | Correct content; actions for managers only            |
| LIC-W03 | Form for each type; API refusals                                 | Expiry asked for subscriptions only; messages shown   |
| LIC-W04 | Assign, release, close and reopen                                | Confirmed first where needed, then the page refreshes |
| LIC-W05 | My assets with and without a licence                             | List shown, or absent                                 |
