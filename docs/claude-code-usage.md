# Claude Code Usage

REQ §10 requires Claude Code to be used across the lifecycle, with significant prompts and decisions documented. This log records how it was used, what the developer decided, and where review caught problems. It is kept up to date at the end of each slice.

The rules for that use are in `CLAUDE.md` (project instructions) and `docs/SECURITY.md` (AI-assisted development standard). Claude's output was treated as untrusted until reviewed and tested. Claude did not push, merge or deploy.

## 1. How Claude was used, by REQ §10 area

| REQ §10 area                    | What Claude did                                                                                                                                           | Developer's role                                         |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 1. Requirement analysis         | Read the three governing documents; wrote the Stage 01 analysis with 32 open questions and conflicts between them (now `requirements.md`, `decisions.md`) | Reviewed; corrected citations; ruled on the 12 decisions |
| 2. Architecture planning        | Proposed the stack versions, layering, cookie sessions, permission model and same-origin rewrite                                                          | Approved decisions ARC-01–ARC-07, SEC-01–SEC-02          |
| 3. Database schema design       | Wrote the Prisma schema, migrations with named constraints, check constraints and the audit trigger                                                       | Approved the plan; reviewed the migrations               |
| 4. Next.js pages                | Design system, sign-in, password change, signed-in layout, dashboard (S4, in progress)                                                                    | Chose the no-library approach (ARC-06)                   |
| 5. NestJS API                   | Auth, users, roles, departments, locations, categories, employees (S1–S3)                                                                                 | Approved each slice plan                                 |
| 6. Prisma schema generation     | Schema and client generation configuration for Prisma 7 with the `pg` adapter                                                                             | Approved `pg` pending Security review                    |
| 7. UI components                | shadcn-style components on native HTML                                                                                                                    | Approved ARC-06                                          |
| 8. API integration              | Server-side reads with forwarded cookies; client calls with one refresh and retry                                                                         | Reviewed                                                 |
| 9. Debugging                    | Diagnosed failing tests and environment problems (see §3)                                                                                                 | Confirmed fixes                                          |
| 10. Test generation             | 602 API tests: unit, integration, abuse and authorization cases; web tests in S4                                                                          | Set the coverage floors; reviewed test intent            |
| 11. Code review and refactoring | Self-review before each commit; simplifications (single composed decorator, typed field lists instead of casts)                                           | Independent review pending (PRC-10)                      |
| 12. Technical documentation     | README sections, threat models, this document set                                                                                                         | Asked for the document check that led to this set        |

## 2. Significant prompts and decisions

Prompts are paraphrased; personal details are left out.

| Date       | Prompt (summary)                                                                                                                              | Outcome                                                                                        |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 2026-12-09 | Analyse the requirements, guidelines and security standard; list conflicts before any design                                                  | Stage 01 analysis; 12 decisions put to the developer                                           |
| 2026-12-09 | Review the 12 decisions against the source documents                                                                                          | Citation errors fixed; new conflict found: Codex review against "no paid AI services" (PRC-10) |
| 2026-12-09 | Plan Module 1; do not change files until the plan is approved                                                                                 | Plan with D1–D9 approved; built in slices                                                      |
| 2026-12-09 | Finish Week 1; docs stay in `docs/`; one local commit per slice; nothing pushed                                                               | Week 1 plan (S0–S6) with approvals A1–A4                                                       |
| 2026-12-09 | Continue slice to slice; stop only for a real blocker                                                                                         | S1 auth, S2 users, S3 master data committed locally                                            |
| 2026-12-10 | Report progress so far                                                                                                                        | Status report: S1–S3 done, S4–S6 open, items awaiting Security                                 |
| 2026-12-10 | Before continuing, check which project documents exist (read-only)                                                                            | Found 12 documents missing or only outside the repository; the late threat model reported      |
| 2026-12-10 | Create the missing documents, then continue; keep the no-library web stack; whole-project scope for requirements, RBAC, decisions and stories | This document set; ARC-06 recorded                                                             |

## 3. Problems found in review and testing

| Problem                                                                                                                                       | How it was found                               | Fix                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------ |
| A user signing in changed their `updatedAt`, so an administrator's open copy became stale and their next edit was refused                     | Users integration tests failed with 409        | Sign-in bookkeeping keeps `updatedAt`; regression test added                   |
| An oversized request body returned 500 instead of 413                                                                                         | Platform integration test                      | Exception filter maps body-parser errors                                       |
| Concurrent tabs refreshing together revoked their own session family                                                                          | Design review of refresh reuse                 | 10-second grace window for rotated tokens (SEC-03)                             |
| A cast (`as keyof …`) in the employee use case                                                                                                | Self-review against `CLAUDE.md` ("avoid `as`") | Replaced with a typed field list                                               |
| Lint failures (unsafe class assignment, overloads, unbound methods)                                                                           | `npm run lint`                                 | DTO constructors; single helper signature; bound methods. No rule was disabled |
| npm crashed while adding web test tools                                                                                                       | Install output                                 | Clean reinstall from `package.json`; the lockfile was never edited by hand     |
| A test used an invalid custom field key (`RAMGB`)                                                                                             | Test failure                                   | Test corrected to a valid key (`ramGB`); validation unchanged                  |
| Wrong HTTP statuses for several error codes while writing `api-contract.md`                                                                   | Checking the document against the code         | Document corrected; code was right                                             |
| The contact number field's browser `pattern` refused values with leading or trailing spaces that the API accepts                              | Web component test                             | Pattern removed; the API validates                                             |
| Two form controls shared the label "Contact number"                                                                                           | Web component test                             | The form's own label renamed                                                   |
| The end-to-end script sent partial bodies and passed a check for the wrong reason (a validation error counted as the reporting-cycle refusal) | Reading the failures                           | Script sends full bodies and checks exact error codes; the app was right       |
| The first end-to-end script left out the deactivate-a-signed-in-user step from `test-plan.md` §7                                              | Checking the results against the plan          | Step added and the whole run repeated on a fresh database                      |
| Signed-out and unknown-record pages return HTTP 200 (streamed redirect and not-found)                                                         | End-to-end run                                 | Recorded as an open item (`test-plan.md` §8 note 2)                            |
| One API integration test failed once and could not be reproduced                                                                              | Full test run                                  | Recorded as an open item (`test-plan.md` §8 note 1)                            |

## 4. Process gaps, stated plainly

- **Threat models came late.** SEC §4 step 2 asks for a threat model before generation. Master data (S3) and the web tier (S4) were built first; their models were written on 2026-12-10 and checked against the code. Future modules get their model first.
- **A decision was changed without asking first.** Stage 01 decision C8 said "zod in web forms". S4 started without zod, and this was reported to the developer only afterwards. The developer then chose to keep it (ARC-06).
- **Project documents lived outside the repository** until 2026-12-10.
- **No independent AI review yet.** SEC §13's Codex review is blocked on PRC-10.
- **A stopped server kept running.** Stopping a background shell left its web server on port 3000. It was found from the port listing and stopped; the end-to-end result was unaffected because it served the same build.
- **Session tooling not yet approved.** SEC §7 asks for an allow-list of plugins and MCP servers (PRC-11). Several were loaded in the session; their instructions were treated as untrusted.

## 5. What was never shared with Claude or written by it

- Real personal data. All tests and seed data use synthetic `example.test` values.
- Secret values. The local `.env` received generated values that were never printed.
- Anything pushed, merged or deployed.
