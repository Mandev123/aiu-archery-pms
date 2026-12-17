FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json* ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace=shared --workspace=backend --include-workspace-root

COPY tsconfig.base.json ./
COPY shared/ shared/
COPY backend/ backend/
RUN npm run build:shared && npm run build --workspace=backend

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
COPY shared/package.json shared/
COPY backend/package.json backend/
RUN npm ci --omit=dev --workspace=shared --workspace=backend --include-workspace-root
COPY --from=builder /app/shared/dist shared/dist
COPY --from=builder /app/backend/dist backend/dist

EXPOSE 8080
ENV PORT=8080
CMD ["node", "backend/dist/server.js"]
