FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci

FROM deps AS build
COPY apps/api ./apps/api
COPY db ./db
RUN npm run build -w @rmm/api

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    SCHEMA_PATH=/app/db/schema.sql \
    AUDIT_IMMUTABLE_PATH=/app/db/audit_immutable.sql \
    HOST=0.0.0.0 \
    PORT=3001
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/web/package.json ./apps/web/package.json
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY db ./db
RUN chown -R node:node /app
USER node
EXPOSE 3001
CMD ["node", "apps/api/dist/server.js"]
