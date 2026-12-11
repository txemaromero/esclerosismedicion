# syntax=docker/dockerfile:1
# Web image: the Ionic/Angular production build served by Nginx, which also proxies /api to the
# backend and terminates TLS. Build from the repository root:
#   docker build -f docker/web.Dockerfile -t esclerosismedicion/web .
ARG NODE_VERSION=24

# --- Build the frontend ---------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /app
ENV HUSKY=0 \
    MONGOMS_DISABLE_POSTINSTALL=1 \
    NG_CLI_ANALYTICS=false
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
RUN npm ci --include-workspace-root \
      --workspace @esclerosismedicion/shared --workspace @esclerosismedicion/frontend
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/frontend apps/frontend
RUN npm run build -w @esclerosismedicion/shared \
 && npm run build -w @esclerosismedicion/frontend

# --- Nginx (runs as an unprivileged user, ports 8080 and 8443) ---------------------------------
FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/frontend/www /usr/share/nginx/html
EXPOSE 8080 8443
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
