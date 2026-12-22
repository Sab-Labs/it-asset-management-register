# Web image (Next.js). Build from the repository root, which holds the workspace lockfile:
#   docker build -f apps/web/Dockerfile --build-arg API_INTERNAL_URL=http://api:3001 .
# The runtime image holds Next's standalone server and static assets only, run as non-root.

# node:24.24.0-alpine, pinned by digest (SECURITY.md section 8; checked by scripts/ci).
FROM node@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base
# Security fixes released for Alpine since the base image was published (Trivy, H-07).
RUN apk upgrade --no-cache
ENV NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# Every dependency of the web app and of the workspace root (TypeScript). Only the manifests
# are copied, so this layer is reused until a dependency changes. The .npmrc keeps install
# scripts disabled; native binaries such as the SWC compiler arrive as optional packages.
FROM base AS deps
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace @it-asset-management/web --include-workspace-root

FROM deps AS build
# Where the server reaches the API. The /api rewrite in next.config.ts is resolved when the
# app is built, so this must be the address the API has at run time.
ARG API_INTERNAL_URL=http://api:3001
ENV API_INTERNAL_URL=$API_INTERNAL_URL \
    NEXT_OUTPUT=standalone
COPY apps/web/ apps/web/
RUN npm run build --workspace @it-asset-management/web

FROM base AS runtime
# The package managers are never used by the running server: a smaller image, fewer
# components to patch and scan.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*
ARG API_INTERNAL_URL=http://api:3001
ENV NODE_ENV=production \
    API_INTERNAL_URL=$API_INTERNAL_URL \
    HOSTNAME=0.0.0.0 \
    PORT=3000
# Files stay root-owned and read-only to the process; only the Next cache folder is writable.
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
RUN mkdir -p apps/web/.next/cache && chown node:node apps/web/.next/cache
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/login',{redirect:'manual',signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))"]
CMD ["node", "apps/web/server.js"]
