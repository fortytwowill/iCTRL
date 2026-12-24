# Build stage: every dependency, then the SPA into dist/.
FROM oven/bun:1.5.0-alpine@sha256:7e147893b5d516a55e86dddb9e2613c9ff255533f43d88ae870f5fc86e897645 AS builder

WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

# Runtime stage: production dependencies, the built SPA and the server source.
# Bun runs the TypeScript server directly, so there is no server compile step.
FROM oven/bun:1.5.0-alpine@sha256:7e147893b5d516a55e86dddb9e2613c9ff255533f43d88ae870f5fc86e897645

WORKDIR /app

# server/index.ts serves dist/ only when NODE_ENV is production.
ENV NODE_ENV=production

COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile --production

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
# drizzle-kit reads this for `bun run db:migrate` inside the container.
COPY drizzle.config.ts ./

# Run as non-root user (trivy DS-0002)
USER bun

EXPOSE 3101

CMD ["bun", "server/index.ts"]
