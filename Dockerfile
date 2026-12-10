# Kenya Safari Tours - Docker Configuration
FROM node:20-alpine

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies from the lockfile, production dependencies only
RUN npm ci --omit=dev --no-audit --no-fund \
    && npm cache clean --force

# Copy application files
COPY . .

# Expose port
EXPOSE 3000

# Install curl for the health check and create the non-root user
RUN apk add --no-cache curl \
    && addgroup -g 1001 -S nodejs \
    && adduser -S nodejs -u 1001

# Change ownership of the app directory
RUN chown -R nodejs:nodejs /app
USER nodejs

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3000/api/health || exit 1

# Start the application
CMD ["node", "server.js"]
