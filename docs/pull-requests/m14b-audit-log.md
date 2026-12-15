# PR package — M14b Audit log viewer

Branch `feature/audit-log`, stacked on `feature/reports` (`b7de5d7`). Two commits: API, then web.

## Purpose and scope

The Super Admin audit log viewer (US-63, BR-43). Decisions AUD-1 to AUD-3.

Out of scope: exporting the audit log, and any change to how audit rows are written.

## Acceptance criteria

- A new permission `admin.audit.read`, granted to the Super Admin only (AUD-1). Like every `admin.` permission, the role test refuses it for any other role.
- `GET /audit-logs` lists entries newest first (ties broken by id), at most 100 a page. Filters, each optional and each narrowing:
  - `dateFrom` and `dateTo`: whole UTC days, inclusive; a start after the end is refused with 400 `INVALID_DATE_RANGE`;
  - `actor`: text in the actor's email, case-insensitive, at most 254 characters;
  - `action`: the action or its start (`asset.` matches `asset.create`);
  - `entityType` and `entityId`: exact;
  - `outcome`: `success` or `failure`.

  `action` and `entityType` accept only lower-case letters, digits, dots and underscores, at most 100. Unknown fields are refused.

- `GET /audit-logs/:auditLogId` returns one entry; unknown is 404 and a malformed id 400.
- Each entry has every stored field, the IP address and trace id included (AUD-2). The actor is joined as id and email only, and is null for system actions.
- There are no write routes: `PATCH`, `PUT` and `DELETE` answer 404 and change nothing. The table's append-only trigger still refuses direct `UPDATE` and `DELETE`.
- Reading is not audited (AUD-3), the same as the other views.
- Web:
  - an **Audit log** navigation link for `admin.audit.read`;
  - `/audit-log` with the filters, a table (time linking to the entry, actor or "System", action, target, outcome badge) and pagination that keeps the filters;
  - `/audit-log/[auditLogId]` with every field and the recorded details;
  - reversed dates are explained without calling the API; a filter the API refuses is explained instead of showing "not found"; other roles see "You do not have access to this page".

**Changes from the test-case list as first written:** AUD-D01 points to the existing append-only trigger test in `test/database-schema.integration.spec.ts`, rather than a new test.

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** medium. **Security-sensitive:**
  - a new permission and its grant (`permission-definitions.ts`, `role-definitions.ts`, pinned by `role-definitions.spec.ts`);
  - new input validation;
  - exposure of personal data (actor email, IP address) to the Super Admin, as decided in AUD-2.
- **Threat model:** T146–T150 in [module-05-reporting-threat-model.md](../security/module-05-reporting-threat-model.md). **ASVS:** the three M14b rows in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids await SEC-10.
- **Who may read (T146):** the whole controller requires `admin.audit.read`; every other role, a user with a pending password change and an anonymous caller are refused.
- **Tampering (T147):** read-only controller and repository; the database trigger remains the last line.
- **Filter injection (T148):** filters are validated and allow-listed, then passed to Prisma as parameters; no raw SQL.
- **Size (T149):** pages are at most 100 rows; there is no export.
- **Secrets (T150):** only the actor's id and email are selected; the response never holds a password hash, token version or refresh token. Metadata was already checked for secret-like keys when written.

## Database

No migration. The existing indexes on `created_at`, `(actor_id, created_at)` and `(entity_type, entity_id)` serve the filters.

## Dependencies

None added.

## Evidence (2026-12-15, local)

| Layer                             | Command                                                                      | Result                                                                                                     |
| --------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Format, lint, typecheck, build    | `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run build` | Clean                                                                                                      |
| 1–4 Database, unit, API, security | `npm run test:coverage --workspace @it-asset-management/api`                 | 1,762 / 1,762; 99.5% lines, 96.5% branches; `src/audit-logs` 100% lines and branches against its 90% floor |
| 5 Frontend                        | `npx vitest run --coverage` (apps/web)                                       | 607 / 607; 99.1% lines, 96.0% branches                                                                     |
| 6 End-to-end                      | `npm run e2e` (developer consent for the throwaway-database reset)           | 282 / 282 on the first run; reading the audit log wrote no audit row                                       |
| 7 Regression                      | the same runs                                                                | Every earlier test and end-to-end check passes                                                             |
| CI scripts                        | `node --test scripts/ci/instruction-files.test.mjs`                          | Pass                                                                                                       |
| Production audit                  | `npm audit --omit=dev`                                                       | 0 vulnerabilities                                                                                          |

Failures found and fixed during the module: none in the gate. While writing the list page, a filter the API refuses (400) would have shown the "not found" page; the page now explains it instead, with a test.

## Existing tests and code changed

- `auth/permission-definitions.ts`, `roles/role-definitions.ts`: the new permission and its Super Admin grant (security-sensitive).
- `roles/role-definitions.spec.ts`: `admin.audit.read` added to the admin-only list, so any other role holding it fails the test.
- `app.module.ts`: registers `AuditLogsModule`.
- `apps/api/package.json`: a 90% line and branch floor for `src/audit-logs/`.
- Web: `lib/navigation.ts` (the Audit log link, with a test), `lib/api-types.ts` (the entry type).
- `scripts/e2e`:
  - the audit log scenario after the reports;
  - `/reports` and `/audit-log` added to the page-status sweep, and `/audit-log` to its unknown and malformed id checks;
  - an audit check that reading wrote no row.

## Self-review (CG §13.2)

Permission checked before any read; filters validated and allow-listed; stable error codes; synthetic `example.test` data only; strict TypeScript with no `any`, non-null `!` or `@ts-ignore`; no `as` in production code apart from `as const`; no new dependency; no test, scanner or lint rule weakened.

## Open items (people, not code)

Codex review (PRC-10); reviewers and `CODEOWNERS` (PRC-12); secret scanning and SAST (PRC-13); ASVS level (SEC-10); deployment target (SEC-11); the upload scanner (SEC-12).
