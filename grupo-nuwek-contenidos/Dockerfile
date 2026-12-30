# Imagen para cualquier nube que acepte Docker (Railway, Fly.io, un VPS, Render en modo Docker).
FROM node:22-alpine
ENV NODE_ENV=production DATA_DIR=/var/data PORT=3000
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY . .
RUN mkdir -p /var/data && chown -R node:node /var/data /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:${PORT}/healthz || exit 1
CMD ["node", "server.js"]
