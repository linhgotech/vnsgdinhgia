# ==============================================================================
# VALUOS-VN API (NestJS 11) — Multi-stage Production Dockerfile (Render/Local)
# ==============================================================================
FROM node:25-alpine AS base
RUN apk update && apk upgrade --no-cache && apk add --no-cache openssl libc6-compat \
 && corepack enable && corepack prepare pnpm@10.10.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/valuation-rules/package.json packages/valuation-rules/
COPY packages/vnsg-shield/package.json packages/vnsg-shield/
COPY apps/api/package.json apps/api/
RUN pnpm install --filter @valuos/api... --no-frozen-lockfile

FROM deps AS builder
COPY packages ./packages
COPY apps/api ./apps/api
RUN pnpm --filter @valuos/shared-types build \
 && pnpm --filter @valuos/valuation-rules build \
 && pnpm --filter @valuos/vnsg-shield build
RUN DATABASE_URL="postgresql://localhost:5432/build_only?schema=public" \
    DIRECT_URL="postgresql://localhost:5432/build_only?schema=public" \
    pnpm --filter @valuos/api prisma:generate
RUN pnpm --filter @valuos/api build

FROM node:25-alpine AS runner
RUN apk update && apk upgrade --no-cache && apk add --no-cache openssl libc6-compat curl \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
 && addgroup -S vnsg && adduser -S vnsg -G vnsg
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000

COPY --from=builder --chown=vnsg:vnsg /app/node_modules ./node_modules
COPY --from=builder --chown=vnsg:vnsg /app/packages ./packages
COPY --from=builder --chown=vnsg:vnsg /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder --chown=vnsg:vnsg /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=vnsg:vnsg /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder --chown=vnsg:vnsg /app/apps/api/package.json ./apps/api/package.json

USER vnsg
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT:-4000}/api/v1/health" || exit 1

CMD ["node", "apps/api/dist/main.js"]
