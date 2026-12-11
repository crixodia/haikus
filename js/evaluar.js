/*
 * evaluar.js — Veredicto completo de un haiku, compartido por el navegador y el servidor.
 *
 * Un haiku entra en la galería sólo si:
 *  - tiene 3 versos de 5, 7 y 5 sílabas (conteo fonológico con las sinalefas por defecto);
 *  - cumple los 5 criterios poéticos (estación, corte, coherencia, imagen, presente);
 *  - no rima en consonante.
 *
 * También calcula las facetas por las que se filtra la galería y la «huella»
 * que impide guardar dos veces el mismo poema.
 */
(function (root) {
  'use strict';

  const req = typeof require === 'function';
  const Silabas = root.Silabas || (req ? require('./silabas.js') : null);
  const Poetica = root.Poetica || (req ? require('./poetica.js') : null);
  const TARGET = [5, 7, 5];

  function lineas(texto) {
    return String(texto || '').split(/\r?\n/).map((l) => l.trim().replace(/\s+/g, ' ')).filter(Boolean);
  }

  /** Huella para detectar repetidos: sin tildes, mayúsculas, signos ni espacios extra. */
  function huella(texto) {
    return lineas(texto).join(' ')
      .normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  function recursos(metrica, ls) {
    const r = [];
    const piezas = metrica.flatMap((l) => l.groups.flat());
    if (metrica.some((l) => l.groups.some((g) => g.length > 1))) r.push('sinalefa');
    if (piezas.some((p) => p.hiatusBefore)) r.push('hiato');
    if (piezas.some((p) => p.kind === 'diptongo')) r.push('diptongo');
    if (piezas.some((p) => p.kind === 'triptongo')) r.push('triptongo');
    if (/(?<![gq])ü|ï/i.test(ls.join(' '))) r.push('diéresis');
    return r;
  }

  function evaluar(texto) {
    const ls = lineas(texto);
    const metrica = ls.map((l) => Silabas.analyzeLine(l));
    const conteos = metrica.map((m) => m.count);
    const fallos = [];
    if (ls.length !== 3) fallos.push(`Tiene ${ls.length} versos; un haiku tiene 3.`);
    conteos.slice(0, 3).forEach((c, i) => { if (c !== TARGET[i]) fallos.push(`Verso ${i + 1}: ${c} sílabas en vez de ${TARGET[i]}.`); });

    const poe = ls.length ? Poetica.analyze(ls) : null;
    if (poe) {
      poe.criteria.forEach((c) => { if (c.status !== 'ok') fallos.push(`${c.title}: ${c.verdict}`); });
      if (poe.extra.status !== 'ok') fallos.push(`${poe.extra.title}: ${poe.extra.verdict}`);
    }

    const facetas = poe ? Object.assign({}, poe.facets, { recurso: recursos(metrica, ls) }) : {};
    return { ok: !!poe && fallos.length === 0, lineas: ls, conteos, fallos, facetas, huella: huella(texto) };
  }

  const api = { evaluar, huella, lineas };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Evaluar = api;
})(typeof window !== 'undefined' ? window : globalThis);
