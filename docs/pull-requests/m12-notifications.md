# PR package — M12 Notifications

Branch `feature/notifications`, stacked on `feature/asset-depreciation` (`e1aa178`). Two commits: API, then web.

## Purpose and scope

In-app notifications for the eight events of REQ Module 13, and the warranty and AMC expiry alerts (US-60; BR-15, BR-27, BR-40). Decisions FUN-23, NOT-1 to NOT-4.

Out of scope: email or other channels (NOT-1), the dashboard and reports (Week 4).

## Acceptance criteria

- Event notifications (NOT-2) are written in the same transaction as the event and its audit row, so a refused or rolled-back event leaves none:
  - allocation created: the assignee;
  - return processed: the returning employee;
  - transfer requested: the current holder and, for an employee transfer, the receiver;
  - maintenance request raised and completed: the asset's holder and the person who raised it;
  - retirement: no employee (a held asset cannot be retired).

  Every active Asset Manager and every active Department Manager of an affected employee's department are told too. Each recipient gets one row; the person who acted gets none; inactive users get none.

- Expiry alerts (NOT-3): for each non-retired asset's warranty and latest AMC contract ending within the reminder window, one notification per active Asset Manager for the reminder interval reached (90, 60, 30 or 0 days by default, from the settings). A rerun adds nothing; a renewed end date alerts again. The job runs inside the API at 06:00 in the organization time zone, and at start-up if that hour has passed, checking every 15 minutes. `NOTIFICATION_JOB_ENABLED=false` switches it off (tests).
- Text (NOT-4): fixed titles and messages with the asset tag and name only; no employee names, issue text, reasons, notes or costs.
- API, all with `notifications.read` (every role) and the caller's own rows only:
  - `GET /api/v1/notifications` (newest first, `status` all, unread or read, paged);
  - `GET /api/v1/notifications/unread-count`;
  - `PATCH /api/v1/notifications/:notificationId/read` (another user's or an unknown id → 404; repeating keeps the first read time);
  - `PATCH /api/v1/notifications/read-all`.

  Reading and marking read are not audited.

- Web:
  - a Notifications link in the navigation with an unread badge (none at 0, or when the count cannot be read); its accessible name is "Notifications (N unread)";
  - `/notifications` with an All, Unread or Read filter, paging, a link to each record, and Mark read and Mark all read.

**Deviation from the approved plan:** the plan said "a bell in the top bar". The count is a badge on the Notifications link instead. The navigation is the top bar on small screens and the sidebar on wide ones, and no icon set is installed (no new dependency).

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** medium. **Security-sensitive:**
  - a new permission, `notifications.read`, granted to all five roles;
  - a new configuration switch, `NOTIFICATION_JOB_ENABLED` (default on), validated at start-up;
  - a scheduled job inside the API;
  - writes added to the allocation, return, transfer, maintenance and retirement transactions.
- **Threat model:** T127–T132 in [module-04-lifecycle-threat-model.md](../security/module-04-lifecycle-threat-model.md). **ASVS:** the three M12 rows in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids are still for Security (SEC-10).
- **Object-level access:** every query filters by the caller's user id from the session, never from the request. Another user's notification answers 404, so its existence is not confirmed.
- **No duplicate floods:** the expiry key is unique per recipient in the database (`uq_notifications_recipient_dedupe_key`), and rows are inserted with "skip duplicates", so a second run or a second API instance adds nothing.
- **Raw SQL:** one parameterised query (`latestContractsEnding`, `DISTINCT ON` to find each asset's latest contract). Dates are bound parameters.
- **Logging:** the job logs `notifications.expiry_job` (date and count) and `notifications.expiry_job_failed` (error class only); no names or text.

## Database

Migration `20261215120000_add_notifications`:

- enum `notification_type`;
- table `notifications` with checks `ck_notifications_text`, `ck_notifications_entity` and `ck_notifications_read_at`;
- unique `uq_notifications_recipient_dedupe_key`;
- foreign keys to `users` and `assets`;
- indexes on recipient and creation time, recipient and read time, and asset.

Recovery: drop the table and the enum; nothing else refers to them. The events and audit rows stay.

## Dependencies

None added.

## Evidence (2026-12-15, local)

| Layer                             | Command                                                                      | Result                                                                                                           |
| --------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Format, lint, typecheck, build    | `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run build` | Clean                                                                                                            |
| 1–4 Database, unit, API, security | `npm run test:coverage --workspace @it-asset-management/api`                 | 1,650 / 1,650; 99.4% lines, 96.3% branches; `src/notifications` 100% lines, 94.5% branches against its 90% floor |
| 5 Frontend                        | `npx vitest run --coverage` (apps/web)                                       | 565 / 565; 99.1% lines, 95.7% branches                                                                           |
| 6 End-to-end                      | `npm run e2e` (developer consent for the throwaway-database reset)           | 257 / 257, first run; reading and marking notifications leave no audit rows                                      |
| 7 Regression                      | the same runs                                                                | Every earlier test and end-to-end check passes                                                                   |
| CI scripts                        | `node --test scripts/ci/instruction-files.test.mjs`                          | 24 / 24                                                                                                          |
| Production audit                  | `npm audit --omit=dev`                                                       | 0 vulnerabilities                                                                                                |

Failures found and fixed during the module, none in the shipped notification logic:

- A rename in the new integration test also changed the role name `it_support` to one that does not exist, so the technician had no permissions (403, and a 400 on assigning them). Fixed in the test.
- The first coverage measure put `src/notifications` at 86% branches. One branch that could never run (an asset vanishing inside its own event's transaction) was removed, and tests were added for an employee with no user account or department, a notification with no linked record, and the job's time-zone lookup. The floor was not lowered.
- The unread badge's spoken label lost its leading space, so it read "Notifications3unread". The link now carries an `aria-label`, "Notifications (N unread)", and the visible count is hidden from screen readers.
- A first web test run hung with no output and was stopped; the rerun, with output written to a log, passed.

## Existing tests and code changed

- `role-definitions.spec.ts`, `users.integration.spec.ts`, `seed-database.integration.spec.ts`: the pinned grants include `notifications.read`. No check was removed.
- `app-config.ts` and its spec: the new `NOTIFICATION_JOB_ENABLED` switch; the test app turns it off.
- `manage-assignment`, `manage-return`, `manage-transfer`, `manage-maintenance`, `manage-retirement` use cases: one `notify` call each, after the audit row and inside the same transaction. Their unit specs pass a stand-in notification service; the notifications have their own tests.
- Web:
  - `AppShell` links take an optional `badge`;
  - the signed-in layout reads the unread count for holders of `notifications.read`;
  - the navigation gained Notifications.
- `scripts/e2e`: the notifications scenario after depreciation; `/notifications` in the page-status list; an audit check that reading and marking notifications leave no audit rows.

## Self-review (CG §13.2)

Validation before authorization before action; own-row checks in the repository query (404 otherwise); stable error codes; synthetic `example.test` data only; event notifications in the event's transaction; strict TypeScript with no `any`, non-null `!` or `@ts-ignore`, and no `as` outside `as const` and test fakes; DTO classes with unknown fields refused; responses mapped to DTOs; Tailwind only in the design system; no secrets or personal data in code, tests or logs.

## Open items (people, not code)

Codex review (PRC-10); reviewers and `CODEOWNERS` (PRC-12); secret scanning and SAST (PRC-13); ASVS level (SEC-10); deployment target, and where the job's failure log should alert (SEC-11); the upload scanner (SEC-12).
