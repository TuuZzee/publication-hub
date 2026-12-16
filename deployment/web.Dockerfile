FROM node:26.14.0-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS build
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

FROM build AS web-build
ARG API_INTERNAL_ORIGIN
ENV NEXT_TELEMETRY_DISABLED=1
RUN test -n "$API_INTERNAL_ORIGIN" && \
    API_INTERNAL_ORIGIN="$API_INTERNAL_ORIGIN" pnpm --filter @publication-hub/web build && \
    pnpm --filter @publication-hub/web --prod deploy --legacy /artifact && \
    mkdir -p /artifact/.next && \
    cp -r apps/web/.next/. /artifact/.next/ && \
    rm -rf /artifact/.next/cache

FROM node:26.14.0-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS runtime
WORKDIR /app
ENV NODE_ENV=production
USER node

FROM runtime AS web
COPY --from=web-build /artifact/package.json /artifact/next.config.ts ./
COPY --from=web-build /artifact/src/lib/api-origin.ts ./src/lib/api-origin.ts
COPY --from=web-build /artifact/scripts/production.mjs ./scripts/production.mjs
COPY --from=web-build /artifact/.next ./.next
COPY --from=web-build /artifact/node_modules ./node_modules
ENV HOST=::
ENV PORT=3000
ENV NEXT_TELEMETRY_DISABLED=1
EXPOSE 3000
CMD ["node", "scripts/production.mjs"]
