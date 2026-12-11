/*
 * server.js — Servidor de la app y de la galería de haikus. Sin dependencias:
 * usa node:http y node:sqlite (Node 22.13+ / 24).
 *
 *   node server.js            → http://localhost:5173
 *   PORT=8080 node server.js  → otro puerto
 *   HAIKU_DB=ruta.db          → otra base de datos
 *   HOST=0.0.0.0              → interfaz en la que escucha (por defecto, todas)
 *   HAIKU_SEMILLA=0           → no cargar los haikus de ejemplo (galería vacía)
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
const PUBLICO = /^\/(?:[\w-]+\.html|css\/[\w-]+\.css|js\/[\w-]+\.js)$/; // nada de data/, test/ ni server.js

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
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname === '/api/salud') {
        return json(res, 200, { ok: true, haikus: db.prepare('SELECT COUNT(*) AS n FROM haikus').get().n });
      }
      if (url.pathname === '/api/haikus') {
        if (req.method === 'GET') return json(res, 200, listar(db, Object.fromEntries(url.searchParams)));
        if (req.method === 'POST') {
          let cuerpo;
          try { cuerpo = JSON.parse(await leerCuerpo(req)); } catch (e) { return json(res, e.status || 400, { error: e.status ? e.message : 'JSON no válido' }); }
          if (typeof (cuerpo && cuerpo.texto) !== 'string') return json(res, 400, { error: 'Falta «texto».' });
          const r = insertar(db, cuerpo.texto);
          if (r.estado === 'creado') return json(res, 201, { id: r.id });
          if (r.estado === 'repetido') return json(res, 409, { error: 'Ese haiku ya está en la galería.', id: r.id });
          return json(res, 422, { error: 'No cumple todos los criterios.', fallos: r.fallos });
        }
        res.writeHead(405, { Allow: 'GET, POST' }); return res.end();
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      const ruta = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
      if (!PUBLICO.test(ruta)) { res.writeHead(404); return res.end('No encontrado'); }
      fs.readFile(path.join(ROOT, ruta), (err, datos) => {
        if (err) { res.writeHead(404); return res.end('No encontrado'); }
        const ext = path.extname(ruta);
        let cache = 'no-cache';
        if (ext === '.html') {
          const v = version();
          datos = Buffer.from(datos.toString('utf8').replace(ENLACE, (_, a, ref) => `${a}${ref}?v=${v}"`));
        } else if (url.searchParams.get('v') === version()) {
          cache = 'public, max-age=31536000, immutable';
        }
        res.writeHead(200, { 'Content-Type': TIPOS[ext] || 'application/octet-stream', 'Cache-Control': cache });
        res.end(req.method === 'HEAD' ? undefined : datos);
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
