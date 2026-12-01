# The Quest Board: single Node process serving the API and the built client.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
ENV NODE_ENV=production PORT=3001 DB_PATH=/data/quest-board.db
# The SQLite database lives in /data. Attach a persistent volume there or data is
# lost on every restart (Railway: Add Volume at /data; Docker: -v quest-data:/data).
# No VOLUME instruction here: Railway rejects it and attaches volumes itself.
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server ./server
COPY --from=build /app/client/dist ./client/dist
COPY package.json ./
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://localhost:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
