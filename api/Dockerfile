FROM node:20-alpine AS builder
WORKDIR /build
COPY package.json ./
RUN npm install
COPY server.mjs flyer-template.mjs beban-flyer-template.mjs ./

FROM node:20-alpine
# Chromium + fonts untuk Puppeteer PDF generation
RUN apk add --no-cache \
    chromium \
    nss \
    freetype \
    harfbuzz \
    ca-certificates \
    font-liberation \
    ttf-freefont \
    ffmpeg
WORKDIR /app
COPY --from=builder /build/node_modules     ./node_modules
COPY --from=builder /build/server.mjs              ./
COPY --from=builder /build/flyer-template.mjs       ./
COPY --from=builder /build/beban-flyer-template.mjs ./
COPY assets ./assets
ENV PORT=8080
ENV UPLOADS_DIR=/app/uploads
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://localhost:8080/api/health || exit 1
CMD ["node", "server.mjs"]
