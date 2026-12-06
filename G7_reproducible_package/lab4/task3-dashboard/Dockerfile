# Lab 4, Task 3: the real-time DDoS dashboard in one image.
#   stage 1: build the React + TypeScript front-end with Vite
#   stage 2: compile the Fastify + TypeScript API
#   stage 3: Node runtime that serves the API and the built front-end on port 8080
FROM docker.io/library/node:24-alpine AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY shared/ /src/shared/
COPY web/ ./
RUN npm run build

FROM docker.io/library/node:24-alpine AS api
WORKDIR /src/api
COPY api/package.json api/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY shared/ /src/shared/
COPY api/ ./
RUN npm run build && npm prune --omit=dev

FROM docker.io/library/node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080 SHARED=/shared PUBLIC_DIR=/app/public \
    ATTACK_FLOWS=/app/attack_flows.csv SERVER_IP=10.89.60.10
COPY --from=api /src/api/package.json ./
COPY --from=api /src/api/node_modules ./node_modules
COPY --from=api /src/api/dist ./dist
COPY --from=web /src/web/dist ./public
EXPOSE 8080
CMD ["node", "dist/api/src/server.js"]
