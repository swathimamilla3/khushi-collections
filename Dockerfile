# The whole store in one process. Configuration comes from the environment, never from the image.
FROM node:22-bookworm-slim AS build
WORKDIR /store
COPY package.json package-lock.json ./
COPY website/package.json website/
COPY admin/package.json admin/
COPY vendor/package.json vendor/
COPY backend/package.json backend/
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /store
COPY package.json package-lock.json ./
COPY website/package.json website/
COPY admin/package.json admin/
COPY vendor/package.json vendor/
COPY backend/package.json backend/
RUN npm ci --omit=dev -w backend --include-workspace-root && npm cache clean --force
COPY backend/scripts backend/scripts
COPY --from=build /store/backend/dist backend/dist
COPY --from=build /store/website/dist website/dist
COPY --from=build /store/admin/dist admin/dist
COPY --from=build /store/vendor/dist vendor/dist
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 4000}/api/v1/health/live`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# Not through npm, so that the signal to stop reaches the store.
CMD ["node", "backend/scripts/start.mjs"]
