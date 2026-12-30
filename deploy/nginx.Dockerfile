# Ngữ cảnh build là thư mục gốc của dự án.
FROM node:22-alpine AS build
WORKDIR /app
COPY web-admin/package.json web-admin/package-lock.json ./
RUN npm ci
COPY web-admin/ ./
RUN npm run build

FROM nginx:1.28-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/nginx-common.conf /etc/nginx/snippets/qltb.conf
COPY --from=build /app/dist /usr/share/nginx/html/admin
