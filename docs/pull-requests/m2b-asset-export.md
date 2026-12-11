# PR package — M2b Asset export

Branch `feature/asset-export`, stacked on `feature/asset-register` (`deb19b3`). Two commits: API, then web.

## Purpose and scope

A CSV export of the asset register (REQ Module 4 "export", BR-42, US-32; decision EXP-1). Super Admins and Asset Managers download the assets the list filters match, optionally choosing columns. Cells that a spreadsheet could run as a formula are neutralised, the export is capped at 5,000 rows, and each export is audited.

Out of scope: exporting the category extra fields (EXP-1), other formats, and scheduled or emailed exports.

## Acceptance criteria

- `GET /api/v1/assets/export` takes the list filters and sort (no paging) and an optional `columns` list from a fixed allow-list. Unknown or repeated columns, bad filters and unknown fields are `VALIDATION_FAILED`.
- The response is UTF-8 CSV with a byte-order mark and CRLF line ends, sent as an attachment, with `Cache-Control: no-store` and `nosniff`.
- A cell starting with `=`, `+`, `-`, `@`, tab or CR is prefixed with `'`; cells holding commas, quotes or line breaks are quoted per RFC 4180.
- More than 5,000 matching rows is refused with 409 `EXPORT_TOO_LARGE`; exactly 5,000 is allowed.
- Only Super Admin and Asset Manager may export; the read scope still applies.
- One `asset.export` audit row per export, with the row count, columns and filter names, never values. A refused export writes none.
- Web: the assets list shows "Export CSV" with the current filters to holders of `assets.export`, and explains instead when more than 5,000 assets match.

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** medium. Bulk data leaves the system. **Security-sensitive:** authorization (new permission `assets.export`, granted to Super Admin and Asset Manager) and validation (column allow-list).
- **Threat model:** T71–T74 in [module-03-assets-threat-model.md](../security/module-03-assets-threat-model.md). **ASVS:** §1a rows V1, V8 and V16 in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids are still for Security (SEC-10).
- **Authorization impact:** `role-definitions.spec.ts` pins `assets.export` to the two roles, and the pinned Asset Manager grant list in `users.integration.spec.ts` now includes it.
- **Scope:** the export uses the same scope as the list; a department-scoped caller (none today) would be forced to their department.
- **Bounded:** the repository asks for at most 5,001 rows, so an oversized export is detected without loading the whole table.

## Database

No schema change. The repository's list filter and sort were moved into shared helpers used by both the list and the export.

## Dependencies

None added.

## Evidence (2026-12-11, local)

| Layer                             | Command                                                      | Result                                                                            |
| --------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| Format, lint, typecheck           | `npm run format:check`, `npm run lint`, `npm run typecheck`  | clean                                                                             |
| Build                             | `npm run build`                                              | pass                                                                              |
| 1–4 Database, unit, API, security | `npm run test:coverage --workspace @it-asset-management/api` | 960 / 960                                                                         |
| 5 Frontend                        | `npm test` (web)                                             | 200 / 200                                                                         |
| CI scripts                        | `node --test scripts/ci/instruction-files.test.mjs`          | 24 / 24                                                                           |
| 6 E2E                             | `npm run e2e`                                                | 139 / 139, including the download, the refused Department Manager and the audit   |
| 7 Regression                      | all earlier suites and e2e checks in the runs above          | pass                                                                              |
| 8 Coverage                        | same as layers 1–4                                           | API 99.3% lines, 95.5% branches; `asset-csv.ts` and the export use case 100%/100% |
| Audit                             | `npm audit --omit=dev`                                       | 0 vulnerabilities                                                                 |

Test cases: [docs/test-cases/m2b-asset-export.md](../test-cases/m2b-asset-export.md). The tests were written first and run red.

## Failures found and fixed during the gate

1. Lint refused number values inside template strings in the new tests; they now use `String(...)`.
2. The byte-order mark ended up as an invisible character in the source, which lint refuses. It is now written as `String.fromCharCode(0xfeff)` in the code and as an escape in the tests.
3. A plain download link would show the raw JSON error when an export is too large, so the page now hides the link and explains when the list already matches more than 5,000 assets.
4. The e2e check first expected the byte-order mark in the downloaded text, but `fetch` removes it when decoding; the API tests check the mark byte for byte.

## Unexpected files

None.

## Open items (human)

PRC-10 (Codex review), PRC-12 (reviewers and `CODEOWNERS`), PRC-13 (secret scanning and SAST), SEC-10 (ASVS level).

## Self-review (CG §13.2)

Layering kept, with Prisma only in the repository. Input is validated, then the action and scope are authorized, then the file is built. The export is bounded. The audit row names counts and columns only. Errors carry a stable code and trace id. No secrets or personal data, no `any`, `!`, `@ts-ignore` or `eslint-disable`. No weakened tests or rules. The download link is a labelled anchor, and the over-limit message is plain text.
