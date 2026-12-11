# IT Asset Management Register

A centralized register for an organization's IT assets across their lifecycle: procurement, allocation, transfer, maintenance, warranty and retirement.

Governing documents, in `docs/`:

- `docs/IT_Asset_Management_Register_Internship_Requirements.md` — functional scope
- `docs/SECURITY.md` — AI-enabled development security standard
- `docs/CODING_GUIDELINES.md` — engineering standard

## Status

Week 1 is built and developer-tested: authentication, users and roles, and master data (departments, locations, asset categories, employees), in the API and the web app. User acceptance testing is in progress (`docs/uat/week-1-uat.md`). Week 2 (assets, allocation and returns) is planned. See `docs/requirements.md` for status by module.

## Features

Available now:

- Sign-in with secure session cookies, sign-out, password change, and a forced change of temporary passwords.
- Account lockout after repeated failed sign-ins, and rate limits on authentication.
- User management: create users, assign roles, reset passwords, activate and deactivate, search and filter.
- Five roles (Super Admin, Asset Manager, IT Support, Department Manager, Employee) with permission checks on every API call; pages and actions shown only to those allowed.
- Master data: departments with a department head, office locations, asset categories with up to 20 custom fields (15 standard categories included), and employees with department, location, reporting manager and linked user account.
- Department Managers see only their own department's employees.
- An audit log of every change and sign-in, with no passwords or tokens in it.
- My profile: view your account and update your contact number.

Planned (see `docs/requirements.md`):

- Week 2: asset register with generated tags, documents, CSV export, allocation and returns, organization settings.
- Week 3: transfers, maintenance, warranty and AMC tracking, lifecycle, depreciation, notifications.
- Week 4: dashboard, reports and deployment.

## Documentation

| Document                        | Content                                                               |
| ------------------------------- | --------------------------------------------------------------------- |
| `docs/requirements.md`          | Requirements analysis, business rules, status by module               |
| `docs/input-output.md`          | Inputs, outputs and validation limits                                 |
| `docs/architecture.md`          | System architecture diagram, request pipeline, authentication flows   |
| `docs/database-design.md`       | ER diagram, tables, constraints, migrations                           |
| `docs/ui-design.md`             | Design system, screens, navigation by role, accessibility             |
| `docs/api-contract.md`          | API conventions, endpoints, error codes (full schemas at `/api/docs`) |
| `docs/rbac-matrix.md`           | Roles, permissions and data scope                                     |
| `docs/user-stories.md`          | User stories and acceptance criteria                                  |
| `docs/test-plan.md`             | Test levels, scenario coverage, execution report                      |
| `docs/security/threat-model.md` | System threat model and index of module models                        |
| `docs/security/asvs-mapping.md` | OWASP ASVS 5.0 mapping                                                |
| `docs/decisions.md`             | Decision log and open questions                                       |
| `docs/claude-code-usage.md`     | How Claude Code was used                                              |
| `docs/merge-readiness.md`       | What blocks merging, PR order, draft CODEOWNERS, scanner shortlist    |
| `docs/pull-requests/`           | PR packages (SEC §12) per slice and module                            |

## Stack

| Layer    | Technology                                        |
| -------- | ------------------------------------------------- |
| Web      | Next.js 16 (App Router), React 19, Tailwind CSS 4 |
| API      | NestJS 11, REST under `/api/v1`                   |
| Database | PostgreSQL 18                                     |
| Language | TypeScript 6 (strict)                             |
| Runtime  | Node.js 24 LTS                                    |

## Layout

```
apps/api    NestJS API
apps/web    Next.js web application
docs/       Architecture and security documentation
```

## Prerequisites

- Node.js 24 (see `.nvmrc`) and npm 11
- Docker Desktop, for the local PostgreSQL database

## Setup

```bash
cp .env.example .env        # first time only; then fill in every empty value
npm ci
npm run db:generate         # generate the Prisma client (not committed)
docker compose up -d        # local PostgreSQL, bound to 127.0.0.1
npm run db:migrate --workspace @it-asset-management/api
npm run db:seed --workspace @it-asset-management/api
```

`.env` is never committed. There are no default credentials: Docker Compose refuses to start until the database values are set, and the seed refuses to run without `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`.

Copying `.env.example` over an existing `.env` erases its values, including the database password the local container was created with.

If port 5432 is already in use, set `POSTGRES_PORT` to a free port and use the same port in `DATABASE_URL`.

The seed syncs roles and permissions with the definitions in code and creates the first Super Admin, who must change the password at first login. It is safe to re-run: it never duplicates rows and never changes an existing account.

Dependency install scripts are disabled in `.npmrc`. A package that needs one must be enabled explicitly and reviewed.

## Database changes

Every schema change is a migration under `apps/api/prisma/migrations`.

```bash
npm run db:migrate:dev --workspace @it-asset-management/api -- --name describe-the-change
```

Check constraints, extensions and triggers cannot be expressed in `schema.prisma`; add them by hand to the generated SQL before applying it.

Do not run `prisma init` in this repository: it installs AI-agent instruction files, which `docs/SECURITY.md` section 6 does not allow without review.

## Running

```bash
npm run start:dev --workspace @it-asset-management/api    # http://localhost:3001/api/v1/health, docs at /api/docs
npm run dev --workspace @it-asset-management/web          # http://localhost:3000
```

The API validates its configuration at startup and refuses to start if anything is missing or malformed, naming each variable. `JWT_ACCESS_SECRET` and `WEB_ORIGIN` are required; see `.env.example`.

## Authentication

- `POST /api/v1/auth/login`, `/refresh`, `/logout`, `/change-password` and `GET /api/v1/auth/me`.
- The session is two cookies, both `HttpOnly` and `SameSite=Strict`: a 15-minute access token and a 7-day refresh token that is replaced on every use.
- Every endpoint requires a session unless it is marked `@Public()`. Endpoints declare the permissions they need with `@RequirePermissions()`; permissions are read from the database on each request.
- Every error has the shape `{ code, message, traceId }`. The trace id is also in the `X-Request-Id` response header and in the server log.

## Users and roles

- `GET/POST /api/v1/users`, `GET/PATCH /api/v1/users/:userId`, `PATCH /api/v1/users/:userId/status`, `PUT /api/v1/users/:userId/roles`, `POST /api/v1/users/:userId/reset-password`, `GET /api/v1/roles`, `GET/PATCH /api/v1/profile`.
- New users and password resets get a temporary password that expires after 72 hours and must be changed at the next sign-in.
- Nobody can deactivate themself or change their own roles. The last active Super Admin cannot be deactivated or demoted, and only a Super Admin can change a Super Admin account or grant the role.
- Deactivation, role changes and password resets end the user's sessions immediately.
- Edits carry `expectedUpdatedAt`; a request based on an out-of-date copy is refused with `STALE_UPDATE`.

## Master data

- `/api/v1/departments`, `/api/v1/locations`, `/api/v1/asset-categories` and `/api/v1/employees`: list (search, filters, sorting, paging), read one, create, update and `PATCH …/status` to activate or deactivate. Nothing is deleted.
- Every signed-in user can read departments, locations and categories. Asset Managers and IT Support read all employees; a Department Manager reads only their own department's employees, and other records are reported as not found.
- Only a Super Admin creates or changes master data.
- A department or location with active employees cannot be deactivated. An employee who heads an active department cannot be deactivated. Reporting lines cannot loop. New links must point at active departments, locations and managers.
- The seed adds the 15 default asset categories from the requirements once, and never overwrites later edits. Categories can carry up to 20 custom field definitions (text, number, date or yes/no).

## Tests

API tests need the local database running. They create and use a separate `<database>_test` database, rebuilt from the migrations on every run; the development database is not touched.

## Checks

Run all five before opening a pull request:

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

Coverage floor for the API: 80% lines, 70% branches (`npm run test:coverage --workspace @it-asset-management/api`).

## Branching and commits

Changes flow `dev` → `uat` → `main` through pull requests. Branch prefixes: `feature/`, `fix/`, `hotfix/`, `refactor/`, `chore/`, `docs/`, `release/`. Commit messages follow Conventional Commits.
