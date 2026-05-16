FROM node:20-alpine AS builder
WORKDIR /build
COPY package.json ./
RUN npm install
COPY server.mjs ./

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /build/node_modules ./node_modules
COPY --from=builder /build/server.mjs   ./
ENV PORT=8080
ENV UPLOADS_DIR=/app/uploads
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://localhost:8080/api/health || exit 1
CMD ["node", "server.mjs"]
