# ─── Build stage ──────────────────────────────────────────────────────────────
FROM node:20-alpine AS deps

WORKDIR /app

# Install production dependencies only (layer-cached by package files)
COPY backend/package*.json ./backend/
RUN cd backend && npm ci --omit=dev

# ─── Production stage ─────────────────────────────────────────────────────────
FROM node:20-alpine AS production

WORKDIR /app

ENV NODE_ENV=production

# Non-root user for security
RUN addgroup -S qgx && adduser -S qgx -G qgx

# Copy backend source + installed node_modules
COPY --from=deps /app/backend/node_modules ./backend/node_modules
COPY backend/ ./backend/

# Copy frontend (served as static files by Express)
COPY frontend/ ./frontend/

# Switch to non-root user
USER qgx

WORKDIR /app/backend

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:5000/api/health || exit 1

CMD ["node", "server.js"]
