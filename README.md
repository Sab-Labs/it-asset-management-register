# IT Asset Management Register

A centralized register for an organization's IT assets across their lifecycle: procurement, allocation, transfer, maintenance, warranty and retirement.

Governing documents, in the repository root:

- `IT_Asset_Management_Register_Internship_Requirements.md` — functional scope
- `SECURITY.md` — AI-enabled development security standard
- `CODING_GUIDELINES.md` — engineering standard

## Status

Project scaffold only. Module 1 (authentication and user management) is in progress.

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
cp .env.example .env        # then fill in every empty value
npm ci
docker compose up -d        # local PostgreSQL, bound to 127.0.0.1
```

`.env` is never committed. There are no default credentials: Docker Compose refuses to start until the database values are set.

Dependency install scripts are disabled in `.npmrc`. A package that needs one must be enabled explicitly and reviewed.

## Running

```bash
npm run start:dev --workspace @it-asset-management/api    # http://localhost:3001/api/v1/health
npm run dev --workspace @it-asset-management/web          # http://localhost:3000
```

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
