# Ngữ cảnh build là thư mục gốc của dự án.
FROM node:22-alpine AS build
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/migrations ./migrations
COPY --from=build /app/assets ./assets
# Thư mục ảnh do người dùng node ghi; Docker Compose gắn ổ lưu bền vào đây.
RUN mkdir -p /data/uploads && chown node:node /data/uploads
USER node
CMD ["sh", "-c", "node dist/db/migrateCli.js && exec node dist/server.js"]
