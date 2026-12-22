FROM node:24-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json client/
COPY client/patches/ client/patches/
# Apply the workspace patches without installing Git hooks in the builder.
RUN npm ci --ignore-scripts && npm run postinstall

COPY client/ client/
RUN npm run build -w client

FROM nginxinc/nginx-unprivileged:stable-alpine

COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/client/dist/ /usr/share/nginx/html/
