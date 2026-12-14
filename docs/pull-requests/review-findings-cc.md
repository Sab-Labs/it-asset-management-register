# PR package — Review findings CC-01 to CC-09

Branch `fix/review-findings`, stacked on `chore/playwright` (`693e53f`). One commit per finding, plus this documentation commit.

## Purpose and scope

Fixes the nine findings that could be acted on with the approved stack, in their given priority. No new dependency, no migration, no change to permissions or role grants. M8 (warranty and AMC) is paused until this is reviewed.

| Priority | ID    | Finding                                                                                  | Commit               | Regression evidence                                                                                                                                                          |
| -------- | ----- | ---------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1        | CC-02 | Two edits of the same master-data or user version could both succeed                     | `0df84f0`            | Race tests with 6 concurrent editors per resource (`master-data.integration.spec.ts`, `users.integration.spec.ts`); `write-conflict.spec.ts`                                 |
| 2        | CC-01 | With approval on, allocations and transfers could wait for an approver who did not exist | `3b8317a`            | `eligible approvers (CC-01)` blocks in the assignments and transfers integration specs                                                                                       |
| 3        | CC-03 | Database outages and timeouts answered 500; web requests had no time limit               | `9151604`            | Filter mapping tests, `database-pool.spec.ts`, `database-pool.integration.spec.ts` (session limits and SQLSTATE 57014), web `api-error`, `server-api` and `client-api` tests |
| 4        | CC-04 | Regression tests for the confirmed defects                                               | in each commit       | Each fix starts from a test that failed before it (column to the right)                                                                                                      |
| 5        | CC-08 | Downloads audited as SUCCESS before the bytes were read; refusals not audited            | `43ea7a1`            | Three cases in `asset-documents.integration.spec.ts`                                                                                                                         |
| 6        | CC-05 | Web coverage left out every page and the design system                                   | `e628485`, `1339ac5` | Coverage over all of `src` with 80/70 and 90/90 for `src/lib`                                                                                                                |
| 7        | CC-07 | No readiness check or monitoring signals                                                 | `420da8c`            | `check-readiness.use-case.spec.ts`, `health.integration.spec.ts`, `request-context.middleware.spec.ts`                                                                       |
| 8        | CC-06 | Loading behaviour must not bring back streamed 200s for missing records                  | this commit          | `scripts/e2e/page-status.mjs`: 19 pages 200, 9 record routes 404 for unknown and malformed ids                                                                               |
| 9        | CC-09 | Supporting documentation out of step                                                     | this commit          | `test-plan.md` §3, `decisions.md` ALC-3, `api-contract.md`, `architecture.md` §8, `claude-code-usage.md` §3                                                                  |

## Changed behaviour a reviewer should know

- **CC-02:** a stale edit now always answers `409 STALE_UPDATE`, including under serializable write conflicts that used to answer `409 CONFLICT`.
- **CC-01:** `409 NO_APPROVER` also when the department has no active user holding the approve permission other than the recipient.
- **CC-03:** new responses `503 SERVICE_UNAVAILABLE` and `503 TIMEOUT`. Pool limits: 5 s connect, 15 s statement, 20 s driver query, 30 s idle in a transaction. Web limits: 10 s server, 15 s browser, 120 s upload.
- **CC-08:** the quarantined-download test previously asserted no audit row; it now asserts a FAILURE row. Refused downloads on a visible asset add `asset.document.download` FAILURE rows with a `reason`.
- **CC-07:** new public endpoint `GET /api/v1/health/ready` (rate-limited like every route; replies name nothing about the failing dependency). Request log lines of 2 s or more are warnings with `slow: true`; `request.aborted` is new.
- **CC-06:** no source change was needed: there is no `loading.tsx` or `Suspense` boundary, and loading feedback comes from the link pending mark and form button states. The end-to-end check now guards every page.

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. For CC-05 Claude wrote the page harness and the department pilot, and three Claude subagents wrote the other page tests; Claude checked all of them (prettier, eslint, tsc, vitest, a scan for banned patterns, and reading samples). A human review is still required (SEC §3).

## Risk and security

- **Risk class:** medium. **Security-sensitive:** error handling (CC-03), audit logging (CC-08), logging and a new public endpoint (CC-07), approval checks (CC-01), concurrency control (CC-02).
- No new permission, grant, dependency, migration or environment variable.
- Error bodies stay `code`, `message`, `traceId`; no stack, SQL, host or path (tests assert this for the new 503s and `NOT_READY`).

## Test and scan evidence (2026-12-14)

| Check                                          | Result                                                                             |
| ---------------------------------------------- | ---------------------------------------------------------------------------------- |
| Format, lint, typecheck, build                 | Clean                                                                              |
| API (`npm run test:coverage`, from `apps/api`) | 56 suites, 1,331 / 1,331; 99.4% statements, 96.2% branches; every folder floor met |
| Web (`vitest run --coverage`, all of `src`)    | 88 files, 463 / 463; 99.0% lines, 95.2% branches; `src/lib` 100 / 100              |
| End to end (`npm run e2e`)                     | 214 / 214, including 37 page-status checks                                         |
| `npm audit --omit=dev`                         | 0 vulnerabilities                                                                  |

## Open items (human)

Codex review (PRC-10), reviewers and `CODEOWNERS` (PRC-12), secret scanning and SAST (PRC-13), ASVS level (SEC-10), deployment target and alert thresholds (SEC-11), upload scanner (SEC-12).
