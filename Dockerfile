# Build stage: every dependency, then the SPA into dist/.
FROM oven/bun:1.4.5-alpine AS builder

WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

# Runtime stage: production dependencies, the built SPA and the server source.
# Bun runs the TypeScript server directly, so there is no server compile step.
FROM oven/bun:1.4.5-alpine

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
