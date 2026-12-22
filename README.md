# IT Asset Management Register

A full-stack web application that tracks an organization's IT assets (laptops, monitors, phones, network gear, software licences) through their whole lifecycle: **procurement → registration → allocation → transfer → maintenance → warranty → retirement**.

It replaces spreadsheets with one register that answers: _what do we own, who has it, where is it, what condition is it in, when does its warranty end, and what is it worth today?_ Every change is recorded in an audit log.

---

## Contents

- [Features](#features)
- [Roles](#roles)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Repository structure](#repository-structure)
- [Getting started](#getting-started)
- [Run with Docker](#run-with-docker)
- [Document storage](#document-storage)
- [Database changes](#database-changes)
- [Testing and quality checks](#testing-and-quality-checks)
- [Security](#security)
- [Documentation](#documentation)
- [Contributing](#contributing)

---

## Features

| Area                       | What it does                                                                                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Authentication**         | Sign-in with `HttpOnly` cookie sessions, sign-out, password change, forced change of temporary passwords, account lockout and rate limits.                            |
| **Users and roles**        | Create users, assign roles, reset passwords, activate and deactivate. Safeguards such as "the last Super Admin cannot be removed".                                    |
| **Master data**            | Departments, office locations, employees with reporting lines, and asset categories (15 defaults, up to 20 custom fields each).                                       |
| **Asset register**         | Register assets with unique generated tags, serial-number checks, search, filters, CSV export, and an image gallery.                                                  |
| **Documents**              | Upload invoices, images, supporting documents and maintenance reports. Every file is scanned by ClamAV; infected files are quarantined. Stored on disk or Azure Blob. |
| **Allocation and returns** | Assign assets to employees with acknowledgement; returns are inspected and approved before the asset is available again.                                              |
| **Transfers**              | Move assets between employees, departments and locations, keeping the ownership history.                                                                              |
| **Maintenance**            | Repair requests assigned to IT Support, with priority, status, provider, cost and attachments.                                                                        |
| **Warranty and AMC**       | Warranty and maintenance-contract dates; nearing-expiry, expired and renewal-due tracking.                                                                            |
| **Lifecycle and disposal** | Lifecycle stages with history; retirement with reason, disposal date and value. Retired assets cannot be allocated.                                                   |
| **Depreciation**           | Straight-line depreciation: annual charge, accumulated depreciation and book value.                                                                                   |
| **Software licences**      | Track licences, seats and expiry.                                                                                                                                     |
| **Notifications**          | In-app notification centre with read/unread state and expiry reminders at configurable intervals.                                                                     |
| **Dashboard**              | Headline metrics and charts by status, category, department and location.                                                                                             |
| **Reports**                | Filterable reports with CSV and Excel downloads and print views.                                                                                                      |
| **Audit log**              | Every change and sign-in is recorded (never passwords or tokens), viewable by Super Admins.                                                                           |
| **Settings**               | Organization settings and logo; light and dark themes.                                                                                                                |

## Roles

| Role                   | Typical use                                                           |
| ---------------------- | --------------------------------------------------------------------- |
| **Super Admin**        | Full control: users, roles, master data, settings, audit log.         |
| **Asset Manager**      | Registers assets and runs allocation, transfers, returns, retirement. |
| **IT Support**         | Handles maintenance requests and inspections.                         |
| **Department Manager** | Sees their own department's employees and assets.                     |
| **Employee**           | Sees "My assets", acknowledges allocations, raises requests.          |

Permissions are checked on every API call (deny by default), and the web app shows only the pages and actions a user is allowed to use. See [docs/rbac-matrix.md](docs/rbac-matrix.md).

## Tech stack

| Layer      | Technology                                                                |
| ---------- | ------------------------------------------------------------------------- |
| Web        | Next.js 16 (App Router), React 19, Tailwind CSS 4, shadcn/ui              |
| API        | NestJS 11, REST under `/api/v1`, Swagger at `/api/docs`                   |
| Database   | PostgreSQL 18 with Prisma                                                 |
| Files      | Local filesystem or Azure Blob Storage (Azurite locally); ClamAV scanning |
| Language   | TypeScript 6 (`strict`)                                                   |
| Runtime    | Node.js 24 LTS                                                            |
| Containers | Docker / Docker Compose                                                   |

## Architecture

```
 Browser
    │  same-origin /api requests (session in HttpOnly cookies)
    ▼
 Next.js web app (apps/web)  ── Server Components, design system in src/design-system
    │  /api rewrite
    ▼
 NestJS API (apps/api)
    controller  →  use case  →  repository  →  PostgreSQL (Prisma)
    (validate)     (authorize,     (only code that
                    business rules)  touches the DB)
    │
    ├── ClamAV          (scans every upload)
    └── File storage    (disk or Azure Blob)
```

- **Controllers** validate input and translate HTTP only.
- **Use cases** hold business rules and object-level authorization.
- **Repositories** are the only code that talks to the database.
- Critical asset operations and their audit rows run in one database transaction.
- Errors always have the shape `{ code, message, traceId }`, never stack traces or SQL.

More detail: [docs/architecture.md](docs/architecture.md) and [docs/database-design.md](docs/database-design.md).

## Repository structure

```
.
├── apps/
│   ├── api/                    NestJS REST API
│   │   ├── prisma/             schema.prisma and migrations
│   │   ├── src/<feature>/      one folder per feature (assets, users, transfers, …),
│   │   │                       each with controller, DTOs, use cases, repository
│   │   └── test/               integration tests (run against a test database)
│   └── web/                    Next.js web application
│       └── src/
│           ├── app/            routes (App Router)
│           ├── features/       feature components (assets, licences, settings, …)
│           ├── design-system/  shared UI components and theme (the only place for Tailwind)
│           └── lib/            API client, navigation, helpers
├── docker/                     extra container images (patched Azurite, TLS front)
├── docs/                       requirements, architecture, security, test plans, UAT
├── report/                     weekly progress reports
├── scripts/                    CI helpers, Azurite helpers, sample data, end-to-end runner
├── docker-compose*.yml         local database, scanner, app and Azurite stacks
└── .github/                    CI workflows, security scans, CODEOWNERS
```

## Getting started

### Prerequisites

- Node.js 24 (see `.nvmrc`) and npm 11
- Docker Desktop (for PostgreSQL and the ClamAV scanner)

### Setup

```bash
cp .env.example .env        # first time only; then fill in every empty value
npm ci
npm run db:generate         # generate the Prisma client (not committed)
docker compose up -d        # local PostgreSQL and the ClamAV upload scanner, bound to 127.0.0.1
npm run db:migrate --workspace @it-asset-management/api
npm run db:seed --workspace @it-asset-management/api
```

- `.env` is never committed. There are no default credentials: Docker Compose refuses to start until the database values are set, and the seed refuses to run without `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`.
- The seed creates roles, permissions, the 15 default asset categories and the first Super Admin, who must change the password at first sign-in. It is safe to re-run.
- If port 5432 is in use, set `POSTGRES_PORT` to a free port and use the same port in `DATABASE_URL`.
- Copying `.env.example` over an existing `.env` erases its values, including the database password the local container was created with.
- Dependency install scripts are disabled in `.npmrc`.

### Run the dev servers

```bash
npm run start:dev --workspace @it-asset-management/api    # http://localhost:3001/api/v1/health, Swagger at /api/docs
npm run dev --workspace @it-asset-management/web          # http://localhost:3000
```

The API validates its configuration at startup and refuses to start if anything is missing or malformed, naming each variable. See `.env.example` for every setting.

## Run with Docker

The API and the web app also run as production-mode containers, built from `apps/api/Dockerfile` and `apps/web/Dockerfile`:

```bash
docker compose -f docker-compose.yml -f docker-compose.app.yml up --build -d
docker compose -f docker-compose.yml -f docker-compose.app.yml --profile seed run --rm seed   # first time only
```

Then open http://localhost:3000 (stop the dev servers first, since both use port 3000).

- A one-shot `migrate` container applies pending migrations before the API starts.
- Only the web app is published, on 127.0.0.1. The API is reachable only from the web container.
- Every container runs as a non-root user, with a read-only root filesystem, no Linux capabilities and `no-new-privileges`.
- The containers run with `NODE_ENV=production`, so session cookies are `Secure`. Chrome, Edge and Firefox accept them on `http://localhost`; Safari does not.
- `POSTGRES_PASSWORD` must be URL-safe (letters, digits, `-`, `_`, `.`, `~`).
- This is not a production deployment definition: hosting, TLS termination and the secret store are still open (SEC-11).

## Document storage

`DOCUMENT_STORAGE_DRIVER` selects where uploaded files are stored:

- `filesystem` (default): `UPLOAD_DIR` (default `apps/api/var/uploads`, git-ignored).
- `azure-blob`: Azure Blob Storage, or Azurite locally, in one private container per kind (`<prefix>-asset-images`, `<prefix>-invoices`, `<prefix>-documents`, `<prefix>-maintenance-reports`). The API refuses to start if a container allows public access. Production requires an `https` endpoint.

Either way, metadata, scan status, permissions and audit rows stay in PostgreSQL. Switching the driver does not move existing files (STO-3 in [docs/decisions.md](docs/decisions.md)).

### Local Azurite (optional)

1. Add `AZURITE_ACCOUNT_NAME` and `AZURITE_ACCOUNT_KEY` to `.env` (see `.env.example` for how to generate the key).
2. Start it:

   ```bash
   docker compose -f docker-compose.yml -f docker-compose.azurite.yml up -d --build azurite
   ```

3. Point the API at it in `.env`, then restart the API:

   ```
   DOCUMENT_STORAGE_DRIVER=azure-blob
   AZURE_STORAGE_BLOB_ENDPOINT=http://127.0.0.1:10000/<AZURITE_ACCOUNT_NAME>
   AZURE_STORAGE_ACCOUNT_NAME=<AZURITE_ACCOUNT_NAME>
   AZURE_STORAGE_ACCOUNT_KEY=<AZURITE_ACCOUNT_KEY>
   ```

For the containerized app with Azurite, create a local certificate once, then start with all four compose files:

```bash
node scripts/azurite/make-tls-cert.mjs
docker compose -f docker-compose.yml -f docker-compose.app.yml -f docker-compose.azurite.yml -f docker-compose.app-azurite.yml up --build -d
```

## Database changes

Every schema change is a migration under `apps/api/prisma/migrations`:

```bash
npm run db:migrate:dev --workspace @it-asset-management/api -- --name describe-the-change
```

Check constraints, extensions and triggers cannot be expressed in `schema.prisma`; add them by hand to the generated SQL. Do not run `prisma init` here: it installs AI-agent instruction files, which [docs/SECURITY.md](docs/SECURITY.md) section 6 does not allow without review.

## Testing and quality checks

Run all five before opening a pull request:

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

- API integration tests need the local database running. They use a separate `<database>_test` database rebuilt from the migrations on every run.
- API coverage floor: 80% lines and 70% branches (90% branches for authentication and authorization): `npm run test:coverage --workspace @it-asset-management/api`.
- `npm run test:blob` tests the Azure Blob store against a throwaway Azurite (needs Docker).
- `npm run e2e` runs the end-to-end browser tests.

CI (`.github/workflows/`) runs these checks plus Gitleaks (secrets), Semgrep (static analysis), Trivy (container images) and `npm audit`.

## Security

Security follows [docs/SECURITY.md](docs/SECURITY.md) and OWASP ASVS (see [docs/security/](docs/security/) for per-module threat models and the ASVS mapping). Highlights:

- Sessions in `HttpOnly; Secure; SameSite=Strict` cookies: 15-minute access token, rotating 7-day refresh token. Never in `localStorage`.
- Deny-by-default authorization; permissions loaded from the database on every request.
- Strict DTO validation that rejects unknown fields; responses mapped to response DTOs.
- Uploads are type-checked, size-limited and virus-scanned.
- No secrets, passwords or tokens in logs, responses or the repository.

## Documentation

| Document                                                                              | Content                                               |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| [Requirements (source)](docs/IT_Asset_Management_Register_Internship_Requirements.md) | Functional scope and acceptance criteria              |
| [docs/requirements.md](docs/requirements.md)                                          | Requirements analysis and business rules              |
| [docs/architecture.md](docs/architecture.md)                                          | System architecture, request pipeline, authentication |
| [docs/database-design.md](docs/database-design.md)                                    | ER diagram, tables, constraints, migrations           |
| [docs/api-contract.md](docs/api-contract.md)                                          | API conventions, endpoints, error codes               |
| [docs/rbac-matrix.md](docs/rbac-matrix.md)                                            | Roles, permissions and data scope                     |
| [docs/ui-design.md](docs/ui-design.md)                                                | Design system, screens, navigation, accessibility     |
| [docs/user-stories.md](docs/user-stories.md)                                          | User stories and acceptance criteria                  |
| [docs/input-output.md](docs/input-output.md)                                          | Inputs, outputs and validation limits                 |
| [docs/test-plan.md](docs/test-plan.md)                                                | Test levels, coverage, execution report               |
| [docs/test-cases/](docs/test-cases/), [docs/uat/](docs/uat/)                          | Module test cases and user acceptance testing         |
| [docs/security/](docs/security/)                                                      | Threat models and ASVS mapping                        |
| [docs/decisions.md](docs/decisions.md)                                                | Decision log and open questions                       |
| [docs/CODING_GUIDELINES.md](docs/CODING_GUIDELINES.md)                                | Engineering standard                                  |
| [docs/claude-code-usage.md](docs/claude-code-usage.md)                                | How AI-assisted development was used                  |
| [report/](report/)                                                                    | Weekly progress reports                               |

## Contributing

- Branch prefixes: `feature/`, `fix/`, `hotfix/`, `refactor/`, `chore/`, `docs/`, `release/`.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).
- One purpose per pull request; write the failing test first.
- Changes to authentication, authorization, validation, logging, dependencies, CI or AI instruction files are security-sensitive and need code-owner review (`.github/CODEOWNERS`).
