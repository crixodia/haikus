/* galeria.js — Búsqueda, filtros por criterio y paginación de la galería. */
(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const POR = 9;

  // Filtros en el orden en que se muestran.
  const FILTROS = [
    { clave: 'estacion', nombre: 'Estación' },
    { clave: 'corte', nombre: 'Corte' },
    { clave: 'contraste', nombre: 'Contraste' },
    { clave: 'sentido', nombre: 'Sentido' },
    { clave: 'recurso', nombre: 'Recurso métrico' }
  ];

  // Estado = URL: se puede compartir, recargar y volver atrás.
  function leerEstado() {
    const p = new URLSearchParams(location.search);
    const e = { q: p.get('q') || '', pagina: Math.max(1, parseInt(p.get('pagina'), 10) || 1) };
    FILTROS.forEach((f) => { e[f.clave] = p.get(f.clave) || ''; });
    return e;
  }
  let estado = leerEstado();

  function aUrl(e) {
    const p = new URLSearchParams();
    if (e.q) p.set('q', e.q);
    FILTROS.forEach((f) => { if (e[f.clave]) p.set(f.clave, e[f.clave]); });
    if (e.pagina > 1) p.set('pagina', e.pagina);
    const qs = p.toString();
    return qs ? '?' + qs : location.pathname;
  }

  /* ---------- Pintado ---------- */

  // Resalta las palabras buscadas (por prefijo y sin tener en cuenta las tildes).
  const sinTildes = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  function resaltar(linea, q) {
    const toks = (sinTildes(q).match(/[\p{L}\p{N}]+/gu) || []);
    if (!toks.length) return esc(linea);
    const base = sinTildes(linea);
    const marcas = [];
    const re = /[\p{L}\p{N}]+/gu;
    let m;
    while ((m = re.exec(base))) if (toks.some((t) => m[0].startsWith(t))) marcas.push([m.index, m.index + m[0].length]);
    let out = '', i = 0;
    for (const [a, b] of marcas) { out += esc(linea.slice(i, a)) + '<mark>' + esc(linea.slice(a, b)) + '</mark>'; i = b; }
    return out + esc(linea.slice(i));
  }

  function tarjeta(h) {
    const et = h.etiquetas;
    const tags = [...(et.contraste || []), ...(et.sentido || []).map((s) => 'sentido: ' + s)];
    const abrir = 'index.html?texto=' + encodeURIComponent(h.lineas.join('\n'));
    return `<article class="haiku s-borde-${Tema.slug(h.estacion)}">
      <p class="versos">${h.lineas.map((l) => resaltar(l, estado.q)).join('<br>')}</p>
      <footer>
        <span class="season s-${esc(h.estacion.replace(/\s/g, '-'))}">${esc(h.estacion)}</span>
        ${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
        <a class="abrir" href="${abrir}" title="Ver su análisis en el comprobador">Analizar ›</a>
      </footer>
    </article>`;
  }

  function pintarFiltros(facetas) {
    $('#filtros').innerHTML = FILTROS.map((f) => {
      const opciones = (facetas[f.clave] || []).slice();
      // El valor elegido sigue visible aunque ya no tenga resultados.
      if (estado[f.clave] && !opciones.some((o) => o.valor === estado[f.clave])) opciones.unshift({ valor: estado[f.clave], n: 0 });
      return `<label class="filtro${estado[f.clave] ? ' activo' : ''}"><span>${f.nombre}</span>
        <select data-clave="${f.clave}">
          <option value="">Todos</option>
          ${opciones.map((o) => `<option value="${esc(o.valor)}"${o.valor === estado[f.clave] ? ' selected' : ''}>${esc(o.valor)} (${o.n})</option>`).join('')}
        </select></label>`;
    }).join('') + (hayFiltros() ? '<button type="button" class="limpiar" id="limpiar">Quitar filtros</button>' : '');
  }

  const hayFiltros = () => !!estado.q || FILTROS.some((f) => estado[f.clave]);

  function pintarPaginas(pagina, paginas) {
    if (paginas <= 1) { $('#paginas').innerHTML = ''; return; }
    // 1 … 4 5 6 … 12
    const nums = new Set([1, paginas, pagina - 1, pagina, pagina + 1].filter((n) => n >= 1 && n <= paginas));
    const lista = [...nums].sort((a, b) => a - b);
    let html = `<button type="button" data-pagina="${pagina - 1}"${pagina === 1 ? ' disabled' : ''} aria-label="Página anterior">‹</button>`;
    lista.forEach((n, i) => {
      if (i && n - lista[i - 1] > 1) html += '<span class="hueco">…</span>';
      html += `<button type="button" data-pagina="${n}"${n === pagina ? ' aria-current="page"' : ''}>${n}</button>`;
    });
    html += `<button type="button" data-pagina="${pagina + 1}"${pagina === paginas ? ' disabled' : ''} aria-label="Página siguiente">›</button>`;
    $('#paginas').innerHTML = html;
  }

  /* ---------- Carga ---------- */

  let peticion = 0;
  async function cargar({ historial = false } = {}) {
    const mia = ++peticion;
    const p = new URLSearchParams({ por: POR, pagina: estado.pagina });
    if (estado.q) p.set('q', estado.q);
    FILTROS.forEach((f) => { if (estado[f.clave]) p.set(f.clave, estado[f.clave]); });
    $('#haikus').setAttribute('aria-busy', 'true');
    try {
      const res = await fetch('/api/haikus?' + p);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const d = await res.json();
      if (mia !== peticion) return; // llegó otra búsqueda más reciente
      estado.pagina = d.pagina;
      const url = aUrl(estado);
      if (historial) history.pushState(null, '', url); else history.replaceState(null, '', url);

      Tema.aplicar(estado.estacion || null);
      pintarFiltros(d.facetas);
      $('#meta').textContent = d.total
        ? `${d.total} haiku${d.total === 1 ? '' : 's'} · página ${d.pagina} de ${d.paginas}`
        : '';
      $('#haikus').innerHTML = d.items.length
        ? d.items.map(tarjeta).join('')
        : hayFiltros()
          ? '<p class="vacio">Ningún haiku coincide. Prueba con otras palabras o quita algún filtro.</p>'
          : '<p class="vacio">Todavía no hay haikus. <a href="index.html">Escribe el primero en el comprobador</a>: si cumple todos los criterios, podrás guardarlo aquí.</p>';
      pintarPaginas(d.pagina, d.paginas);
    } catch (e) {
      $('#haikus').innerHTML = '<p class="vacio">No se pudo cargar la galería. ¿Está en marcha el servidor (<code>node server.js</code>)?</p>';
      $('#meta').textContent = '';
    } finally {
      $('#haikus').removeAttribute('aria-busy');
    }
  }

  /* ---------- Eventos ---------- */

  const q = $('#q');
  q.value = estado.q;
  let t = null;
  q.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => { estado.q = q.value.trim(); estado.pagina = 1; cargar(); }, 250);
  });

  $('#filtros').addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-clave]');
    if (!sel) return;
    estado[sel.dataset.clave] = sel.value;
    estado.pagina = 1;
    cargar({ historial: true });
  });
  $('#filtros').addEventListener('click', (e) => {
    if (e.target.id !== 'limpiar') return;
    estado = { q: '', pagina: 1 };
    FILTROS.forEach((f) => { estado[f.clave] = ''; });
    q.value = '';
    cargar({ historial: true });
  });

  $('#paginas').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-pagina]');
    if (!b || b.disabled) return;
    estado.pagina = +b.dataset.pagina;
    cargar({ historial: true }).then(() => $('.buscador').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  });

  window.addEventListener('popstate', () => { estado = leerEstado(); q.value = estado.q; cargar(); });

  Tema.ambiente();
  cargar();
})();
