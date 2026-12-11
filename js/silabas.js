/*
 * silabas.js — Silabeo fonológico del español orientado a la métrica del haiku.
 *
 * Reglas que aplica:
 *  - Vocales fuertes (a, e, o) y débiles (i, u). La «y» final o aislada es vocal débil.
 *  - Diptongo: débil + fuerte, fuerte + débil o débil + débil (ai, ue, iu, ui…).
 *  - Triptongo: débil + fuerte + débil (buey, averiguáis, Paraguay).
 *  - Hiato: fuerte + fuerte (po-e-ta) o débil acentuada junto a fuerte (pa-ís, ba-úl).
 *  - La «h» intercalada no impide el diptongo (prohi-bir, rehu-sar).
 *  - La «u» muda de «que, qui, gue, gui» no es vocal; con diéresis (güe, güi) sí.
 *  - Diéresis poética: «ü» o «ï» fuera de güe/güi fuerzan hiato (sü-a-ve, glo-rï-o-so).
 *  - Sinalefa (ligadura entre palabras): vocal final + vocal inicial (también con h muda)
 *    se funden en una sílaba. Se desactiva por defecto tras pausa fuerte, ante
 *    «hie-/hue-» (sonido consonántico) o si juntaría más de tres vocales.
 *  - Ley del acento final (opcional): aguda +1, llana 0, esdrújula −1.
 */
(function (root) {
  'use strict';

  const STRONG = 'aeoáéó';
  const TONIC_WEAK = 'íú';
  const WEAK = 'iuü';
  const ACCENTED = 'áéíóú';
  const VOWEL_CHARS = 'aeiouáéíóúüï';
  const INSEPARABLES = new Set([
    'pr', 'br', 'tr', 'dr', 'cr', 'kr', 'gr', 'fr',
    'pl', 'bl', 'cl', 'kl', 'gl', 'fl', 'tl'
  ]);
  const STRONG_PAUSE = /[.;:!?…—–()[\]]/;

  const isVowelChar = (ch) => !!ch && VOWEL_CHARS.includes(ch);

  // Minúsculas y acentos ajenos al español (à, â…) reducidos a su vocal base.
  // Conserva la longitud para poder mostrar el texto original.
  function normalizeWord(w) {
    return w.toLowerCase()
      .replace(/[àâä]/g, 'a').replace(/[èêë]/g, 'e').replace(/[ìî]/g, 'i')
      .replace(/[òôö]/g, 'o').replace(/[ùû]/g, 'u').replace(/ç/g, 'c');
  }

  /*
   * Divide una palabra en unidades fonológicas: consonantes (C, incluidos los
   * dígrafos ch, ll, rr, qu, gu) y vocales (V) con su clase:
   *   S = fuerte, W = débil átona, T = débil tónica (í, ú), D = con diéresis poética.
   */
  function toUnits(orig) {
    const w = normalizeWord(orig);
    const units = [];
    for (let i = 0; i < w.length; i++) {
      const ch = w[i], n1 = w[i + 1], n2 = w[i + 2];
      const push = (len, k, c) => {
        units.push({ t: w.substr(i, len), o: orig.substr(i, len), k, c });
        i += len - 1;
      };
      if ((ch === 'c' && n1 === 'h') || (ch === 'l' && n1 === 'l') || (ch === 'r' && n1 === 'r')) { push(2, 'C'); continue; }
      if ((ch === 'q' || ch === 'g') && n1 === 'u' && n2 && 'eiéí'.includes(n2)) { push(2, 'C'); continue; }
      if (ch === 'y') { if (isVowelChar(n1)) push(1, 'C'); else push(1, 'V', 'W'); continue; }
      if (STRONG.includes(ch)) { push(1, 'V', 'S'); continue; }
      if (TONIC_WEAK.includes(ch)) { push(1, 'V', 'T'); continue; }
      if (ch === 'ï') { push(1, 'V', 'D'); continue; }
      if (ch === 'ü') {
        const prev = w[i - 1];
        push(1, 'V', (prev === 'g' || prev === 'q') ? 'W' : 'D');
        continue;
      }
      if (WEAK.includes(ch)) { push(1, 'V', 'W'); continue; }
      push(1, 'C');
    }
    return units;
  }

  // ¿Puede la vocal u unirse al núcleo (diptongo/triptongo)?
  function canJoin(nuc, u) {
    if (nuc.v.length >= 3) return false;
    const prev = nuc.v[nuc.v.length - 1];
    const has = (c) => nuc.v.some((x) => x.c === c);
    if (u.c === 'D' || has('D')) return false;          // diéresis: hiato forzado
    if (u.c === 'S' || u.c === 'T') {                    // sólo tras débil átona y sin otra fuerte
      return prev.c === 'W' && !has('S') && !has('T');
    }
    return true;                                         // débil átona: se une siempre
  }

  // Agrupa las vocales en núcleos silábicos.
  function findNuclei(units) {
    const nuclei = [];
    units.forEach((u, i) => {
      if (u.k !== 'V') return;
      const last = nuclei[nuclei.length - 1];
      const gap = last ? i - last.end : Infinity;
      const adjacent = gap === 1 || (gap === 2 && units[i - 1].t === 'h');
      if (last && adjacent && canJoin(last, u)) {
        last.end = i;
        last.v.push(u);
      } else {
        nuclei.push({ start: i, end: i, v: [u], hiatusBefore: !!last && adjacent });
      }
    });
    return nuclei;
  }

  // Cuántas consonantes del grupo intervocálico se quedan en la sílaba anterior.
  function codaLength(units, from, to) {
    const n = to - from + 1;
    if (n <= 1) return 0;
    const pair = (a) => units[a].t + units[a + 1].t;
    if (n === 2) return INSEPARABLES.has(pair(from)) ? 0 : 1;
    if (n === 3) return INSEPARABLES.has(pair(to - 1)) ? 1 : 2;
    return n - 2;
  }

  function stressIndex(nuclei, lw) {
    if (nuclei.length <= 1) return nuclei.length - 1;
    for (let n = 0; n < nuclei.length; n++) {
      if (nuclei[n].v.some((x) => ACCENTED.includes(x.t))) return n;
    }
    const lastCh = lw[lw.length - 1];
    return 'aeiouns'.includes(lastCh) ? nuclei.length - 2 : nuclei.length - 1;
  }

  function analyzeWord(orig) {
    orig = orig.normalize('NFC');
    const units = toUnits(orig);
    const nuclei = findNuclei(units);
    const syllables = [];
    let start = 0;
    nuclei.forEach((nuc, n) => {
      const next = nuclei[n + 1];
      const end = next ? nuc.end + codaLength(units, nuc.end + 1, next.start - 1) : units.length - 1;
      const join = (a, b) => units.slice(a, b).map((u) => u.o).join('');
      syllables.push({
        pre: join(start, nuc.start),
        nuc: join(nuc.start, nuc.end + 1),
        post: join(nuc.end + 1, end + 1),
        text: join(start, end + 1),
        vowels: nuc.v.length,
        kind: nuc.v.length === 3 ? 'triptongo' : nuc.v.length === 2 ? 'diptongo' : null,
        hiatusBefore: nuc.hiatusBefore
      });
      start = end + 1;
    });
    const lw = normalizeWord(orig);
    const first = units[0], second = units[1];
    const startsVowel = !!first && (first.k === 'V' || (first.t === 'h' && !!second && second.k === 'V'));
    const nuc0 = nuclei[0];
    // «hielo», «huevo», «hierba»: la i/u inicial suena casi consonante y suele impedir la sinalefa.
    const rising = startsVowel && !!nuc0 && nuc0.v.length >= 2 && nuc0.v[0].c === 'W' &&
      nuc0.start === (first.k === 'V' ? 0 : 1);
    return {
      orig,
      syllables,
      stress: stressIndex(nuclei, lw),
      startsVowel,
      // «oh», «ah», «bah»: la h final es muda y no impide la sinalefa.
      endsVowel: units.length > 0 && (units[units.length - 1].k === 'V' ||
        (units[units.length - 1].t === 'h' && units.length > 1 && units[units.length - 2].k === 'V')),
      rising
    };
  }

  /*
   * Analiza un verso. `overrides` = { índiceFrontera: true|false } para forzar o
   * deshacer sinalefas concretas (la interfaz permite alternarlas con un clic).
   */
  function analyzeLine(line, overrides) {
    overrides = overrides || {};
    const warnings = [];
    if (/\d/.test(line)) warnings.push('Contiene cifras: escríbelas con letras para poder contarlas.');

    const items = [];
    const re = /\p{L}+/gu;
    let m, lastEnd = 0, pendingSep = '';
    while ((m = re.exec(line))) {
      pendingSep += line.slice(lastEnd, m.index);
      lastEnd = m.index + m[0].length;
      const w = analyzeWord(m[0]);
      if (!w.syllables.length) {
        warnings.push(`«${m[0]}» no tiene vocales y no se cuenta.`);
        pendingSep += m[0];
        continue;
      }
      w.sepBefore = pendingSep;
      pendingSep = '';
      items.push(w);
    }

    const boundaries = [];
    for (let b = 0; b < items.length - 1; b++) {
      const A = items[b], B = items[b + 1];
      const sep = B.sepBefore;
      const bd = { index: b, candidate: A.endsVowel && B.startsVowel, def: true, reason: null, active: false };
      if (bd.candidate) {
        if (STRONG_PAUSE.test(sep)) { bd.def = false; bd.reason = 'pausa fuerte entre las palabras'; }
        else if (B.rising) { bd.def = false; bd.reason = `«${B.orig}» empieza con sonido consonántico`; }
      }
      boundaries.push(bd);
    }

    const groups = [];
    items.forEach((w, wi) => {
      w.syllables.forEach((s, si) => {
        const piece = Object.assign({ word: wi, si, stressed: si === w.stress }, s);
        if (si === 0 && wi > 0) {
          const bd = boundaries[wi - 1];
          if (bd.candidate) {
            const g = groups[groups.length - 1];
            const gv = g.reduce((a, p) => a + p.vowels, 0);
            if (bd.def && gv + s.vowels > 3) { bd.def = false; bd.reason = 'juntaría demasiadas vocales'; }
            bd.active = Object.prototype.hasOwnProperty.call(overrides, bd.index) ? !!overrides[bd.index] : bd.def;
            if (bd.active) { g.push(piece); return; }
          }
        }
        groups.push([piece]);
      });
    });

    const count = groups.length;
    let finalType = null, adjust = 0;
    const lastWord = items[items.length - 1];
    if (lastWord) {
      const fromEnd = lastWord.syllables.length - 1 - lastWord.stress;
      if (fromEnd === 0) { finalType = 'aguda'; adjust = 1; }
      else if (fromEnd === 1) { finalType = 'llana'; adjust = 0; }
      else { finalType = 'esdrújula'; adjust = -1; }
    }
    return { text: line, items, boundaries, groups, count, metricCount: count + adjust, finalType, finalWord: lastWord ? lastWord.orig : null, warnings };
  }

  /*
   * Analiza el poema completo. `getOverrides(textoDelVerso)` devuelve las sinalefas forzadas.
   * Las líneas vacías se ignoran.
   */
  function analyzeHaiku(text, getOverrides) {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
    return lines.map((l) => analyzeLine(l, getOverrides ? getOverrides(l) : undefined));
  }

  const api = { analyzeWord, analyzeLine, analyzeHaiku };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Silabas = api;
})(typeof window !== 'undefined' ? window : globalThis);
