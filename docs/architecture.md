# System Architecture

How the IT Asset Management Register is built and how a request moves through it. Week 1 parts are described in detail; later modules are marked **planned**.

Related: `database-design.md` (tables), `api-contract.md` (endpoints), `security/threat-model.md` (trust boundaries), `decisions.md` (why).

## 1. System overview

```mermaid
flowchart LR
    subgraph Client["Browser"]
        UI["Pages and forms<br/>(React 19)"]
    end

    subgraph Web["Web app — apps/web (Next.js 16)"]
        RSC["Server components<br/>read data with the browser's cookies"]
        RW["/api/* rewrite<br/>(same origin)"]
        DS["Design system<br/>src/design-system"]
    end

    subgraph Api["API — apps/api (NestJS 11, /api/v1)"]
        MW["Middleware<br/>request id · security headers · origin check · body limit"]
        G["Guards<br/>throttler → JWT → permissions"]
        C["Controllers<br/>validate DTOs"]
        UC["Use cases<br/>business rules · object-level checks"]
        R["Repositories<br/>(only code that uses Prisma)"]
        AU["Audit service"]
        SW["Swagger UI<br/>/api/docs"]
    end

    DB[("PostgreSQL 18")]

    UI -- "HTML, RSC payload" --> RSC
    UI -- "fetch /api/v1/... (cookies)" --> RW
    RW --> MW
    RSC -- "GET with forwarded cookies" --> MW
    MW --> G --> C --> UC --> R --> DB
    UC --> AU --> DB
    UI -. "uses" .- DS
```

- **One organization**, no tenants (ARC-03).
- **Browser → web:** the browser only talks to the web app's origin. Calls to `/api/*` are proxied to the API by a Next.js rewrite (`apps/web/next.config.ts`), so session cookies can be `SameSite=Strict` and no CORS is needed (ARC-07).
- **Server components** read data by calling the API directly at `API_INTERNAL_URL` (default `http://127.0.0.1:3001`), forwarding only the incoming request's cookies (`apps/web/src/lib/server-api.ts`).
- **The API never trusts the web tier.** Every request is authenticated and authorized again.

## 2. Repository layout

```
apps/api      NestJS API: src/<feature>/ (module, controller, DTOs, use cases, repository), prisma/, test/
apps/web      Next.js app: src/app (routes), src/features (feature components), src/lib (API helpers),
              src/design-system (all UI components and Tailwind classes)
docs/         Governing documents, these design documents, docs/security (threat models, ASVS)
```

## 3. API layering

| Layer      | Responsibility                                                                                                                                 | Example                                                    |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Controller | Route, permission decorator, DTO validation, mapping the result to a response DTO. No business logic.                                          | `apps/api/src/users/users.controller.ts`                   |
| Use case   | One operation. Validates business rules, checks the object (scope, self-action, last Super Admin), runs the transaction, writes the audit row. | `apps/api/src/users/use-cases/set-user-status.use-case.ts` |
| Repository | All Prisma access for the feature; returns plain records. Never returns password hashes.                                                       | `apps/api/src/users/user.repository.ts`                    |

Order of work in every handler: **validate input → authorize the action and the object → act** (`CLAUDE.md`).

## 4. Request pipeline

Each API request passes these steps in order. Any step can end it with an error in the shared contract `{ code, message, traceId }`.

```mermaid
flowchart TD
    A["Request"] --> B["Request id<br/>X-Request-Id, used as traceId"]
    B --> C["Security headers (helmet)<br/>CSP default-src 'none' for the API"]
    C --> D["Origin check<br/>writes from another origin → 403 ORIGIN_NOT_ALLOWED"]
    D --> E["JSON body ≤ 100 kB → else 413"]
    E --> F["ThrottlerGuard<br/>120/min per client; 10/min on credential endpoints → 429"]
    F --> G["JwtAuthGuard (deny by default)<br/>@Public() skips · reads itam_access cookie · reloads user ·<br/>inactive or tokenVersion changed → 401 · pending password change → 403"]
    G --> H["PermissionsGuard<br/>@RequirePermissions / @RequireAnyPermission<br/>permissions read from the database → 403"]
    H --> I["ValidationPipe<br/>whitelist, forbidNonWhitelisted, transform → 400 VALIDATION_FAILED"]
    I --> J["Controller → use case → repository"]
    J --> K["Transaction: change + audit row"]
    K --> L["Response DTO"]
    J -. "any error" .-> M["AllExceptionsFilter<br/>stable code + traceId, no stack or SQL"]
```

Sources: `apps/api/src/app-setup.ts`, `apps/api/src/app.module.ts`, `apps/api/src/common/origin-check.middleware.ts`, `apps/api/src/auth/jwt-auth.guard.ts`, `apps/api/src/auth/permissions.guard.ts`, `apps/api/src/common/all-exceptions.filter.ts`.

## 5. Authentication flows

### Sign-in

```mermaid
sequenceDiagram
    actor U as User
    participant W as Web (login form)
    participant A as API /auth/login
    participant D as Database
    U->>W: email + password
    W->>A: POST /api/v1/auth/login (same origin)
    A->>D: find user by email (unknown → dummy hash check)
    A->>A: Argon2id verify · lock after 5 failures for 15 min
    A->>D: store SHA-256 of new refresh token · audit auth.login
    A-->>W: 200 current user + Set-Cookie itam_access (15 min, path /)<br/>+ itam_refresh (7 days, path /api/v1/auth)
    W->>W: mustChangePassword ? /change-password : return path
```

### Reading a page

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js server component
    participant A as API
    B->>N: GET /users (cookie itam_access)
    N->>A: GET /api/v1/auth/me and /api/v1/users (forwarded cookie)
    alt session valid
        A-->>N: 200 data
        N-->>B: rendered page
    else access token expired
        A-->>N: 401
        N-->>B: SessionRefresher (client)
        B->>A: POST /api/v1/auth/refresh (itam_refresh cookie, via rewrite)
        alt refresh ok
            A-->>B: 204 + new cookies
            B->>N: router.refresh()
        else refresh refused
            B->>B: go to /login?next=/users
        end
    end
```

The refresh cookie is scoped to `/api/v1/auth`, so server components never see it; only the browser can refresh. A second failure within 10 seconds goes straight to sign-in, so the refresher cannot loop (`apps/web/src/features/auth/session-refresher.tsx`).

### Browser writes

Client components call `apiRequest` (`apps/web/src/lib/client-api.ts`). On a 401 it refreshes the session once, sharing one refresh between parallel calls, and retries the request once.

### Session end

- **Logout** revokes the refresh token family and clears both cookies.
- **Deactivation, role change, password reset and password change** bump `users.token_version`, so every access token issued earlier is refused on its next request.
- A copied access token stays valid until it expires (accepted risk R1).

## 6. Module map

| API module (`apps/api/src`)                                              | Status              | Web routes (`apps/web/src/app`)                       | Status                 |
| ------------------------------------------------------------------------ | ------------------- | ----------------------------------------------------- | ---------------------- |
| `auth`                                                                   | Built               | `/login`, `/change-password`                          | Built                  |
| `users` (users and profile)                                              | Built               | `/users`, `/users/new`, `/users/[userId]`, `/profile` | In progress            |
| `roles`                                                                  | Built               | used by the user screens                              | In progress            |
| `departments`                                                            | Built               | `/departments`                                        | Week 1 (S5)            |
| `locations`                                                              | Built               | `/locations`                                          | Week 1 (S5)            |
| `asset-categories`                                                       | Built               | `/asset-categories`                                   | Week 1 (S5)            |
| `employees`                                                              | Built               | `/employees`                                          | Week 1 (S5)            |
| `audit` (writer)                                                         | Built               | audit viewer                                          | Planned                |
| `health`                                                                 | Built               | —                                                     | —                      |
| assets, documents                                                        | Planned (Week 2)    | `/assets`                                             | Planned                |
| assignments, returns                                                     | Planned (Week 2)    | `/assets/[id]/…`                                      | Planned                |
| transfers, maintenance, warranty, lifecycle, depreciation, notifications | Planned (Week 3)    | —                                                     | Planned                |
| dashboard (M13); reports (planned)                                       | Built (M13); Week 4 | `/` dashboard, `/reports` (planned)                   | Built; reports planned |

## 7. Configuration

All configuration comes from environment variables, validated at startup; the API refuses to start when a value is missing or invalid (`apps/api/src/config/app-config.ts`). Names are listed in `.env.example`, which holds no secret values.

| Variable                                                                                  | Used by | Purpose                                                |
| ----------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------ |
| `DATABASE_URL`                                                                            | API     | PostgreSQL connection                                  |
| `API_PORT`                                                                                | API     | Listening port (3001 locally)                          |
| `JWT_ACCESS_SECRET`                                                                       | API     | Signs access tokens; at least 32 bytes                 |
| `WEB_ORIGIN`                                                                              | API     | The one allowed browser origin (CORS and origin check) |
| `COOKIE_SECURE`                                                                           | API     | `false` only for local HTTP; refused in production     |
| `SWAGGER_ENABLED`, `TRUST_PROXY`, `RATE_LIMIT_PER_MINUTE`, `STRICT_RATE_LIMIT_PER_MINUTE` | API     | Optional                                               |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`                                                 | Seed    | First Super Admin, forced to change the password       |
| `API_INTERNAL_URL`                                                                        | Web     | Where the web server reaches the API                   |

## 8. Deployment

**To be decided** (SEC-11): hosting, environments (dev → uat → main per SEC §15), secret store and TLS termination. Locally, PostgreSQL runs in Docker (`docker-compose.yml`), and the API and web app run with `npm run dev`. Production requirements already met by the code:

- `COOKIE_SECURE` must be true in production.
- Swagger is off in production unless enabled.
- The API serves JSON only, with a `default-src 'none'` content security policy.

### Health and monitoring (CC-07)

| Signal                       | Where                              | Use                                                                                                        |
| ---------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/health`         | Liveness                           | The process is up. Restart it if this fails                                                                |
| `GET /api/v1/health/ready`   | Readiness                          | Database and upload folder usable. Take the instance out of rotation while it answers 503                  |
| `request.completed` log line | Every request                      | Trace id, method, path (no query), status, duration, actor id. At warning level with `slow: true` from 2 s |
| `request.aborted` warning    | Connection closed before the reply | Clients giving up; a rise suggests timeouts                                                                |
| `request.failed` error       | Every 5xx                          | Stack in the server log only; the client sees a code and trace id                                          |
| `readiness.failed` warning   | Failed readiness check             | Names the check, never the cause                                                                           |
| `authz.denied` warning       | Every 401 and 403                  | Security alerting (SEC §9)                                                                                 |

Database waits are bounded (5 s to connect, 15 s per statement, 30 s idle in a transaction), and the web app gives up on the API after 10 s on the server and 15 s in the browser. Alert thresholds and the log shipping target are set with the deployment target (SEC-11).
