# Merge Readiness

What is needed before any branch of this project can be merged, and what is already prepared. Claude prepares evidence and drafts. It cannot approve, review or merge (SEC §3). Last updated 2026-12-10.

## 1. Repository state

- All work is in **local, stacked branches**. There is **no remote** and **no `main` branch** in the local repository.
- The first commit, `34ce1de` ("docs: add project requirements and governing standards"), is the proposed base for `main`.
- Nothing has been pushed.

## 2. Blockers only a human can clear

| #   | Blocker                                                                                                          | Owner                        | Decision id | What is prepared                |
| --- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------- | ----------- | ------------------------------- |
| 1   | Create the GitHub repository; create `main` at `34ce1de`; protect `main` (PRs, approvals, checks, no force push) | Developer, mentor            | PRC-12      | Branch order in §4              |
| 2   | Name the human reviewer and code owners; commit `CODEOWNERS`                                                     | Developer, mentor            | PRC-12      | Draft in §5                     |
| 3   | Rule on the independent Codex review (SEC §13) against REQ §2's ban on paid AI services                          | Requirements owner, Security | PRC-10      | —                               |
| 4   | Choose secret-scanning and SAST tools for CI (SEC §15)                                                           | Security                     | PRC-13      | Shortlist in §6                 |
| 5   | Choose the upload malware scanner (needed only for the Week 2 documents module)                                  | Security                     | SEC-12      | Fail-closed quarantine (SEC-14) |
| 6   | Review the dependencies awaiting Security review (`pg`, `class-transformer`, `@types/cookie-parser`)             | Security                     | DEP-01      | Listed in `decisions.md`        |

Until blockers 1–4 are cleared, no PR can meet SEC §12 and §15. A passing local check run is evidence for reviewers, not merge approval.

## 3. Evidence rules for every PR

- CI must run the checks against the exact head SHA (SEC §15). Local results in the PR packages are supporting evidence only.
- Each PR package follows SEC §12 and CG §13.3, and includes the CG §13.2 self-review checklist.
- Security-sensitive PRs (SEC §10) need a reviewer with security competence and code-owner approval.

## 4. Week 1 PR queue

Merge in this order; each PR's base is the previous PR's head. Packages are in `docs/pull-requests/week-1.md`.

| Order | Branch                       | Head      | Commits since previous | Size (files, lines added)    | Security-sensitive                                 |
| ----- | ---------------------------- | --------- | ---------------------- | ---------------------------- | -------------------------------------------------- |
| 1     | `chore/project-scaffold`     | `7dd6b7f` | 1                      | 37, 15,023 (mostly lockfile) | Yes: dependencies, CI                              |
| 2     | `feature/auth-schema`        | `b69edc8` | 2                      | 34, 3,522                    | Yes: authentication data, secrets in config        |
| 3     | `feature/auth-api`           | `449db20` | 1                      | 53, 4,317                    | Yes: authentication, authorization, logging        |
| 4     | `feature/users-api`          | `8af766c` | 1                      | 23, 2,415                    | Yes: authorization, validation                     |
| 5     | `feature/master-data-api`    | `1230938` | 1                      | 39, 3,963                    | Yes: authorization, validation, personal data      |
| 6     | `docs/project-documentation` | `de00fad` | 2                      | 16, 1,761                    | Yes: threat models                                 |
| 7     | `feature/web-auth`           | `37f0b79` | 1                      | 54, 4,532                    | Yes: session handling, redirects, dev dependencies |
| 8     | `feature/web-master-data`    | `e961abd` | 1                      | 25, 1,994                    | Yes: input handling                                |
| 9     | `docs/week-1-test-report`    | `b2d0ab5` | 2                      | 4, 141                       | No                                                 |

PRs 1, 3, 5 and 7 are larger than CG §13.4 recommends. Each is one vertical slice that was built and tested as a unit; reviewers may ask for them to be split.

## 5. Draft `CODEOWNERS`

Not committed as `.github/CODEOWNERS` until the names are known: a file with placeholder names would assign reviews to nobody. Replace each `@owner-…` with a real GitHub username or team.

```text
# Security-critical paths need code-owner approval (CG §12, SEC §10).
/CLAUDE.md                         @owner-security @owner-lead
/docs/SECURITY.md                  @owner-security
/docs/security/                    @owner-security
/.github/                          @owner-security @owner-lead
/.npmrc                            @owner-security
/package-lock.json                 @owner-lead
/apps/api/src/auth/                @owner-security
/apps/api/src/roles/               @owner-security
/apps/api/src/audit/               @owner-security
/apps/api/src/common/              @owner-security
/apps/api/src/config/              @owner-security
/apps/api/prisma/                  @owner-lead
/apps/web/src/lib/                 @owner-lead
/apps/web/next.config.ts           @owner-security
```

## 6. Secret-scanning and SAST shortlist (for Security, PRC-13)

These candidates are free to use. Their publisher, licence and maintenance status are listed from memory and **must be verified on the official source before adoption** (SEC §8). GitHub Actions must be pinned to a commit SHA (CG §14).

| Purpose             | Candidate              | Publisher        | Licence (verify)                      | Notes                                                                    |
| ------------------- | ---------------------- | ---------------- | ------------------------------------- | ------------------------------------------------------------------------ |
| Secret scanning     | Gitleaks               | Gitleaks project | MIT                                   | CLI or Action; scans the PR's commit range                               |
| Secret scanning     | GitHub secret scanning | GitHub           | Platform feature                      | Free for public repositories; private ones need GitHub Advanced Security |
| SAST                | Semgrep Community      | Semgrep, Inc.    | LGPL-2.1 (engine); rule licences vary | TypeScript rules for NestJS and React; runs offline                      |
| SAST                | CodeQL                 | GitHub           | Free for public repositories          | Private repositories need GitHub Advanced Security                       |
| Dependency scanning | `npm audit`            | npm (GitHub)     | Part of npm                           | Already run locally; add to CI with `--omit=dev` as a blocking step      |
| Dependency scanning | OSV-Scanner            | Google           | Apache-2.0                            | Reads `package-lock.json`; second source to `npm audit`                  |

## 7. Week 2

Each Week 2 module gets its own package in `docs/pull-requests/` when it is finished. Its readiness is tracked against this file. The documents module (M3) is additionally blocked by SEC-12.
