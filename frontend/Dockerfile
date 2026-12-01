FROM node:22-alpine AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Vite sustituye estas variables durante el build. No uses este mecanismo para secretos.
ARG VITE_API_URL=http://localhost:3000/api
ARG VITE_AUTH_PROVIDER=keycloak
ARG VITE_KEYCLOAK_URL=http://localhost:8081
ARG VITE_KEYCLOAK_REALM=piedra-azul
ARG VITE_KEYCLOAK_CLIENT_ID=piedra-azul-api

ENV VITE_API_URL=$VITE_API_URL \
    VITE_AUTH_PROVIDER=$VITE_AUTH_PROVIDER \
    VITE_KEYCLOAK_URL=$VITE_KEYCLOAK_URL \
    VITE_KEYCLOAK_REALM=$VITE_KEYCLOAK_REALM \
    VITE_KEYCLOAK_CLIENT_ID=$VITE_KEYCLOAK_CLIENT_ID

RUN npm run build

FROM nginx:1.27-alpine

# Evita que envsubst reemplace variables propias de Nginx como $uri.
ENV NGINX_ENVSUBST_FILTER=PORT

COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:${PORT:-80}/health || exit 1
