# ─── Stage 1: Build ────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci --prefer-offline

COPY . .
RUN npm run build

# ─── Stage 2: Production (nginx) ────────────────────────────────
FROM nginx:1.25-alpine AS production

# Remove default nginx config
RUN rm /etc/nginx/conf.d/default.conf

# Copy custom nginx config
COPY nginx.conf /etc/nginx/conf.d/app.conf

# Copy built assets from builder
COPY --from=builder /app/dist /usr/share/nginx/html

# Write entrypoint directly in container — avoids Windows CRLF issues entirely
RUN printf '#!/bin/sh\nset -e\n\nPLN_USERNAME="${PLN_USERNAME:-admin}"\n\nif [ -n "${PLN_PASSWORD_HASH}" ]; then\n  HASH="${PLN_PASSWORD_HASH}"\nelse\n  RAW="${PLN_PASSWORD:-admin123}"\n  HASH=$(printf "%%s" "${RAW}" | sha256sum | cut -d" " -f1)\nfi\n\ncat > /usr/share/nginx/html/runtime-config.js << EOF\nwindow.__PLN_CONFIG__ = {\n  username: "${PLN_USERNAME}",\n  passwordHash: "${HASH}"\n};\nEOF\n\necho "[PLN] Auth configured for user: ${PLN_USERNAME}"\nexec nginx -g "daemon off;"\n' > /docker-entrypoint.sh \
  && chmod +x /docker-entrypoint.sh

# Set permissions on static files
RUN chown -R nginx:nginx /usr/share/nginx/html && \
    chmod -R 755 /usr/share/nginx/html

# Default auth credentials (OVERRIDE via .env)
ENV PLN_USERNAME=admin
ENV PLN_PASSWORD=admin123

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost/health || exit 1

ENTRYPOINT ["/docker-entrypoint.sh"]
