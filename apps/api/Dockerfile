# API image (NestJS). Build from the repository root, which holds the workspace lockfile:
#   docker build -f apps/api/Dockerfile --target runtime .
# Targets:
#   runtime  the API server: compiled code and production dependencies only, run as non-root
#   migrate  one-shot database tool: applies migrations (default) or runs the seed
# Configuration comes from the environment at run time; nothing secret is built into an image.

# node:24.24.0-alpine, pinned by digest (SECURITY.md section 8; checked by scripts/ci).
FROM node@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base
# Security fixes released for Alpine since the base image was published (Trivy, H-07).
RUN apk upgrade --no-cache
ENV NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false \
    CHECKPOINT_DISABLE=1
WORKDIR /app

# Every dependency of the API and of the workspace root (TypeScript, used by nest build).
# Only the manifests are copied, so this layer is reused until a dependency changes. The
# .npmrc keeps install scripts disabled, as on developer machines.
FROM base AS deps
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace @it-asset-management/api --include-workspace-root

# Production dependencies only, for the runtime image.
FROM base AS prod-deps
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace @it-asset-management/api --omit=dev --omit=optional

FROM deps AS build
COPY apps/api/ apps/api/
WORKDIR /app/apps/api
# The Prisma client is generated code, never committed; nest build compiles it into dist.
RUN npx prisma generate && npm run build

# Removes the package managers, which the running service never uses: a smaller image and
# fewer components to patch and scan.
FROM base AS slim
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*

FROM slim AS migrate
ENV NODE_ENV=production
# The Prisma CLI is a development dependency, so this tool image starts from the full set.
COPY --from=deps /app/node_modules ./node_modules
# With install scripts disabled, the CLI would fetch its schema engine on first use, which a
# read-only container cannot do. Fetch it now, at build time, from Prisma's binary host.
RUN node node_modules/prisma/build/index.js version > /dev/null \
    && test -x node_modules/@prisma/engines/schema-engine-linux-musl-openssl-3.0.x
COPY --from=build /app/apps/api/package.json /app/apps/api/prisma7.config.ts ./apps/api/
COPY --from=build /app/apps/api/prisma ./apps/api/prisma
COPY --from=build /app/apps/api/dist ./apps/api/dist
WORKDIR /app/apps/api
# Files stay root-owned and read-only to the process.
USER node
# Seed instead: node dist/database/seed/run-seed.js (reads SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD).
CMD ["node", "../../node_modules/prisma/build/index.js", "migrate", "deploy", "--config", "prisma7.config.ts"]

FROM slim AS runtime
ENV NODE_ENV=production \
    API_PORT=3001 \
    UPLOAD_DIR=/var/lib/it-asset-management/uploads
# The only folder the API writes to; mount a volume here so uploads outlive the container.
RUN mkdir -p "$UPLOAD_DIR" && chown node:node "$UPLOAD_DIR"
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/apps/api/package.json ./apps/api/
COPY --from=build /app/apps/api/dist ./apps/api/dist
WORKDIR /app/apps/api
USER node
EXPOSE 3001
# Readiness: the database answers and the upload folder is writable.
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.API_PORT+'/api/v1/health/ready',{signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
# Node runs as PID 1's child under the container init (compose init: true), which forwards signals.
CMD ["node", "dist/main.js"]
