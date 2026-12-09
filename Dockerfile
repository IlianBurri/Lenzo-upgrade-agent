# Lenzo als Container: läuft auf einem Server oder einem Immer-an-Rechner.
# Der Agent führt Befehle nur innerhalb dieses Containers aus.
#
#   docker compose up -d --build            (siehe docs/09-hosting.md)
#   WITH_BROWSER=true: Chromium für Playwright-Smoke-Tests (ca. +500 MB)

FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY web ./web
# Das Image ist Debian (glibc): die musl-Variante der Claude-Laufzeit wird nicht gebraucht
RUN npm run build && npm prune --omit=dev \
 && rm -rf node_modules/@anthropic-ai/claude-agent-sdk-*-musl

FROM node:20-bookworm-slim
ARG WITH_BROWSER=false
ENV NODE_ENV=production \
    LENZO_UPGRADE_HOME=/data \
    LENZO_HOST=0.0.0.0 \
    LENZO_PORT=4317 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    # Codex: der Container ist die Sandbox (Landlock steht in Docker/LXC oft nicht zur Verfügung)
    LENZO_CODEX_SANDBOX=danger-full-access \
    GIT_AUTHOR_NAME=Lenzo GIT_AUTHOR_EMAIL=lenzo@localhost \
    GIT_COMMITTER_NAME=Lenzo GIT_COMMITTER_EMAIL=lenzo@localhost

RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates tini \
 && rm -rf /var/lib/apt/lists/* \
 && corepack enable
# Optional: Browser für Projekte, deren Checks einen Browser brauchen (z. B. EMBERFALL)
RUN if [ "$WITH_BROWSER" = "true" ]; then npx -y playwright@1.64.1 install --with-deps chromium && chmod -R a+rX /ms-playwright; fi

WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/web/dist ./web/dist

RUN mkdir -p /data /home/node/.codex && chown node:node /data /home/node/.codex
USER node
VOLUME /data
EXPOSE 4317
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+(process.env.LENZO_PORT||4317)+'/api/session').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/cli.js", "serve"]
