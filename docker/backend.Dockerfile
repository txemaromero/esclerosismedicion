# syntax=docker/dockerfile:1
# API image (Express). Build from the repository root:
#   docker build -f docker/backend.Dockerfile -t esclerosismedicion/backend .
ARG NODE_VERSION=24

# --- Build: compile shared and the backend --------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /app
# No Git hooks, no MongoDB download for the test database.
ENV HUSKY=0 \
    MONGOMS_DISABLE_POSTINSTALL=1
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
RUN npm ci --include-workspace-root \
      --workspace @esclerosismedicion/shared --workspace @esclerosismedicion/backend
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/backend apps/backend
RUN npm run build -w @esclerosismedicion/shared \
 && npm run build -w @esclerosismedicion/backend

# --- Production dependencies only ------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /app
ENV HUSKY=0
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
# --ignore-scripts: skips the root `prepare` (Husky, a dev dependency); bcrypt ships prebuilt
# binaries for linux-x64 glibc, so it needs no install step.
RUN npm ci --omit=dev --ignore-scripts \
      --workspace @esclerosismedicion/shared --workspace @esclerosismedicion/backend \
 && mkdir -p packages/shared/node_modules apps/backend/node_modules \
 && npm cache clean --force

# --- Runtime -------------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ENV NODE_ENV=production \
    PORT=30000
WORKDIR /app
COPY --from=deps --chown=root:root /app/node_modules ./node_modules
COPY --from=deps --chown=root:root /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=deps --chown=root:root /app/apps/backend/node_modules ./apps/backend/node_modules
COPY --from=build --chown=root:root /app/packages/shared/package.json ./packages/shared/
COPY --from=build --chown=root:root /app/packages/shared/dist ./packages/shared/dist
COPY --from=build --chown=root:root /app/apps/backend/package.json ./apps/backend/
COPY --from=build --chown=root:root /app/apps/backend/dist ./apps/backend/dist
# The code belongs to root and is read-only for the process, which runs unprivileged.
USER node
EXPOSE 30000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 30000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/backend/dist/server.js"]
