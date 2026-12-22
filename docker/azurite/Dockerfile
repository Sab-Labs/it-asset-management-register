# Patched, Blob-only Azurite for local development (STO-1). Not a production component.
#   docker build -t itam-azurite:3.38.0-patched docker/azurite
#
# The official Azurite 3.38.0 image fails the Trivy gate (SECURITY.md section 15, H-07): Alpine
# busybox and OpenSSL, and the bundled SQL Server driver tedious 20.3.8 (CVE-2026-150442). This
# image fixes those findings instead of suppressing them:
#   - Alpine packages are upgraded to their fixed releases;
#   - tedious is raised to 20.4.1, within Azurite's own ^20.0.0 range, and every other package
#     is reinstalled from Azurite's published lockfile, install scripts off;
#   - only the Blob service runs, as the unprivileged node user, with telemetry off.

# Azurite 3.38.0, official image, pinned by digest (checked by scripts/ci).
FROM mcr.microsoft.com/azure-storage/azurite@sha256:c26024d62bf4a5b88a40968afd217234c00e1fc9a4790dc6105d1ca7979f6eec AS upstream

# node:24.24.0-alpine, pinned by digest: the same base as the API and web images. Used only to
# resolve and install Azurite's dependencies; the upstream image ships no npm.
FROM node@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS deps
ENV NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false \
    NPM_CONFIG_IGNORE_SCRIPTS=true
WORKDIR /opt/azurite
COPY --from=upstream /opt/azurite/package.json /opt/azurite/package-lock.json ./
# Change exactly one resolution in the lockfile, then install production dependencies from it.
RUN npm install tedious@20.4.1 --save-exact --package-lock-only \
    && npm ci --omit=dev \
    && test "$(node -p "require('./node_modules/tedious/package.json').version")" = "20.4.1"

FROM upstream AS runtime
# Security fixes released for Alpine since the upstream image was built. Yarn is removed: the
# emulator never uses it.
RUN apk upgrade --no-cache \
    && rm -rf /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg \
    && rm -rf /opt/azurite/node_modules \
    && mkdir -p /data \
    && chown node:node /data
COPY --from=deps /opt/azurite/package.json /opt/azurite/package-lock.json /opt/azurite/
COPY --from=deps /opt/azurite/node_modules /opt/azurite/node_modules
USER node
VOLUME ["/data"]
EXPOSE 10000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 \
  CMD ["node", "-e", "require('net').connect(10000,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"]
# Blob only: no Queue or Table service, so only one port listens. The container listens on all
# of its own interfaces; docker-compose.yml publishes it on the host's 127.0.0.1 only.
ENTRYPOINT ["node", "/opt/azurite/dist/src/blob/main.js"]
CMD ["--blobHost", "0.0.0.0", "--location", "/data", "--disableTelemetry", "--disableProductStyleUrl"]
