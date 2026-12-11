# syntax=docker/dockerfile:1
# Comprobador y galería de haikus. Sin dependencias: sólo Node (node:http + node:sqlite).
#
#   docker build -t haikus .
#   docker run -p 5173:5173 -v haikus-datos:/data haikus

ARG NODE_VERSION=24

# --- Base: sólo los archivos que la app necesita ---------------------------------
FROM node:${NODE_VERSION}-alpine AS base
WORKDIR /app
ENV NODE_ENV=production \
    NODE_OPTIONS=--disable-warning=ExperimentalWarning
COPY package.json server.js index.html galeria.html favicon.svg ./
COPY css ./css
COPY js ./js
COPY data/semilla.js ./data/semilla.js

# --- Pruebas: la imagen final no se construye si fallan -------------------------
FROM base AS pruebas
COPY test ./test
RUN node test/silabas.test.js \
 && node test/poetica.test.js \
 && node test/galeria.test.js \
 && touch /tmp/pruebas-ok

# --- Imagen final ---------------------------------------------------------------
FROM base AS app
COPY --from=pruebas /tmp/pruebas-ok /tmp/pruebas-ok
# La base de datos vive en un volumen para sobrevivir a recreaciones del contenedor.
RUN mkdir -p /data && chown node:node /data
ENV PORT=5173 \
    HAIKU_DB=/data/haikus.db
VOLUME ["/data"]
USER node
EXPOSE 5173
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/salud').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
STOPSIGNAL SIGTERM
CMD ["node", "server.js"]
