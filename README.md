# Comprobador y galería de haikus

Sin dependencias ni IA: todo se calcula con reglas. Requiere Node 22.13 o superior (usa `node:sqlite`).

```powershell
node server.js
```

Abre http://localhost:5173. El comprobador también funciona abriendo `index.html` directamente, pero la galería necesita el servidor.

### Con Docker

```powershell
docker compose up --build
```

O sin Compose:

```powershell
docker build -t haikus .
```

```powershell
docker run -p 5173:5173 -v haikus-datos:/data haikus
```

- La imagen se basa en `node:24-alpine`, corre como usuario sin privilegios y no instala dependencias.
- Las pruebas se ejecutan durante la construcción: si fallan, no se genera la imagen.
- La base de datos vive en el volumen `/data`, así que sobrevive a recrear el contenedor; la primera vez se siembra con `data/semilla.js` (salvo con `HAIKU_SEMILLA=0`).
- `GET /api/salud` alimenta el `HEALTHCHECK`, y el servidor atiende `SIGTERM` para cerrar la base de datos limpiamente en `docker stop`.
- Variables: `PORT` (5173), `HOST` (todas las interfaces), `HAIKU_DB` (`/data/haikus.db`), `HAIKU_SEMILLA` (`0` para empezar con la galería vacía), `SITIO_URL` (URL pública para canonical y sitemap), `TURNSTILE_SITEKEY` y `TURNSTILE_SECRET` (exigir Cloudflare Turnstile al guardar).

### Publicación automática en Docker Hub

El workflow [`.github/workflows/docker.yml`](.github/workflows/docker.yml) construye la imagen (con las pruebas) para `linux/amd64` y `linux/arm64`:

- **Push a `main`**: publica `USUARIO/haikus:latest` y `USUARIO/haikus:sha-xxxxxxx`.
- **Etiqueta `vX.Y.Z`**: publica además `X.Y.Z` y `X.Y`.
- **Pull request**: sólo construye y prueba; no publica.

Necesita, en *Settings → Secrets and variables → Actions* del repositorio:

- Variable `DOCKERHUB_USERNAME`: el usuario de Docker Hub.
- Secreto `DOCKERHUB_TOKEN`: un token de acceso de Docker Hub con permiso *Read & Write*.

Sin ellos, el workflow construye y prueba la imagen pero no la sube.

## Qué comprueba

**Métrica** — `js/silabas.js`
- Tres versos de 5, 7 y 5 sílabas (las líneas vacías se ignoran).
- Diptongos y triptongos (`ciu-dad`, `buey`, `a-ve-ri-guáis`), hiatos (`po-e-ta`, `pa-ís`, `bú-ho`), «h» intercalada (`prohi-bi-do`), «u» muda de que/qui/gue/gui, «güe/güi», «y» vocal (`hoy`, `rey`, `y`).
- Sinalefas entre palabras (`vie-jo‿es-tan-que`), también con h muda (`oh‿al-ma`). No se aplican por defecto tras pausa fuerte (. ; : ! ? —), ante «hie-/hue-» ni si juntarían más de tres vocales. Cada sinalefa se puede hacer o deshacer con un clic.
- Diéresis poética escribiendo `ü`/`ï` (`sü-a-ve`).
- Modo *métrico* opcional con la ley del acento final (aguda +1, esdrújula −1).

**Lectura poética** — `js/poetica.js`
- **Estación (kigo)**: diccionario de palabras por estación comparadas por familia (raíz): «cálido» reconoce cálida, calidez o calidísimo. Cada palabra tiene un peso: un kigo claro (1) fija la estación; las de ambiente («cálido», «lluvia», «tibio») suman pistas y permiten deducir una estación implícita. Avisa si la estación es ambigua o si mezclas dos kigo de estaciones distintas.
- **Corte y contraste**: pausas marcadas (— : ; punto), giros («pero», «de pronto»), negación en el último verso, exclamaciones («¡zas!») y pares de opuestos que crean contradicción (frío/calor, luz/sombra, quietud/movimiento…).
- **Coherencia**: una sola estación, versos que no acaban en artículo o preposición, sin repeticiones.
- **Imagen concreta**: señala abstracciones («alma», «tristeza»), juicios («hermoso», «triste») y comparaciones con «como»; lista los sentidos presentes.
- **Momento presente**: detecta pretéritos, futuros y palabras de recuerdo («ayer», «recuerdo»).
- **Rima y voz** (complementario): rima consonante o asonante entre versos y uso de la primera persona.

Son heurísticas: aciertan en los casos claros y pueden equivocarse en los ambiguos. Los diccionarios están al principio de `js/poetica.js` y se pueden ampliar.

## Galería — `galeria.html`, `server.js`

- Sólo admite haikus que cumplen **todo**: 3 versos de 5·7·5, los cinco criterios poéticos y sin rima consonante. El servidor lo valida con el mismo código que el navegador (`js/evaluar.js`).
- **Sin repetidos**: cada haiku tiene una huella (texto sin tildes, mayúsculas, signos ni espacios extra) con restricción `UNIQUE`; «Nieve en el techo.» y «nieve en el techo» son el mismo.
- **SQLite** en `data/haikus.db`: tabla `haikus`, tabla `etiquetas` (faceta/valor) e índice **FTS5** para buscar por palabras sin distinguir tildes y por prefijo («hoj» encuentra «hojas»).
- **Filtros** combinables: estación, tipo de corte (corte, giro, contradicción), contraste (frío/calor…), sentido (vista, oído…) y recurso métrico (sinalefa, hiato, diptongo, diéresis). Cada filtro muestra cuántos resultados daría con el resto de filtros aplicados.
- **Paginación** de 9 en 9. Búsqueda, filtros y página viven en la URL: se pueden compartir y el botón Atrás funciona.
- Elegir una estación aplica su tema. «Analizar ›» abre el haiku en el comprobador, y desde el comprobador «Guardar en la galería» aparece cuando un haiku cumple todo.
- Por defecto se carga con los haikus originales de `data/semilla.js` (validados uno a uno). Con `HAIKU_SEMILLA=0` la galería empieza vacía, como en `deploy/docker-compose.yml`.

**Compresión**: no se comprime. Un haiku ocupa unos 55 bytes; deflate y brotli lo agrandan (56-61 B) y con un diccionario sólo se ahorran 5-8 bytes, a cambio de perder el índice de búsqueda.

**Protección anti-bots**:
- Guardar un haiku exige un token de Cloudflare Turnstile cuando el servidor tiene `TURNSTILE_SECRET` (sin él, en desarrollo, no se pide).
- Límites por IP (tomada de `CF-Connecting-IP`): 5 envíos cada 10 min, 60 haikus nuevos por hora en total y 120 lecturas de la API por minuto. Al superarlos responde 429 con `Retry-After`.
- `robots.txt` cierra `/api/` y veta los rastreadores de IA conocidos; en Cloudflare, reglas WAF bloquean esos rastreadores y piden un desafío a los clientes que no son bots verificados.

**SEO**: título y descripción por página, `canonical`, Open Graph, datos estructurados (JSON-LD), `favicon.svg`, `robots.txt` y `sitemap.xml` generados por el servidor, y la primera página de la galería ya renderizada en el HTML para los buscadores.

**API**: `GET /api/haikus?q=&estacion=&corte=&contraste=&sentido=&recurso=&pagina=&por=` y `POST /api/haikus {"texto": "..."}` (201 creado, 409 repetido, 422 no cumple).

## Pruebas

```powershell
node test/silabas.test.js
```

```powershell
node test/poetica.test.js
```

```powershell
node test/galeria.test.js
```
