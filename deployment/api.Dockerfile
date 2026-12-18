FROM node:26.15.1-bookworm-slim@sha256:7aca44a7e957ff8170d0ea1fcfdc4c5828cd31927abd829007d4e5b668ad207e AS build
WORKDIR /workspace
RUN npm install --global --ignore-scripts pnpm@12.26.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/mcp/package.json apps/mcp/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN pnpm install --frozen-lockfile
COPY apps/api apps/api
COPY apps/web apps/web
COPY packages/contracts packages/contracts
RUN pnpm --filter @publication-hub/contracts build

FROM build AS api-build
RUN pnpm --filter @publication-hub/api build && \
    pnpm --filter @publication-hub/api --prod deploy --legacy /artifact && \
    cp -r apps/api/dist apps/api/drizzle /artifact/

FROM node:26.15.1-bookworm-slim@sha256:7aca44a7e957ff8170d0ea1fcfdc4c5828cd31927abd829007d4e5b668ad207e AS runtime
WORKDIR /app
ENV NODE_ENV=production
USER node

FROM runtime AS api
COPY --from=api-build /artifact/package.json ./
# Preserve runtime-relative paths for the API entrypoint and migration journal.
COPY --from=api-build /artifact/dist ./dist
COPY --from=api-build /artifact/drizzle ./drizzle
COPY --from=api-build /artifact/node_modules ./node_modules
ENV HOST=::
ENV PORT=4000
EXPOSE 4000
CMD ["node", "dist/main.js"]
