# PR package — M3 Asset documents

Branch `feature/asset-documents`, stacked on `feature/asset-export` (`31ede70`). Two commits: API, then web.

**Not mergeable until SEC-12 is ruled.** Uploads fail closed: every file is stored `quarantined` and cannot be downloaded until a malware scanner marks it `clean`. No scanner is configured, so today nothing can be downloaded. Security must choose the scanner (SEC-12) or approve a SEC §17 exception before merge.

## Purpose and scope

Invoices, documents and images attached to an asset (REQ Module 4, BR-11, US-31; decisions FUN-15, DOC-1 to DOC-4). Asset Managers and Super Admins upload and remove; anyone who can see the asset can list its documents and, once scanned, download them.

Out of scope: the scanner adapter itself (SEC-12), a rescan job for quarantined files (follow-up once SEC-12 is ruled), image previews, and editing a document.

## Acceptance criteria

- `POST /api/v1/assets/:id/documents` takes one `file` part and a `kind` (`invoice`, `document`, `image`). The type is decided from the bytes: PDF up to 10 MB, PNG or JPEG up to 5 MB. Empty files, markup (HTML, SVG, XML, script), polyglots and an image kind with a PDF are refused with `UNSUPPORTED_FILE`. A missing file is `FILE_REQUIRED`; a body over the limit is 413.
- One file per request; at most 50 current documents per asset (`TOO_MANY_DOCUMENTS`); strict rate limit.
- The stored name is a generated UUID inside `UPLOAD_DIR`, never the client's name. The display name keeps only the last path part, without control characters or direction marks.
- A scanner verdict of `infected` refuses the upload (422 `FILE_REJECTED`) and writes a failure audit row; `unavailable` stores the file as `quarantined`.
- Downloads: only `clean` documents (`DOCUMENT_NOT_AVAILABLE` otherwise), always as an attachment with an RFC 6266 name, `nosniff`, `default-src 'none'` and `no-store`; each writes an `asset.document.download` audit row.
- Removal is a soft delete with an audit row. Documents follow their asset's read scope: outside it, 404.
- Web: a Documents card on the asset page lists documents with their status ("Ready" or "Awaiting scan"), offers Download for ready ones, and lets managers upload and remove.

## AI assistance

AI-assisted development: Claude (Claude Code, Opus 5.5) wrote the code, tests and documents under the developer's direction. A human review is still required (SEC §3, §11).

## Risk and security

- **Risk class:** high. Untrusted files enter the system. **Security-sensitive:** file upload validation, configuration (`UPLOAD_DIR`), and download headers.
- **Threat model:** T49–T52 and T75–T78 in [module-03-assets-threat-model.md](../security/module-03-assets-threat-model.md). **ASVS:** §1a row V5 in [asvs-mapping.md](../security/asvs-mapping.md); requirement ids are still for Security (SEC-10).
- **Authorization impact:** no new permissions. Upload and remove need `assets.manage`; list and download need `assets.read` or `assets.read.department`, then the asset scope.
- **Fail closed:** the only production scanner binding is `UnconfiguredFileScanner`, which always answers `unavailable`. The integration tests' fake scanner is injected through the test module only.
- **Storage:** the folder is created with mode 0700 and files with 0600; writes refuse to overwrite. A failed upload deletes its file.

## Database

Migration `20261211180000_add_asset_documents`: enums `asset_document_kind` and `document_scan_status`; table `asset_documents` with named checks for name, size (1 byte to 10 MB), type, image kind, SHA-256 format and removal pairing. Recovery: restore the pre-migration backup, or drop the table and two enums while no documents exist, then remove the files under `UPLOAD_DIR` by hand.

## Configuration

`UPLOAD_DIR`: required in production as an absolute path outside the web root; defaults to `./var/uploads` elsewhere, which is git-ignored (DOC-2). Documented in `.env.example`.

## Dependencies

None added. Multer comes with `@nestjs/platform-express`; file signatures are checked by a local helper.

## Evidence (2026-12-11, local)

| Layer                             | Command                                                      | Result                                                                                          |
| --------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Format, lint, typecheck           | `npm run format:check`, `npm run lint`, `npm run typecheck`  | clean                                                                                           |
| Build                             | `npm run build`                                              | pass                                                                                            |
| 1–4 Database, unit, API, security | `npm run test:coverage --workspace @it-asset-management/api` | 1,040 / 1,040 (one more unit test added afterwards: 43 / 43 in `src/assets/documents`)          |
| 5 Frontend                        | `npm test` (web)                                             | 213 / 213                                                                                       |
| CI scripts                        | `node --test scripts/ci/instruction-files.test.mjs`          | 24 / 24                                                                                         |
| 6 E2E                             | `npm run e2e`                                                | 147 / 147, including upload, quarantine, refused download, spoofed file, Employee 403 and audit |
| 7 Regression                      | all earlier suites and e2e checks in the runs above          | pass                                                                                            |
| 8 Coverage                        | same as layers 1–4                                           | API 99.3% lines, 95.7% branches; `src/assets` above its 90% floor                               |
| Audit                             | `npm audit --omit=dev`                                       | 0 vulnerabilities                                                                               |

Per file: the use case, controller, repository and file checks are 100% / 100%. `file-names.ts` and `document-storage.ts` are below 90% branches on their own; the uncovered branches are unreachable fallbacks (`?? 0`, `?? ''`) and a second containment check that a UUID name cannot trip. They are kept as defence in depth.

Test cases: [docs/test-cases/m3-asset-documents.md](../test-cases/m3-asset-documents.md). The tests were written first and run red.

## Failures found and fixed during the gate

1. One `Content-Disposition` test expected the semicolon to survive in the plain file name; the code correctly replaces it, so the expectation was corrected.
2. Lint refused a control-character regex and a string spread; the name filter now walks code points with `Array.from`.
3. A web test had two documents of the same size, so "2 KB" matched twice; the second document is now 3 MB.
4. Coverage showed the RFC 5987 escaping of `'`, `(`, `)` and `*` untested; a test was added.

## Unexpected files

None.

## Open items (human)

SEC-12 (upload scanner; **blocks merge**), PRC-10 (Codex review), PRC-12 (reviewers and `CODEOWNERS`), PRC-13 (secret scanning and SAST), SEC-10 (ASVS level), SEC-11 (deployment target, which decides where `UPLOAD_DIR` lives and how it is backed up).

## Self-review (CG §13.2)

Layering kept, with Prisma only in the repository and file access only in `DocumentStorage`. Input is validated, then the action and asset scope are authorized, then the file is checked, scanned, stored and recorded in one transaction. Uploads are bounded in size, count and rate. Audit rows carry ids, type and size, never file content or names. Errors carry a stable code and trace id. No secrets or personal data, no `any`, `!`, `@ts-ignore` or `eslint-disable`. No weakened tests or rules. The upload form has labelled fields and the actions are labelled with the document name.
