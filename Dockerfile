FROM docker.io/library/node:24-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/server/package.json ./apps/server/package.json
COPY apps/client/package.json ./apps/client/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json
COPY packages/simulation/package.json ./packages/simulation/package.json
RUN npm ci --no-audit --no-fund

COPY apps ./apps
COPY packages ./packages
COPY maps ./maps
COPY tsconfig.json ./
RUN npm run build
RUN npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM docker.io/library/node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=2567

COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/server/package.json ./apps/server/package.json
COPY --from=build /app/apps/server/src ./apps/server/src
COPY --from=build /app/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=build /app/packages/contracts/src ./packages/contracts/src
COPY --from=build /app/packages/simulation/package.json ./packages/simulation/package.json
COPY --from=build /app/packages/simulation/src ./packages/simulation/src
COPY --from=build /app/maps ./maps
COPY --from=build /app/dist/client ./dist/client

USER node
EXPOSE 2567
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health',{signal:AbortSignal.timeout(2000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--import", "tsx", "apps/server/src/index.ts"]
