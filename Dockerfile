# Multi-stage build for WebZoneBW ER Studio
FROM node:18-alpine AS deps
WORKDIR /app
# Build tools for native modules (better-sqlite3)
RUN apk add --no-cache python3 make g++
COPY package*.json ./
RUN npm install --only=production

FROM node:18-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm install
RUN npm run build

FROM node:18-alpine AS runner
WORKDIR /app

# Create non-root user
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nodejs

# Copy built application and build output
COPY --from=builder /app .
COPY --from=builder /app/dist ./dist
COPY --from=deps /app/node_modules ./node_modules

# Set correct permissions
RUN chown -R nodejs:nodejs /app
USER nodejs

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/api/health', (res) => { process.exit(res.statusCode === 200 ? 0 : 1) })"

# Start the application
CMD ["node", "server.js"]