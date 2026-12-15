# System Threat Model

**Status:** Draft for human and Security review.
**Scope:** The whole application as built in Week 1: browser, web app, API, database. The cross-cutting threats are here; feature threats are in the module models listed in §9.
**Required by:** `SECURITY.md` §4 step 2 and §11 (assets, actors, trust boundaries, abuse cases, assumptions, failure modes).

**Process note.** SEC §4 asks for the threat model to be updated _before_ code is generated. The master-data API (S3) and the web tier (S4) were built before this file and the Module 2 model existed. Both were written afterwards, on 2026-12-10, and checked against the implementation. The gap is recorded in `docs/claude-code-usage.md`. Future modules get their model first.

## 1. Classification

| Item           | Value                                                                                                                                                                |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data           | Authentication data (password hashes, session tokens); personal data (name, work email, contact number, department, reporting line); later, asset and financial data |
| Classification | Confidential, pending Security and Privacy classification (FUN-26)                                                                                                   |
| ASVS target    | 5.0 Level 2, proposed; Security to confirm (SEC-10)                                                                                                                  |
| Tenancy        | Single organization (ARC-03)                                                                                                                                         |
| Exposure       | Intended to be internet-facing once deployed; deployment is undecided (SEC-11)                                                                                       |

## 2. Assets

1. Credentials and session material: password hashes, access and refresh tokens, the JWT signing key.
2. Role and permission assignments.
3. Employee personal data.
4. The audit log, as evidence.
5. Asset register data (from Week 2), including purchase costs.
6. Availability of the register.
7. The source repository and build pipeline (supply chain).

## 3. Actors

| Actor                               | Trust                         | Can reach                                                                              |
| ----------------------------------- | ----------------------------- | -------------------------------------------------------------------------------------- |
| Anonymous network user              | None                          | Web pages (login only renders), `/api/v1/auth/login`, `/refresh`, `/logout`, `/health` |
| Signed-in user (any of five roles)  | Authenticated, per permission | What `rbac-matrix.md` grants                                                           |
| Super Admin                         | High privilege                | All Week 1 administration                                                              |
| Malicious website visited by a user | None                          | The user's browser; tries cross-site requests                                          |
| Operator, database administrator    | Privileged, outside the app   | Servers, database, secrets                                                             |
| Dependency authors                  | Untrusted                     | Code that runs in build and at runtime                                                 |
| AI coding assistant                 | Untrusted author              | Proposes code; humans review before merge (SEC §3)                                     |

## 4. Trust boundaries

```mermaid
flowchart LR
    B["Browser<br/>(untrusted input)"] -- "TB1: HTTPS" --> W["Next.js web server"]
    W -- "TB2: HTTP, cookies forwarded" --> A["NestJS API<br/>(enforces everything)"]
    B -- "TB1 → TB2 via /api rewrite" --> A
    A -- "TB3: SQL over TLS (deployed)" --> D[("PostgreSQL")]
    E["Environment / secret store"] -- "TB4" --> A
    R["npm registry"] -- "TB5: install" --> CI["Build and CI"]
```

| Boundary              | What crosses                                                        | Rule                                                                                                 |
| --------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| TB1 Browser → web     | Page requests, form input, query strings                            | All input untrusted. The web server makes no security decisions; hidden navigation is a convenience. |
| TB2 Web → API         | Proxied browser calls; server-side reads with the browser's cookies | The API authenticates and authorizes every request itself.                                           |
| TB3 API → database    | Parameterized queries through Prisma                                | Constraints and the audit trigger enforce integrity independently of the API.                        |
| TB4 Environment → API | Secrets and settings                                                | Validated at startup; the API refuses to start on a bad value.                                       |
| TB5 Registry → build  | Dependencies                                                        | Exact pins, committed lockfile, install scripts off, verification before adding (DEP-01).            |

## 5. Web-tier data flows (Week 1)

| Flow                     | Detail                                                                                                                                                |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser → `/api/*` → API | Next.js rewrite to `API_INTERNAL_URL`. The browser's `Origin` and cookies pass through; the API's origin check and guards apply as for a direct call. |
| Server component → API   | `serverGet` forwards only the incoming `cookie` header, with `cache: 'no-store'` so no user's data is cached for another.                             |
| Session refresh          | Only the browser holds the refresh cookie (path `/api/v1/auth`). `SessionRefresher` tries once per 10 seconds, then sends the user to sign-in.        |
| Return after sign-in     | `?next=` is followed only for paths starting with a single `/` and without backslashes (`safeReturnPath`).                                            |
| Errors                   | The error boundary shows a reference id only; API errors are mapped by code to fixed text.                                                            |

## 6. Cross-cutting threats

Module-specific threats are in the module models. Ids continue from Module 1 (T1–T20) and Module 2 (T21–T30).

| #   | Threat                                                      | STRIDE                 | Control                                                                                                                             | Verified by                                  |
| --- | ----------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| T31 | Open redirect after sign-in (`?next=//evil.example`)        | Spoofing               | `safeReturnPath` allows only same-site relative paths                                                                               | `apps/web/src/lib/navigation.test.ts`        |
| T32 | Cross-site scripting through data shown in pages            | Tampering              | React escapes text; `react/no-danger` lint rule forbids `dangerouslySetInnerHTML`; API content security policy `default-src 'none'` | Lint; code review                            |
| T33 | Clickjacking                                                | Tampering              | `X-Frame-Options: DENY` on the web app; `frame-ancestors 'none'` on the API                                                         | `platform.integration.spec.ts` (API headers) |
| T34 | Cached personal data served to another user                 | Information disclosure | Server reads use `cache: 'no-store'`; pages that read the session are rendered per request                                          | Code review                                  |
| T35 | The web server used to reach other internal services (SSRF) | Elevation of privilege | The API base URL comes only from configuration; paths are built from fixed strings and encoded ids, never from user-supplied URLs   | Code review                                  |
| T36 | Refresh loop or a stuck session hides a security failure    | Denial of service      | One refresh attempt per 10 seconds, then sign-in                                                                                    | Web unit tests (S4)                          |
| T37 | Internal error details shown in the browser                 | Information disclosure | Error boundary shows the digest only; `describeError` uses fixed messages and adds the trace id only for 5xx                        | `apps/web/src/lib/api-error.test.ts`         |
| T38 | Compromised or hallucinated dependency in the web app       | Tampering              | No runtime UI or form libraries (ARC-06); test tools are development-only; pins and lockfile                                        | `npm audit --omit=dev`                       |
| T39 | Secrets committed to the repository                         | Information disclosure | `.env` git-ignored; `.env.example` holds names only; synthetic test values. **No secret scanner in CI yet** (PRC-13)                | Manual review until a scanner is added       |

## 7. Security assumptions

- TLS terminates in front of both applications in every deployed environment, and `COOKIE_SECURE` is true there.
- The API is reachable only through the web app's origin and the internal network; its port is not published separately.
- The database is not reachable from outside the application network.
- Secrets come from an approved store (SEC-11) and are rotated by the operator.
- Server clocks are synchronized.

## 8. Failure modes

| Failure                             | Behaviour                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| API unreachable from the web server | Pages show the error boundary with a reference id; sign-in shows "service unreachable" |
| API unreachable from the browser    | Forms show "service could not be reached"; sign-out still leaves the app               |
| Database unavailable                | API fails closed with a generic error                                                  |
| Configuration invalid               | API refuses to start                                                                   |
| Audit write fails                   | The whole transaction rolls back                                                       |

## 9. Module models

| Model                                   | Scope                                                                                      | Status             |
| --------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------ |
| `module-01-threat-model.md`             | Authentication, sessions, users, roles, audit                                              | Draft, implemented |
| `module-02-master-data-threat-model.md` | Departments, locations, asset categories, employees                                        | Draft, implemented |
| `module-03-assets-threat-model.md`      | Settings, assets, documents, allocation, returns (Week 2)                                  | Draft, implemented |
| `module-04-lifecycle-threat-model.md`   | Transfers, warranty and AMC, maintenance, retirement, depreciation, notifications (Week 3) | Draft, implemented |
| `module-05-reporting-threat-model.md`   | Dashboard, reports and exports, audit-log screen (Week 4)                                  | Draft, before code |

ASVS mapping for all of them: `asvs-mapping.md`.

## 10. Open items

Same as Module 1 §11: ASVS level and requirement-level mapping (SEC-10), secret scanning and SAST in CI (PRC-13), key storage and deployment (SEC-11), Codex review ruling (PRC-10).
