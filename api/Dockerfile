FROM node:20-alpine AS builder
WORKDIR /build
RUN apk add --no-cache python3 make g++
COPY package.json ./
RUN npm install
COPY index.mjs ./

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /build/node_modules ./node_modules
COPY --from=builder /build/index.mjs ./
RUN mkdir -p /app/data
ENV DATA_DIR=/app/data
ENV PORT=3001
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://localhost:3001/api/health || exit 1
CMD ["node", "index.mjs"]
