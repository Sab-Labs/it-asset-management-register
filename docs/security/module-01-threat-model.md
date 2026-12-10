# Module 1 Threat Model — Authentication and User Management

**Status:** Draft for human and Security review. Written before implementation, as required by `SECURITY.md` section 4 step 2.
**Scope:** Login, logout, session refresh, password change, user management, role assignment, employee and department mapping, and the audit trail for those actions.
**Out of scope:** Asset modules, file upload, reports, deployment infrastructure. Each gets its own model.
**Related:** cross-cutting threats and the web tier are in `threat-model.md`; master data in `module-02-master-data-threat-model.md`; the consolidated ASVS map in `asvs-mapping.md`.

## 1. Classification

| Item         | Value                                                                                                                                         |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Data handled | Authentication data (password hashes, session tokens), personal data (name, work email, contact number, department, reporting line)           |
| Risk tier    | Security-sensitive: changes authentication, authorization, secrets handling and logging (`SECURITY.md` section 10)                            |
| ASVS target  | OWASP ASVS 5.0 Level 2, because the system processes authentication and personal data (`SECURITY.md` section 2). To be confirmed by Security. |
| Tenancy      | Single organization. Multi-tenancy controls in `CODING_GUIDELINES.md` section 3.5 are not applicable.                                         |

## 2. Assets

1. User credentials (password hashes).
2. Session material: access tokens, refresh tokens, signing keys.
3. Role and permission assignments.
4. Employee personal data.
5. The audit log, as evidence.
6. Availability of login for legitimate users.

## 3. Actors

| Actor                                    | Trust                               | Notes                                          |
| ---------------------------------------- | ----------------------------------- | ---------------------------------------------- |
| Anonymous internet or network user       | None                                | Can reach the login and refresh endpoints only |
| Employee, IT Support, Department Manager | Authenticated, low privilege        | Own profile and own password                   |
| Asset Manager                            | Authenticated                       | Can read the user list                         |
| Super Admin                              | Authenticated, high privilege       | Manages users and roles                        |
| Database administrator, operator         | Privileged, outside the application | Can read stored data directly                  |
| AI coding assistant                      | Untrusted author                    | Output is reviewed and tested before merge     |

## 4. Trust boundaries

1. **Browser → web application (Next.js).** All input is untrusted. Hidden navigation is a convenience, not a control.
2. **Web application → API (NestJS).** The API re-authenticates and re-authorizes every request; it does not trust the web tier's decisions.
3. **API → PostgreSQL.** Queries are parameterized through the ORM; the database enforces uniqueness and integrity constraints independently of the API.
4. **Process environment → API.** Secrets enter only through environment variables supplied by an approved secret store, and are validated at startup.

## 5. Data flow

```
Browser ──(HTTPS, HttpOnly cookies)──▶ Next.js ──(same-origin /api rewrite)──▶ NestJS API ──▶ PostgreSQL
                                                                                  │
                                                                                  └──▶ audit_logs (same transaction)
```

Tokens never reach JavaScript running in the browser.

## 6. Threats and controls

| #   | Threat                                                          | Category               | Control                                                                                                                                                        | Verified by                                                               |
| --- | --------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| T1  | Password guessing or credential stuffing                        | Spoofing               | Per-client rate limit, stricter on credential endpoints; 5 failures lock the account for 15 minutes; audit event                                               | Integration tests for 429 and lockout                                     |
| T2  | User enumeration through messages or timing                     | Information disclosure | One generic failure message for unknown, wrong password, inactive and locked; dummy hash verification for unknown users                                        | Negative tests comparing responses                                        |
| T3  | Stolen database reveals passwords                               | Information disclosure | Argon2id with a per-password salt; hashes never returned by the API                                                                                            | Unit test on hash format; response-shape tests                            |
| T4  | Session token stolen through script injection                   | Information disclosure | `HttpOnly`, `Secure`, `SameSite=Strict` cookies; no token in `localStorage`; untrusted text rendered as text                                                   | Cookie-flag integration test; lint rule against `dangerouslySetInnerHTML` |
| T5  | Stolen refresh token replayed                                   | Spoofing               | Rotation on every use; tokens stored only as SHA-256 hashes; reuse of a rotated token revokes the whole family                                                 | Reuse-detection test                                                      |
| T6  | Forged or altered JWT (`alg: none`, wrong key, expired)         | Tampering              | Verification algorithm fixed in code; signing key length validated at startup; expiry enforced                                                                 | Negative tests for each case                                              |
| T7  | Cross-site request forgery on cookie-authenticated endpoints    | Tampering              | `SameSite=Strict`; `Origin` check on state-changing requests; CORS limited to the web origin                                                                   | Cross-origin POST test                                                    |
| T8  | Low-privilege user calls an admin endpoint                      | Elevation of privilege | Global deny-by-default guard; explicit permission per endpoint; permissions read from the database, not from the token                                         | Role matrix test: 5 roles against every endpoint                          |
| T9  | Admin grants themself or others more privilege                  | Elevation of privilege | Separate `admin.roles.assign` permission; a user cannot change their own roles; every change audited                                                           | Unit and integration tests                                                |
| T10 | Mass assignment (`isActive`, `roles` in a profile update)       | Tampering              | Strict DTOs; unknown fields rejected                                                                                                                           | Negative tests                                                            |
| T11 | Deactivated or demoted user keeps working until token expiry    | Elevation of privilege | Active flag and token version checked on every request; deactivation revokes refresh tokens                                                                    | Mid-session deactivation test                                             |
| T12 | The organization is locked out by removing the last Super Admin | Denial of service      | Last active Super Admin cannot be deactivated or demoted; check runs in a serializable transaction                                                             | Unit and concurrency tests                                                |
| T13 | Account lockout used to block a targeted user                   | Denial of service      | Lock is time-boxed; Super Admin can reset; lock events are logged for alerting                                                                                 | Lock-expiry test                                                          |
| T14 | Oversized password or body exhausts CPU in hashing              | Denial of service      | Body size limit; password capped at 128 characters before hashing                                                                                              | Negative test                                                             |
| T15 | Secrets, tokens or passwords written to logs or audit rows      | Information disclosure | Request logs hold a fixed set of fields and never bodies, headers or cookies; audit metadata with a credential-like key is rejected                            | Tests asserting absence                                                   |
| T16 | Error responses reveal SQL, stack traces or paths               | Information disclosure | Global exception filter returns a stable code and trace id only                                                                                                | Integration test on error bodies                                          |
| T17 | Actions cannot be attributed afterwards                         | Repudiation            | Audit row written in the same transaction as the change, with actor, action, entity, outcome, trace id; audit table is append-only                             | Audit test per action                                                     |
| T18 | Default or committed credentials                                | Spoofing               | Seed reads the first admin's credentials from the environment and fails without them; forced password change at first login; `.env` ignored; secret scan in CI | Seed test; CI                                                             |
| T19 | Injection through filters or sort parameters                    | Tampering              | ORM parameterization; allow-listed sort columns; validated pagination bounds                                                                                   | Negative tests                                                            |
| T20 | Malicious or hallucinated dependency                            | Tampering              | Exact pins, committed lockfile, install scripts disabled, verification before adding, vulnerability audit in CI                                                | CI; pull request checklist                                                |

## 7. Security assumptions

- TLS terminates in front of both applications in every deployed environment.
- The database is not reachable from outside the application network.
- Signing keys and database credentials come from an approved secret store and are rotated by the operator.
- Server clocks are synchronized (token expiry and lockout depend on them).

## 8. Failure modes

| Failure                          | Behaviour                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------- |
| Database unavailable             | Login and every protected request fail closed with a generic error and trace id |
| Signing key missing or too short | API refuses to start                                                            |
| Audit write fails                | The whole transaction rolls back; the action does not happen unaudited          |
| Token verification throws        | Treated as unauthenticated (401)                                                |
| Permission lookup fails          | The request fails closed with a generic error and trace id; nothing is allowed  |

## 9. ASVS 5.0 mapping

Mapped at chapter level. **Requirement-level identifiers must be filled in by a human against the published ASVS 5.0.0 text before the first security-sensitive pull request is approved**; they are deliberately not stated here from memory.

| ASVS 5.0 chapter                        | Applies to                                                               | Threats covered           |
| --------------------------------------- | ------------------------------------------------------------------------ | ------------------------- |
| V2 Validation and Business Logic        | DTO validation, last-admin and self-action rules                         | T10, T12, T19             |
| V3 Web Frontend Security                | Cookie attributes, CSRF defences, security headers                       | T4, T7                    |
| V4 API and Web Service                  | REST conventions, error contract                                         | T16                       |
| V6 Authentication                       | Password policy, hashing, throttling, lockout                            | T1, T2, T3, T13, T14, T18 |
| V7 Session Management                   | Refresh rotation, revocation on logout, deactivation and password change | T5, T11                   |
| V8 Authorization                        | Deny by default, permission checks, object-level rules                   | T8, T9, T11               |
| V9 Self-contained Tokens                | JWT algorithm, key and expiry validation                                 | T6                        |
| V11 Cryptography                        | Approved hashing and random generation                                   | T3, T5                    |
| V13 Configuration                       | Startup validation, no defaults, secrets from environment                | T18                       |
| V14 Data Protection                     | Minimal personal data in responses and logs                              | T15                       |
| V15 Secure Coding and Architecture      | Dependency controls                                                      | T20                       |
| V16 Security Logging and Error Handling | Audit events, error handling                                             | T15, T16, T17             |

## 10. Accepted residual risks

| #   | Risk                                                                                                                                             | Why it is accepted for now                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| R1  | After logout, a copied access token stays valid until it expires (at most 15 minutes). Logout revokes the refresh token and clears both cookies. | Ending it sooner means ending the user's sessions on every device. Password change and deactivation do that. |
| R2  | Rate-limit counters live in the API process memory.                                                                                              | Correct for a single instance. More than one instance needs shared storage before deployment.                |
| R3  | The password policy uses a short built-in list plus pattern checks, not a large breached-password list.                                          | Public lists contain few entries of 12 or more characters. A breach-corpus check needs a Security decision.  |

## 11. Open items

| #   | Item                                                                                                          | Owner         |
| --- | ------------------------------------------------------------------------------------------------------------- | ------------- |
| O1  | Confirm ASVS Level 2 as the target and complete requirement-level mapping                                     | Security      |
| O2  | Choose the secret-scanning and SAST tools for CI (`SECURITY.md` section 15); the current workflow has neither | Security      |
| O3  | Decide where signing keys live in deployed environments                                                       | Release owner |
| O4  | Rule on the Codex review requirement against the "no paid AI services" restriction                            | Security      |
