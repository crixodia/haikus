/*
 * server.js — Servidor de la app y de la galería de haikus. Sin dependencias:
 * usa node:http y node:sqlite (Node 22.13+ / 24).
 *
 *   node server.js            → http://localhost:5173
 *   PORT=8080 node server.js  → otro puerto
 *   HAIKU_DB=ruta.db          → otra base de datos
 *   HOST=0.0.0.0              → interfaz en la que escucha (por defecto, todas)
 *   HAIKU_SEMILLA=0           → no cargar los haikus de ejemplo (galería vacía)
 *   SITIO_URL=https://…       → URL pública (canonical, sitemap); si falta, se deduce de la petición
 *   TURNSTILE_SITEKEY / TURNSTILE_SECRET → exigir Cloudflare Turnstile para guardar haikus
 *
 * API
 *   GET  /api/haikus?q=&estacion=&corte=&contraste=&sentido=&recurso=&pagina=1&por=9
 *        → { items, total, pagina, paginas, por, facetas }
 *   GET  /api/salud   → { ok, haikus }  (comprobación de salud del contenedor)
 *   POST /api/haikus  { "texto": "verso\nverso\nverso" }
 *        → 201 { id } · 409 { error, id } si ya existe · 422 { error, fallos } si no cumple
 *
 * Almacenamiento: texto plano. Un haiku ocupa unos 55 bytes; deflate y brotli lo
 * agrandan (56-61 B) y ni con diccionario se ahorran más de 5-8 bytes, a cambio de
 * no poder indexarlo con FTS5. Por eso no se comprime.
 */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { evaluar } = require('./js/evaluar.js');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 5173;
const HOST = process.env.HOST || undefined; // sin valor: todas las interfaces (lo que necesita un contenedor)
const DB_PATH = process.env.HAIKU_DB || path.join(ROOT, 'data', 'haikus.db');
// Los haikus de ejemplo se cargan salvo que se desactive (0, no, false, off).
const SITIO = (process.env.SITIO_URL || '').replace(/\/+$/, '');
const TURNSTILE_SITEKEY = process.env.TURNSTILE_SITEKEY || '';
const TURNSTILE_SECRET = process.env.TURNSTILE_SECRET || '';
const SEMBRAR = !/^(0|no|false|off)$/i.test(process.env.HAIKU_SEMILLA || '');
const FACETAS = ['corte', 'contraste', 'sentido', 'recurso'];
const POR_DEFECTO = 9, MAX_POR = 48;

/* ---------- Base de datos ---------- */

function abrirDB(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS haikus (
      id       INTEGER PRIMARY KEY,
      texto    TEXT NOT NULL,
      huella   TEXT NOT NULL UNIQUE,          -- impide repetidos (sin tildes, signos ni mayúsculas)
      estacion TEXT NOT NULL,
      creado   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS haikus_por_estacion ON haikus(estacion);

    -- Rasgos de cada haiku: corte, contraste, sentido y recurso métrico.
    CREATE TABLE IF NOT EXISTS etiquetas (
      haiku_id INTEGER NOT NULL REFERENCES haikus(id) ON DELETE CASCADE,
      faceta   TEXT NOT NULL,
      valor    TEXT NOT NULL,
      PRIMARY KEY (haiku_id, faceta, valor)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS etiquetas_por_valor ON etiquetas(faceta, valor, haiku_id);

    -- Búsqueda por palabras: sin distinguir tildes ni mayúsculas.
    CREATE VIRTUAL TABLE IF NOT EXISTS haikus_fts USING fts5(
      texto, content='haikus', content_rowid='id', tokenize='unicode61 remove_diacritics 2'
    );
    CREATE TRIGGER IF NOT EXISTS haikus_ai AFTER INSERT ON haikus BEGIN
      INSERT INTO haikus_fts(rowid, texto) VALUES (new.id, new.texto);
    END;
    CREATE TRIGGER IF NOT EXISTS haikus_ad AFTER DELETE ON haikus BEGIN
      INSERT INTO haikus_fts(haikus_fts, rowid, texto) VALUES ('delete', old.id, old.texto);
    END;
  `);
  return db;
}

/** Valida e inserta. Devuelve { estado: 'creado' | 'repetido' | 'invalido', id?, fallos? }. */
function insertar(db, texto) {
  const r = evaluar(texto);
  if (!r.ok) return { estado: 'invalido', fallos: r.fallos };
  const previo = db.prepare('SELECT id FROM haikus WHERE huella = ?').get(r.huella);
  if (previo) return { estado: 'repetido', id: previo.id };

  db.exec('BEGIN');
  try {
    const { lastInsertRowid } = db.prepare('INSERT INTO haikus (texto, huella, estacion) VALUES (?, ?, ?)')
      .run(r.lineas.join('\n'), r.huella, r.facetas.estacion[0]);
    const id = Number(lastInsertRowid);
    const et = db.prepare('INSERT OR IGNORE INTO etiquetas (haiku_id, faceta, valor) VALUES (?, ?, ?)');
    for (const f of FACETAS) for (const v of r.facetas[f] || []) et.run(id, f, v);
    db.exec('COMMIT');
    return { estado: 'creado', id };
  } catch (e) {
    db.exec('ROLLBACK');
    if (/UNIQUE/i.test(e.message)) return { estado: 'repetido' };
    throw e;
  }
}

/** Carga los haikus de semilla que falten (es idempotente: los repetidos se ignoran). */
function sembrar(db, lista) {
  const res = { creados: 0, repetidos: 0, invalidos: [] };
  for (const texto of lista) {
    const r = insertar(db, texto);
    if (r.estado === 'creado') res.creados++;
    else if (r.estado === 'repetido') res.repetidos++;
    else res.invalidos.push({ texto, fallos: r.fallos });
  }
  return res;
}

// «otoño viej» → '"otoño"* "viej"*' (todas las palabras, como prefijo).
function consultaFts(q) {
  const toks = (String(q || '').normalize('NFC').match(/[\p{L}\p{N}]+/gu) || []).slice(0, 8);
  return toks.length ? toks.map((t) => `"${t}"*`).join(' ') : null;
}

// Construye el WHERE con todos los filtros salvo `excluir` (para contar las facetas).
function filtros(p, excluir) {
  const where = [], args = [];
  if (p.estacion && excluir !== 'estacion') { where.push('h.estacion = ?'); args.push(p.estacion); }
  for (const f of FACETAS) {
    if (p[f] && excluir !== f) {
      where.push('h.id IN (SELECT haiku_id FROM etiquetas WHERE faceta = ? AND valor = ?)');
      args.push(f, p[f]);
    }
  }
  const m = consultaFts(p.q);
  if (m) { where.push('h.id IN (SELECT rowid FROM haikus_fts WHERE haikus_fts MATCH ?)'); args.push(m); }
  return { sql: where.length ? 'WHERE ' + where.join(' AND ') : '', args };
}

function listar(db, p) {
  const por = Math.min(MAX_POR, Math.max(1, parseInt(p.por, 10) || POR_DEFECTO));
  const w = filtros(p);
  const total = db.prepare(`SELECT COUNT(*) AS n FROM haikus h ${w.sql}`).get(...w.args).n;
  const paginas = Math.max(1, Math.ceil(total / por));
  const pagina = Math.min(paginas, Math.max(1, parseInt(p.pagina, 10) || 1));

  const filas = db.prepare(`SELECT h.id, h.texto, h.estacion, h.creado FROM haikus h ${w.sql}
    ORDER BY h.id DESC LIMIT ? OFFSET ?`).all(...w.args, por, (pagina - 1) * por);

  const items = filas.map((f) => ({ id: f.id, lineas: f.texto.split('\n'), estacion: f.estacion, creado: f.creado, etiquetas: {} }));
  if (items.length) {
    const porId = new Map(items.map((it) => [it.id, it]));
    const marcas = items.map(() => '?').join(',');
    for (const e of db.prepare(`SELECT haiku_id, faceta, valor FROM etiquetas WHERE haiku_id IN (${marcas}) ORDER BY faceta, valor`).all(...items.map((it) => it.id))) {
      const et = porId.get(e.haiku_id).etiquetas;
      (et[e.faceta] = et[e.faceta] || []).push(e.valor);
    }
  }

  // Recuento por faceta con el resto de filtros aplicados (búsqueda facetada).
  const facetas = {};
  const we = filtros(p, 'estacion');
  facetas.estacion = db.prepare(`SELECT h.estacion AS valor, COUNT(*) AS n FROM haikus h ${we.sql}
    GROUP BY h.estacion ORDER BY n DESC, valor`).all(...we.args);
  for (const f of FACETAS) {
    const wf = filtros(p, f);
    facetas[f] = db.prepare(`SELECT e.valor, COUNT(*) AS n FROM etiquetas e JOIN haikus h ON h.id = e.haiku_id
      ${wf.sql ? wf.sql + ' AND' : 'WHERE'} e.faceta = ? GROUP BY e.valor ORDER BY n DESC, e.valor`).all(...wf.args, f);
  }
  return { items, total, pagina, paginas, por, facetas };
}

/* ---------- HTTP ---------- */

const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const PUBLICO = /^\/(?:[\w-]+\.html|favicon\.svg|css\/[\w-]+\.css|js\/[\w-]+\.js)$/; // nada de data/, test/ ni server.js

/*
 * Caché: las páginas enlazan CSS/JS con «?v=<huella del contenido>». Así un despliegue
 * nuevo cambia las URL y ni Cloudflare ni el navegador sirven archivos viejos.
 * El HTML no se guarda en caché; los recursos con la versión vigente, un año.
 */
const ENLACE = /(\s(?:src|href)=")((?:css\/[\w-]+\.css|js\/[\w-]+\.js))"/g;
function version() {
  const h = crypto.createHash('sha256');
  for (const dir of ['css', 'js']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir)).sort()) h.update(f).update(fs.readFileSync(path.join(ROOT, dir, f)));
  }
  return h.digest('hex').slice(0, 10);
}

/* ---------- Protección anti-bots ---------- */

// IP real del visitante: cloudflared la pasa en CF-Connecting-IP.
const ipDe = (req) => String(req.headers['cf-connecting-ip'] || '').trim() || req.socket.remoteAddress || '?';

// Ventana deslizante en memoria: devuelve 0 si se permite o los segundos que faltan.
function limitador(max, ventanaMs) {
  const golpes = new Map();
  return (clave) => {
    const ahora = Date.now();
    const lista = (golpes.get(clave) || []).filter((t) => ahora - t < ventanaMs);
    if (lista.length >= max) { golpes.set(clave, lista); return Math.ceil((ventanaMs - (ahora - lista[0])) / 1000); }
    lista.push(ahora);
    golpes.set(clave, lista);
    if (golpes.size > 10000) for (const [k, v] of golpes) if (!v.length || ahora - v[v.length - 1] > ventanaMs) golpes.delete(k);
    return 0;
  };
}

// Comprueba el token de Turnstile con Cloudflare. Sin secreto configurado (desarrollo) se omite.
async function verificarTurnstile(token, ip) {
  if (!TURNSTILE_SECRET) return true;
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: new URLSearchParams({ secret: TURNSTILE_SECRET, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(8000)
    });
    const j = await r.json();
    return j.success === true && (!j.action || j.action === 'guardar');
  } catch (e) {
    console.warn('Turnstile no respondió:', e.message);
    return false;
  }
}

/* ---------- SEO ---------- */

const escHtml = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slugEstacion = (e) => String(e).normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, '-');

function baseUrl(req) {
  if (SITIO) return SITIO;
  const https = /https/.test(String(req.headers['x-forwarded-proto'] || req.headers['cf-visitor'] || ''));
  return (https ? 'https://' : 'http://') + String(req.headers.host || 'localhost').replace(/[^\w.:\-\[\]]/g, '');
}

// Primera vista de la galería ya en el HTML: la ven los buscadores y quien no tiene JavaScript.
function prerenderGaleria(html, db, url) {
  const p = Object.fromEntries(url.searchParams);
  const d = listar(db, { ...p, por: 9 });
  const tarjetas = d.items.map((h) => {
    const tags = [...(h.etiquetas.contraste || []), ...(h.etiquetas.sentido || []).map((x) => 'sentido: ' + x)];
    return `<article class="haiku s-borde-${slugEstacion(h.estacion)}"><p class="versos">${h.lineas.map(escHtml).join('<br>')}</p>` +
      `<footer><span class="season s-${escHtml(h.estacion.replace(/\s/g, '-'))}">${escHtml(h.estacion)}</span>` +
      tags.map((t) => `<span class="tag">${escHtml(t)}</span>`).join('') +
      `<a class="abrir" href="index.html?texto=${encodeURIComponent(h.lineas.join('\n'))}">Analizar ›</a></footer></article>`;
  }).join('');
  const vacio = '<p class="vacio">Todavía no hay haikus. <a href="index.html">Escribe el primero en el comprobador</a>: si cumple todos los criterios, podrás guardarlo aquí.</p>';
  let paginas = '';
  if (d.paginas > 1) {
    for (let n = 1; n <= d.paginas; n++) paginas += n === d.pagina ? `<span aria-current="page">${n}</span> ` : `<a href="galeria.html?pagina=${n}">${n}</a> `;
  }
  html = html
    .replace('<p class="meta" id="meta" aria-live="polite"></p>', `<p class="meta" id="meta" aria-live="polite">${d.total ? `${d.total} haiku${d.total === 1 ? '' : 's'} · página ${d.pagina} de ${d.paginas}` : ''}</p>`)
    .replace('<div class="haikus" id="haikus"></div>', `<div class="haikus" id="haikus">${tarjetas || (d.total ? '' : vacio)}</div>`)
    .replace('<nav class="paginas" id="paginas" aria-label="Páginas"></nav>', `<nav class="paginas" id="paginas" aria-label="Páginas">${paginas}</nav>`);
  if (d.pagina > 1) html = html.replace(/(<link rel="canonical" href="[^"]*galeria\.html)"/, `$1?pagina=${d.pagina}"`);
  return html;
}

function robots(base) {
  // Rastreadores de IA que recopilan contenido para entrenar modelos (también se bloquean en Cloudflare).
  const ia = ['GPTBot', 'ChatGPT-User', 'OAI-SearchBot', 'ClaudeBot', 'Claude-Web', 'anthropic-ai', 'CCBot', 'Google-Extended',
    'Applebot-Extended', 'PerplexityBot', 'Bytespider', 'Amazonbot', 'meta-externalagent', 'FacebookBot', 'cohere-ai', 'Diffbot', 'Omgilibot'];
  return `User-agent: *\nAllow: /\nDisallow: /api/\n\n${ia.map((b) => `User-agent: ${b}`).join('\n')}\nDisallow: /\n\nSitemap: ${base}/sitemap.xml\n`;
}

function sitemap(base, db) {
  const ultimo = db.prepare('SELECT MAX(creado) AS c FROM haikus').get().c;
  const lastmod = ultimo ? `<lastmod>${String(ultimo).slice(0, 10)}</lastmod>` : '';
  const url = (loc, extra = '') => `  <url><loc>${escHtml(base + loc)}</loc>${extra}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${url('/')}\n${url('/galeria.html', lastmod)}\n</urlset>\n`;
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function leerCuerpo(req, limite = 4096) {
  return new Promise((resolve, reject) => {
    let datos = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { datos += c; if (datos.length > limite) { reject(Object.assign(new Error('Cuerpo demasiado grande'), { status: 413 })); req.destroy(); } });
    req.on('end', () => resolve(datos));
    req.on('error', reject);
  });
}

function crearServidor(db) {
  const envíosPorIp = limitador(5, 10 * 60 * 1000);   // guardar: 5 intentos cada 10 min por IP
  const envíosGlobal = limitador(60, 60 * 60 * 1000); // y como mucho 60 por hora en total
  const lecturasPorIp = limitador(120, 60 * 1000);    // API de lectura: 120 peticiones por minuto por IP
  const demasiadas = (res, seg, msg) => {
    res.setHeader('Retry-After', String(seg));
    return json(res, 429, { error: msg || `Demasiadas peticiones. Prueba de nuevo en ${seg} s.` });
  };

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname === '/api/salud') {
        return json(res, 200, { ok: true, haikus: db.prepare('SELECT COUNT(*) AS n FROM haikus').get().n });
      }
      if (url.pathname === '/api/haikus') {
        const ip = ipDe(req);
        if (req.method === 'GET') {
          const seg = lecturasPorIp(ip);
          if (seg) return demasiadas(res, seg);
          return json(res, 200, listar(db, Object.fromEntries(url.searchParams)));
        }
        if (req.method === 'POST') {
          const seg = envíosPorIp(ip);
          if (seg) return demasiadas(res, seg, `Has enviado muchos haikus seguidos. Prueba de nuevo en ${Math.ceil(seg / 60)} min.`);
          let cuerpo;
          try { cuerpo = JSON.parse(await leerCuerpo(req)); } catch (e) { return json(res, e.status || 400, { error: e.status ? e.message : 'JSON no válido' }); }
          if (typeof (cuerpo && cuerpo.texto) !== 'string') return json(res, 400, { error: 'Falta «texto».' });
          if (!(await verificarTurnstile(cuerpo.turnstile, ip))) return json(res, 403, { error: 'No se pudo verificar que eres una persona. Recarga la página e inténtalo de nuevo.' });
          const global = envíosGlobal('todos');
          if (global) return demasiadas(res, global, 'La galería recibe muchos haikus ahora mismo. Prueba de nuevo más tarde.');
          const r = insertar(db, cuerpo.texto);
          if (r.estado === 'creado') return json(res, 201, { id: r.id });
          if (r.estado === 'repetido') return json(res, 409, { error: 'Ese haiku ya está en la galería.', id: r.id });
          return json(res, 422, { error: 'No cumple todos los criterios.', fallos: r.fallos });
        }
        res.writeHead(405, { Allow: 'GET, POST' }); return res.end();
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      if (url.pathname === '/robots.txt' || url.pathname === '/sitemap.xml') {
        const txt = url.pathname === '/robots.txt' ? robots(baseUrl(req)) : sitemap(baseUrl(req), db);
        res.writeHead(200, { 'Content-Type': url.pathname === '/robots.txt' ? 'text/plain; charset=utf-8' : 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
        return res.end(req.method === 'HEAD' ? undefined : txt);
      }
      if (url.pathname === '/favicon.ico') { res.writeHead(301, { Location: '/favicon.svg' }); return res.end(); }
      const ruta = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
      if (!PUBLICO.test(ruta)) { res.writeHead(404); return res.end('No encontrado'); }
      fs.readFile(path.join(ROOT, ruta), (err, datos) => {
        if (err) { res.writeHead(404); return res.end('No encontrado'); }
        try {
        const ext = path.extname(ruta);
        let cache = 'no-cache';
        if (ext === '.html') {
          const v = version();
          let html = datos.toString('utf8').replace(ENLACE, (_, a, ref) => `${a}${ref}?v=${v}"`).replaceAll('%SITIO%', baseUrl(req));
          if (TURNSTILE_SITEKEY) html = html.replace('</head>', `  <meta name="turnstile-sitekey" content="${escHtml(TURNSTILE_SITEKEY)}">\n</head>`);
          if (ruta === '/galeria.html') html = prerenderGaleria(html, db, url);
          datos = Buffer.from(html);
        } else if (url.searchParams.get('v') === version()) {
          cache = 'public, max-age=31536000, immutable';
        }
        res.writeHead(200, { 'Content-Type': TIPOS[ext] || 'application/octet-stream', 'Cache-Control': cache });
        res.end(req.method === 'HEAD' ? undefined : datos);
        } catch (e) {
          console.error(e);
          json(res, 500, { error: 'Error interno' });
        }
      });
    } catch (e) {
      console.error(e);
      json(res, 500, { error: 'Error interno' });
    }
  });
}

if (require.main === module) {
  const db = abrirDB(DB_PATH);
  if (SEMBRAR) {
    const s = sembrar(db, require('./data/semilla.js'));
    if (s.creados) console.log(`Semilla: ${s.creados} haikus añadidos.`);
    s.invalidos.forEach((x) => console.warn(`Semilla descartada: ${JSON.stringify(x.texto)} → ${x.fallos.join('; ')}`));
  } else {
    console.log('Semilla desactivada (HAIKU_SEMILLA=0).');
  }
  const servidor = crearServidor(db).listen(PORT, HOST, () => console.log(`Comprobador y galería en http://localhost:${PORT}`));

  // Parada ordenada (docker stop envía SIGTERM; como PID 1, Node no lo atiende por sí solo):
  // deja de aceptar conexiones, termina las abiertas y cierra la base de datos.
  let parando = false;
  const parar = (senal) => {
    if (parando) return;
    parando = true;
    console.log(`${senal} recibido: cerrando…`);
    servidor.close(() => { db.close(); process.exit(0); });
    servidor.closeIdleConnections();
    setTimeout(() => { db.close(); process.exit(0); }, 5000).unref();
  };
  process.on('SIGTERM', () => parar('SIGTERM'));
  process.on('SIGINT', () => parar('SIGINT'));
}

module.exports = { abrirDB, insertar, sembrar, listar, consultaFts, crearServidor };
