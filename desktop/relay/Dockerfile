# Vermittler samt Handy-Seite in einem Bild. Bauen aus dem Ordner desktop/:  docker build -f relay/Dockerfile -t lenzo-relay .
FROM node:22-alpine AS seite
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build:handy

FROM node:22-alpine
WORKDIR /relay
COPY relay/package.json relay/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY relay/server.mjs relay/mailbox.mjs relay/page.mjs ./
COPY --from=seite /app/handy/dist ./seite
ENV NODE_ENV=production HANDY_DIR=/relay/seite PORT=8080
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:$PORT/health || exit 1
CMD ["node", "server.mjs"]
