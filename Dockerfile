FROM node:22-alpine

WORKDIR /app

# su-exec permite ajustar permissões do disco persistente (/var/data) e rodar Node sem privilégios root
RUN apk add --no-cache su-exec && mkdir -p /var/data /app/data

COPY package.json ./
COPY src ./src
COPY public ./public
COPY deploy/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh && chown -R node:node /app /var/data

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3001
ENV DB_PATH=/var/data/editalhoje.db
ENV FORCE_HTTPS=true

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3001}/api/health" || exit 1

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "src/server.js"]
