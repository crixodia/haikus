/*
 * poetica.js — Lectura poética del haiku por reglas (sin IA).
 *
 * Criterios:
 *  1. Estación (kigo): diccionario de palabras de estación comparadas por familia (raíz),
 *     con pesos: un kigo claro fija la estación; palabras de ambiente («cálido», «lluvia»)
 *     suman pistas y permiten deducir una estación implícita.
 *  2. Corte y contraste (kireji): pausas marcadas, giros («pero», «de pronto»),
 *     negación final y pares de opuestos (contradicción: nieve/hierve, luz/sombra…).
 *  3. Coherencia: una sola estación, versos que no acaban en artículo o preposición,
 *     sin repeticiones innecesarias.
 *  4. Imagen concreta: sin abstracciones («alma», «tristeza»), juicios («hermoso»)
 *     ni comparaciones explícitas («como»); valora los sentidos presentes.
 *  5. Momento presente: detecta pretéritos, futuros y palabras de recuerdo o lejanía.
 *  Extra: rima consonante o asonante entre versos y primera persona.
 *
 * Son heurísticas: aciertan en los casos claros y pueden equivocarse en los ambiguos.
 *
 * Sintaxis de los términos (salvo estación): «palabra» admite plural (-s/-es); «raíz*» admite cualquier final.
 */
(function (root) {
  'use strict';

  const Silabas = root.Silabas || (typeof require === 'function' ? require('./silabas.js') : null);

  /* ---------- Léxico ---------- */

  /*
   * Palabras de estación. Cada término se compara por familia de palabras (raíz):
   * «calido» reconoce cálido, cálida, cálidos, calidez, calidísimo o cálidamente.
   * Sintaxis: «palabra» (familia), «raíz*» (cualquier final), «=palabra» (sólo esa forma
   * y su plural, para evitar choques como helado/helada). Admite expresiones de varias palabras.
   * Peso: 1 = kigo claro (por defecto); [término, peso] para palabras que sólo sugieren la estación.
   */
  const KIGO = {
    primavera: [
      'primavera', 'primaveral', 'cerezo', 'sakura', 'almendro', 'en flor', 'florec*', 'floraci*',
      'capullo', 'brote', 'retoño', 'golondrina', 'mariposa', 'abeja', 'ruiseñor', ['nido', .7], 'polen',
      'deshielo', 'marzo', 'abril', 'mayo', ['lila', .5], 'azahar', 'amapola', 'tulipan', 'glicina',
      ['rana', .7], 'renacuajo', ['violeta', .5], ['cordero', .6], 'alondra', 'ciruelo', ['pascua', .6],
      'germin*', ['siembra', .7], ['sembrar', .7], 'lirio', 'margarita', ['retama', .5]
    ],
    verano: [
      'verano', 'veraniego', 'estival', 'estio', 'cigarra', 'chicharra', 'grillo', 'luciernaga', 'canicula',
      'bochorno', 'bochornoso', ['calor', .8], ['caluros*', .8], ['siesta', .5], 'sandia', ['playa', .6],
      ['sudor', .5], ['sudar', .5], ['sudad*', .5], 'junio', 'julio', 'agosto', ['mosquito', .8], ['abanico', .7], 'girasol',
      'siega', '=segador', 'trigal', 'medusa', ['=helado', .7], '=loto', 'luna de agosto', ['=sombrilla', .7],
      ['bañista', .8], ['vacaciones', .5], ['tormenta de verano', 1], ['sequia', .4], ['bronceado', .7]
    ],
    'otoño': [
      'otoño', 'otoñal', 'hojarasca', 'hoja seca', 'hoja caida', 'hoja amarilla', 'hoja roja',
      'castaña', 'vendimia', ['uva', .7], ['niebla', .8], 'grulla', 'septiembre', 'octubre', 'noviembre',
      'crisantemo', ['=seta', .8], 'calabaza', 'membrillo', 'espantapajaros', ['=arce', .7], ['granada', .6],
      'luna llena', 'luna de cosecha', 'cosecha', 'bellota', 'tordo', 'caqui', ['marchit*', .5],
      ['hongo', .6], ['ganso', .5], ['nuez', .6], ['avellana', .6]
    ],
    invierno: [
      'invierno', 'invernal', 'nieve', 'nevad*', 'nevar', 'nevaba', 'nevando', 'nieva', 'escarch*',
      '=helada', 'helar', 'hiela', 'hielo', 'congelad*', ['frio', .7], ['gelido', .8], 'diciembre', 'enero', 'febrero',
      ['chimenea', .6], 'brasero', ['=copo', .8], 'carambano', 'ventisca', ['bufanda', .8], ['lumbre', .6],
      ['granizo', .7], 'rama desnuda', 'arbol desnudo', 'aliento blanco', ['estufa', .7], ['abrigo', .5],
      ['guante', .5], ['manta', .4], ['tirit*', .7], ['escalofrio', .4], ['hoguera', .4]
    ],
    'año nuevo': ['año nuevo', 'nochevieja', 'primer dia del año', 'campanadas', 'uvas de la suerte']
  };

  // Palabras de ambiente que reparten su peso entre estaciones: sólo suman pistas.
  const AMBIENTE = [
    ['calido', { verano: .6, primavera: .2 }],
    ['tibio', { primavera: .5, 'otoño': .2 }],
    ['templad*', { primavera: .4, 'otoño': .3 }],
    ['fresco', { 'otoño': .3, primavera: .2 }],
    ['flor', { primavera: .5 }],
    ['florido', { primavera: .6 }],
    ['lluvia', { primavera: .3, 'otoño': .3 }],
    ['llovizna', { primavera: .3, 'otoño': .3 }],
    ['tormenta', { verano: .4 }],
    ['trueno', { verano: .4 }],
    ['brisa', { verano: .3, primavera: .3 }],
    ['viento', { 'otoño': .3, invierno: .2 }],
    ['=luna', { 'otoño': .3 }],
    ['ola', { verano: .3 }],
    ['=sed', { verano: .4 }],
    ['migra*', { 'otoño': .3, primavera: .3 }],
    ['hoja', { 'otoño': .2 }],
    ['desnudo', { invierno: .3 }],
    ['nubarron', { verano: .3 }]
  ];

  /*
   * Raíz de una palabra (ya sin tildes y en minúsculas): quita adverbio en -mente, plural,
   * diminutivo o superlativo, sustantivos derivados (-ez, -eza, -ura, -or) y la vocal de género.
   * No busca precisión lingüística, sino que las formas de una misma familia coincidan.
   */
  function raiz(w) {
    const cut = (re, min, rep = '') => {
      const m = w.match(re);
      if (m && w.length - m[0].length >= min) { w = w.slice(0, w.length - m[0].length) + rep; return true; }
      return false;
    };
    cut(/mente$/, 4);
    if (!cut(/ces$/, 2, 'z') && !(/[lrndzjy]es$/.test(w) && cut(/es$/, 3))) cut(/s$/, 3);
    if (cut(/(?:ecit|cit|it|ill|isim)[oa]$/, 3)) w = w.replace(/qu$/, 'c').replace(/gu$/, 'g');
    else cut(/(?:ez|eza|ura|or)$/, 4);
    cut(/[aeo]$/, 3);
    return w;
  }

  // Pares de opuestos: [lado A, lado B, nombre del contraste].
  const OPPOSITES = [
    [['frio', 'fria', 'nieve*', 'hielo*', 'helad*', 'escarcha*'], ['calor', 'fuego*', 'hierv*', 'arde', 'arden', 'quema*', 'lumbre*', 'brasa*'], 'frío / calor'],
    [['luz', 'ilumin*', 'brill*', 'resplandor*'], ['sombra*', 'oscur*', 'tiniebla*', 'penumbra*'], 'luz / sombra'],
    [['dia', 'amanecer', 'alba', 'aurora*', 'mediodia'], ['noche*', 'anochecer', 'medianoche'], 'día / noche'],
    [['vida', 'vivo', 'viva', 'nace', 'nacen', 'brote*', 'renace*'], ['muert*', 'muere', 'mueren', 'murio', 'marchit*', 'cadaver*'], 'vida / muerte'],
    [['silencio*', 'callad*', 'mudo', 'muda', 'sordo'], ['ruido*', 'grito*', 'estruendo*', 'trueno*', 'canta', 'cantan', 'canto', 'zumb*', 'ladr*', 'croa*', 'campana*'], 'silencio / sonido'],
    [['quiet*', 'inmovil*', 'calma', 'quietud', 'dormid*'], ['salta*', 'vuela', 'vuelan', 'vuelo', 'corre', 'corren', 'agita*', 'tiembl*', 'cae', 'caen', 'cayo'], 'quietud / movimiento'],
    [['lleno', 'llena', 'repleto*'], ['vacio', 'vacia', 'hueco*'], 'lleno / vacío'],
    [['viejo', 'vieja', 'antigu*', 'anciano*', 'anciana*'], ['nuevo', 'nueva', 'joven', 'jovenes', 'recien', 'niño', 'niña'], 'viejo / nuevo'],
    [['cielo*', 'cima*', 'cumbre*'], ['suelo*', 'fondo*', 'charco*', 'barro*'], 'alto / bajo'],
    [['todo', 'todos', 'todas'], ['nada', 'nadie'], 'todo / nada'],
    [['dentro', 'adentro'], ['fuera', 'afuera'], 'dentro / fuera'],
    [['lejos', 'lejan*', 'distante*'], ['cerca', 'cercan*'], 'lejos / cerca'],
    [['grande', 'enorme*', 'inmens*'], ['pequeñ*', 'diminut*', 'minuscul*'], 'grande / pequeño'],
    [['blanco', 'blanca'], ['negro', 'negra'], 'blanco / negro'],
    [['abierto', 'abierta', 'abre', 'abren'], ['cerrad*', 'cierra', 'cierran'], 'abierto / cerrado'],
    [['sube', 'suben', 'asciende*', 'eleva*'], ['baja', 'bajan', 'desciende*', 'hunde*'], 'subir / bajar'],
    [['rapido', 'rapida', 'veloz', 'fugaz'], ['lento', 'lenta', 'despacio'], 'rápido / lento'],
    [['seco', 'seca', 'sequia*', 'polvo*'], ['mojad*', 'lluvia*', 'llueve', 'humed*', 'charco*'], 'seco / mojado'],
    [['dulce'], ['amarg*'], 'dulce / amargo'],
    [['sol'], ['luna'], 'sol / luna']
  ];

  const TURN_WORDS = ['pero', 'sin embargo', 'aunque', 'en cambio', 'de pronto', 'de repente', 'de subito', 'mientras', 'aun asi', 'todavia', 'y sin embargo'];
  const EXCLAMATIONS = ['zas', 'ah', 'oh', 'ay', 'ea'];
  const NEGATIONS = ['no', 'nadie', 'nada', 'ni', 'sin', 'ningun*', 'nunca', 'jamas'];

  const ABSTRACT = [
    'amor', 'alma', 'tristeza', 'alegria', 'felicidad', 'esperanza', 'soledad', 'nostalgia',
    'melancolia', 'dolor', 'pena', 'eternidad', 'eterno', 'eterna', 'destino', 'verdad', 'belleza',
    'libertad', 'recuerdo', 'memoria', 'olvido', 'ilusion', 'pasion', 'ternura', 'deseo', 'espiritu',
    'infinito', 'paz', 'odio', 'miedo', 'angustia', 'corazon', 'sentimiento', 'emocion', 'existencia',
    'vida', 'muerte', 'tiempo', 'gloria', 'fe', 'añoranza', 'desdicha', 'dicha', 'vacio interior'
  ];
  const JUDGMENT = [
    'hermoso', 'hermosa', 'bello', 'bella', 'precioso', 'preciosa', 'maravillos*', 'bonito', 'bonita',
    'lindo', 'linda', 'divino', 'divina', 'magico', 'magica', 'perfecto', 'perfecta', 'horrible',
    'terrible', 'triste', 'feliz', 'alegre', 'sublime', 'increible', 'asombros*', 'encantador*',
    'fantastic*', 'espantos*', 'estupend*'
  ];
  const SIMILES = ['como', 'cual', 'parece', 'parecen', 'parecia*', 'semeja*', 'igual que', 'tal que'];

  const SENSES = {
    vista: ['blanco', 'blanca', 'negro', 'negra', 'rojo', 'roja', 'verde', 'azul', 'amarillo', 'amarilla', 'gris', 'dorad*', 'platead*', 'purpura*', 'rosad*', 'ocre', 'brill*', 'sombra*', 'reflej*', 'destell*'],
    'oído': ['canta', 'cantan', 'canto', 'cruj*', 'zumb*', 'silba*', 'ladr*', 'croa*', 'ruido*', 'eco', 'susurr*', 'campana*', 'trueno*', 'chirri*', 'gotea*', 'tañe*', 'silencio*', 'rumor*', 'murmull*'],
    tacto: ['frio', 'fria', 'calid*', 'tibi*', 'humed*', 'mojad*', 'asper*', 'suave*', 'helad*', 'ardient*', 'roce', 'roza'],
    olfato: ['olor*', 'aroma*', 'perfum*', 'huele', 'huelen', 'fragancia*'],
    gusto: ['amarg*', 'dulce', 'salad*', 'acid*', 'sabor*']
  };

  const DISTANCE = ['ayer', 'antaño', 'otrora', 'algun dia', 'aquel dia', 'aquella vez', 'recuerd*', 'record*', 'memoria*', 'nunca', 'jamas', 'siempre', 'sera', 'fue', 'era'];

  const DANGLING = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'a', 'al', 'en', 'con', 'por', 'para', 'y', 'e', 'o', 'u', 'que', 'su', 'sus', 'mi', 'mis', 'tu', 'tus', 'sin', 'sobre', 'entre', 'hacia', 'hasta', 'desde', 'tras', 'bajo', 'cuando', 'como', 'donde']);
  const STOP = new Set(['para', 'como', 'pero', 'sobre', 'entre', 'hasta', 'desde', 'esta', 'este', 'esto', 'estas', 'estos', 'todo', 'toda', 'todos', 'todas', 'cada', 'donde', 'cuando', 'mientras', 'ella', 'ellos', 'ellas', 'nada', 'nadie', 'algo', 'otra', 'otro', 'aquel', 'aquella', 'porque', 'tambien', 'solo', 'sola']);
  const FIRST_PERSON = ['yo', 'me', 'mi', 'mis', 'conmigo', 'nosotros', 'nosotras'];

  // Verbos: formas de pasado y futuro.
  const IRREG_PAST = new Set(['fue', 'fueron', 'fui', 'fuimos', 'era', 'eras', 'eran', 'éramos', 'había', 'habían', 'hubo', 'hizo', 'dijo', 'vino', 'puso', 'tuvo', 'estuvo', 'quiso', 'pudo', 'supo', 'vio', 'dio', 'trajo', 'anduvo', 'fuiste', 'estaba', 'estaban']);
  const NOUN_IA = new Set(['día', 'tía', 'vía', 'mía', 'guía', 'fría', 'poesía', 'melodía', 'sinfonía', 'armonía', 'sandía', 'alegría', 'fantasía', 'compañía', 'energía', 'agonía', 'lejanía', 'cercanía', 'travesía', 'bahía', 'galería', 'policía', 'valentía', 'cortesía', 'sabiduría', 'mediodía', 'lotería', 'librería', 'garantía', 'osadía', 'rebeldía', 'cobardía', 'monarquía', 'economía', 'filosofía', 'teoría', 'categoría', 'mayoría', 'minoría', 'ironía', 'abadía', 'serranía', 'letanía', 'simpatía', 'tiranía', 'hipocresía', 'cofradía', 'porfía', 'lozanía', 'romería', 'pradería', 'umbría', 'sombría', 'vacía', 'tardía', 'baldía', 'bravía', 'todavía', 'lejanía', 'algarabía', 'María', 'maría', 'avería', 'hombría', 'jauría', 'grosería', 'cacería', 'brujería', 'orfebrería', 'alcaldía', 'ganadería', 'herrería', 'pastelería', 'panadería']);
  const NOUN_E = new Set(['café', 'bebé', 'josé', 'canapé', 'puré', 'chalé', 'corsé', 'consomé', 'quinqué', 'buqué', 'parqué']);
  const NOUN_O = new Set(['dominó', 'rococó', 'gigoló', 'yoyó', 'buró', 'landó', 'jericó']);

  function verbTime(o) {
    const w = o.toLowerCase();
    if (IRREG_PAST.has(w)) return 'pasado';
    if (w.length >= 5 && /(aba|abas|ábamos|aban)$/.test(w) && !/^(aldaba|guayaba)s?$/.test(w)) return 'pasado';
    const base = w.replace(/(s|n|mos)$/, '');
    if (w.length >= 5 && /ía(s|n|mos)?$/.test(w) && !NOUN_IA.has(base) && !NOUN_IA.has(w) && !/(logía|grafía|nomía|sofía|fonía|ería)s?$/.test(w)) return 'pasado';
    if (w.length >= 3 && /ó$/.test(w) && !NOUN_O.has(w)) return 'pasado';
    if (w.length >= 6 && /(aron|ieron|yeron)$/.test(w)) return 'pasado';
    if (w.length >= 4 && /é$/.test(w) && !NOUN_E.has(w) && !/^(fe|sé|té|dé)$/.test(w) && !/r[ée]$/.test(w)) return 'pasado';
    if (w.length >= 4 && /r(á|án|é|emos|éis)$/.test(w)) return 'futuro';
    return null;
  }

  /* ---------- Utilidades ---------- */

  // Quita tildes y diéresis (no la ñ) conservando la longitud del texto.
  const strip = (s) => s.normalize('NFD').replace(/\p{M}/gu, (m) => (m === '̃' ? m : '')).normalize('NFC').toLowerCase();

  const cache = new Map();
  function compile(term) {
    if (cache.has(term)) return cache.get(term);
    const wild = term.endsWith('*');
    const t = strip(term.replace(/\*$/, '')).replace(/ /g, '\\s+');
    const tail = wild ? '\\p{L}*' : '(?:e?s)?(?!\\p{L})';
    const re = new RegExp(`(?<!\\p{L})${t}${tail}`, 'gu');
    cache.set(term, re);
    return re;
  }

  // Busca términos en el texto; devuelve las apariciones con la forma original.
  function find(ctx, terms) {
    const hits = [];
    for (const term of terms) {
      const re = compile(term);
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(ctx.plain))) {
        hits.push({ index: m.index, word: ctx.orig.substr(m.index, m[0].length), term });
      }
    }
    const seen = new Set();
    return hits.sort((a, b) => a.index - b.index).filter((h) => (seen.has(h.index) ? false : seen.add(h.index)));
  }

  function context(lines) {
    const orig = lines.map((l) => l.normalize('NFC')).join('\n');
    const plain = strip(orig);
    const tokens = [];
    let offset = 0;
    lines.forEach((l, li) => {
      const o = l.normalize('NFC'), p = strip(o);
      const re = /\p{L}+/gu;
      let m;
      while ((m = re.exec(p))) tokens.push({ w: m[0], o: o.substr(m.index, m[0].length), line: li, index: offset + m.index });
      offset += o.length + 1;
    });
    return { lines: lines.map((l) => l.normalize('NFC')), orig, plain, tokens };
  }

  const lineOf = (ctx, index) => ctx.orig.slice(0, index).split('\n').length - 1;
  const q = (s) => `«${s}»`;

  /* ---------- Criterios ---------- */

  /* ---------- Estación: familias de palabras y pesos ---------- */

  // Cada término se compila a una lista de comparadores, uno por palabra.
  function pieza(word) {
    if (word.endsWith('*')) { const v = word.slice(0, -1); return (t) => t.w.startsWith(v); }
    if (word.startsWith('=')) { const v = word.slice(1); return (t) => t.w === v || t.w === v + 's' || t.w === v + 'es'; }
    const r = raiz(word);
    return (t) => t.r === r;
  }

  // Léxico unificado: [{ term, piezas, pesos: { estación: peso } }].
  const LEXICO = (() => {
    const out = [];
    const add = (term, pesos) => out.push({ term, pesos, piezas: strip(term).split(/\s+/).map(pieza) });
    for (const [season, list] of Object.entries(KIGO)) {
      for (const e of list) Array.isArray(e) ? add(e[0], { [season]: e[1] }) : add(e, { [season]: 1 });
    }
    for (const [term, pesos] of AMBIENTE) add(term, pesos);
    return out;
  })();

  const CLARO = 1;     // puntuación a partir de la cual la estación es clara
  const PISTA = 0.5;   // mínimo para deducir una estación implícita
  const EJEMPLOS = { primavera: '«cerezo», «golondrina»', verano: '«cigarra», «canícula»', 'otoño': '«hojarasca», «grulla»', invierno: '«escarcha», «ventisca»', 'año nuevo': '«nochevieja», «campanadas»' };

  // Busca las palabras de estación; cada palabra del texto cuenta una sola vez
  // (gana la expresión más larga: «hojas secas» antes que «hojas»).
  function senales(ctx) {
    const toks = ctx.tokens;
    for (const t of toks) if (t.r === undefined) t.r = raiz(t.w);
    const cands = [];
    for (const e of LEXICO) {
      const n = e.piezas.length;
      for (let i = 0; i + n <= toks.length; i++) {
        if (e.piezas.every((p, k) => p(toks[i + k]))) {
          const a = toks[i], b = toks[i + n - 1];
          cands.push({ start: i, len: n, e, word: ctx.orig.slice(a.index, b.index + b.o.length).replace(/\s+/g, ' ') });
        }
      }
    }
    const peso = (c) => Math.max(...Object.values(c.e.pesos));
    cands.sort((x, y) => x.start - y.start || y.len - x.len || peso(y) - peso(x));
    const hits = [];
    let hasta = -1;
    for (const c of cands) if (c.start > hasta) { hits.push(c); hasta = c.start + c.len - 1; }
    return hits;
  }

  function estacion(ctx) {
    const por = {};
    for (const h of senales(ctx)) {
      for (const [season, w] of Object.entries(h.e.pesos)) {
        const s = por[season] || (por[season] = { season, score: 0, terms: new Set(), words: [], fuertes: [] });
        if (s.terms.has(h.e.term)) continue;   // repetir una palabra no suma más
        s.terms.add(h.e.term);
        s.score += w;
        s.words.push(h.word);
        if (w >= CLARO) s.fuertes.push(h.word);
      }
    }
    const rank = Object.values(por).sort((a, b) => b.score - a.score);
    const [top, sec] = rank;
    const chip = (s) => ({ season: s.season, words: s.words, pistas: s.words.filter((w) => !s.fuertes.includes(w)), score: Math.round(s.score * 100) / 100 });
    const lista = (ws) => ws.map(q).join(', ');
    const base = { season: null, fuerza: null, mezcla: false, puntos: rank.map(chip) };

    if (!top || top.score < PISTA) {
      const pistas = rank.flatMap((s) => s.words).filter((w, i, a) => a.indexOf(w) === i);
      return Object.assign(base, { status: 'warn', verdict: 'No se detecta estación.', seasons: [], items: [{ status: 'warn', text: (pistas.length ? `Hay pistas débiles (${lista(pistas)}), pero no bastan para situar el poema. ` : 'No hay ninguna palabra de estación del diccionario. ') + 'Añade un kigo (p. ej. «escarcha», «cigarra», «hojarasca», «cerezo»).' }] });
    }
    if (sec && top.score >= CLARO && sec.score >= CLARO) {
      const mezcla = rank.filter((s) => s.score >= CLARO);
      return Object.assign(base, { mezcla: true, status: 'bad', verdict: 'Mezcla varias estaciones.', seasons: mezcla.map(chip), items: [{ status: 'bad', text: `Hay palabras de ${mezcla.map((s) => s.season).join(' y ')}: el haiku suele anclarse en una sola estación.` }] });
    }
    if (sec && sec.score >= PISTA && sec.score >= 0.75 * top.score) {
      return Object.assign(base, { status: 'warn', verdict: `Estación ambigua: ${top.season} o ${sec.season}.`, seasons: [chip(top), chip(sec)], items: [{ status: 'warn', text: `Las pistas se reparten entre ${top.season} (${lista(top.words)}) y ${sec.season} (${lista(sec.words)}). Un kigo claro la decidiría.` }] });
    }
    if (top.score >= CLARO) {
      return Object.assign(base, { season: top.season, fuerza: 'clara', status: 'ok', verdict: `Estación: ${top.season}.`, seasons: [chip(top)], items: [{ status: 'ok', text: top.fuertes.length
        ? `Kigo encontrado: ${lista(top.fuertes)}.` + (top.words.length > top.fuertes.length ? ` También la sugieren: ${lista(top.words.filter((w) => !top.fuertes.includes(w)))}.` : '')
        : `Varias pistas de ${top.season} suman una estación clara: ${lista(top.words)}.` }] });
    }
    return Object.assign(base, { season: top.season, fuerza: 'implícita', status: 'ok', verdict: `Estación: ${top.season} (implícita).`, seasons: [chip(top)], items: [{ status: 'warn', text: `No hay un kigo claro; la estación se deduce de ${lista(top.words)}. Un kigo explícito (p. ej. ${EJEMPLOS[top.season]}) la fijaría.` }] });
  }

  function contrastes(ctx) {
    const found = [];
    for (const [a, b, label] of OPPOSITES) {
      const ha = find(ctx, a);
      const hb = find(ctx, b).filter((h) => !ha.some((x) => x.index === h.index));
      if (ha.length && hb.length) found.push({ label, a: ha[0].word, b: hb[0].word });
    }
    return found;
  }

  function corte(ctx) {
    const items = [];
    let strong = 0, weak = 0;
    const types = new Set();
    const L = ctx.lines;

    L.slice(0, -1).forEach((l, i) => {
      const t = l.trim();
      const end = /\.\.\.$/.test(t) ? '...' : t.slice(-1);
      if (/^(\.\.\.|[—–:;!?….])$/.test(end)) { strong++; types.add('corte'); items.push({ status: 'ok', text: `Pausa marcada al final del verso ${i + 1} (${q(end)}).` }); }
    });
    L.forEach((l, i) => {
      if (/\S\s*[—–]\s*\S|[:;]\s+\S|[.!?…]\s+\p{L}/u.test(l.trim())) { strong++; types.add('corte'); items.push({ status: 'ok', text: `Pausa interna en el verso ${i + 1}.` }); }
    });

    const turns = find(ctx, TURN_WORDS);
    if (turns.length) { strong++; types.add('giro'); items.push({ status: 'ok', text: `Giro: ${turns.map((h) => q(h.word)).join(', ')}.` }); }

    const opp = contrastes(ctx);
    if (opp.length) {
      strong++; types.add('contradicción');
      opp.forEach((o) => items.push({ status: 'ok', text: `Contraste ${o.label}: ${q(o.a)} frente a ${q(o.b)}.` }));
    }

    const lastLine = L.length - 1;
    const neg = find(ctx, NEGATIONS).filter((h) => lineOf(ctx, h.index) === lastLine);
    if (L.length > 1 && neg.length) { weak++; types.add('giro'); items.push({ status: 'ok', text: `Negación en el último verso (${q(neg[0].word)}): cierra con un giro.` }); }

    const excl = find(ctx, EXCLAMATIONS);
    if (excl.length) { weak++; types.add('corte'); items.push({ status: 'ok', text: `Exclamación que hace de corte: ${q(excl[0].word)}.` }); }

    const order = ['contradicción', 'giro', 'corte'];
    const main = order.find((t) => types.has(t));
    if (strong || weak) {
      const name = { 'contradicción': 'Hay contradicción o contraste entre imágenes.', giro: 'Hay un giro que divide el poema.', corte: 'Hay un corte que divide el poema.' }[main];
      return { status: 'ok', verdict: name, contrasts: opp, types: order.filter((t) => types.has(t)), items };
    }
    return {
      status: 'warn', verdict: 'No se aprecia corte ni contraste.', contrasts: [], types: [],
      items: [{ status: 'warn', text: 'El haiku suele dividirse en dos partes que se iluminan entre sí. Prueba a separar dos imágenes con una pausa (—, :, punto) o a enfrentar opuestos (luz/sombra, quietud/movimiento, frío/calor).' }]
    };
  }

  function coherencia(ctx, est) {
    const items = [];
    let status = 'ok';
    const worse = (s) => { if (s === 'bad' || (s === 'warn' && status === 'ok')) status = s; };

    if (est.mezcla) {
      worse('bad');
      items.push({ status: 'bad', text: `Estaciones en conflicto: ${est.seasons.map((s) => `${s.season} (${s.words.map(q).join(', ')})`).join(' / ')}.` });
    } else {
      items.push({ status: 'ok', text: est.season ? 'Una sola estación en todo el poema.' : 'Sin estaciones en conflicto.' });
    }

    let dangling = 0;
    ctx.lines.forEach((l, i) => {
      const toks = ctx.tokens.filter((t) => t.line === i);
      const last = toks[toks.length - 1];
      if (last && DANGLING.has(last.w) && !/[.,;:!?…—–]\s*$/.test(l)) {
        dangling++;
        const s = i === ctx.lines.length - 1 ? 'bad' : 'warn';
        worse(s);
        items.push({ status: s, text: i === ctx.lines.length - 1
          ? `El poema termina en ${q(last.o)}: la frase queda incompleta.`
          : `El verso ${i + 1} termina en ${q(last.o)}: el corte de verso parte la frase de forma forzada.` });
      }
    });
    if (!dangling) items.push({ status: 'ok', text: 'Cada verso cierra en una palabra con contenido.' });

    const counts = {};
    ctx.tokens.forEach((t) => { if (t.w.length >= 4 && !STOP.has(t.w)) (counts[t.w] = counts[t.w] || []).push(t.o); });
    const rep = Object.values(counts).filter((v) => v.length > 1);
    if (rep.length) {
      worse('warn');
      items.push({ status: 'warn', text: `Repite ${rep.map((v) => q(v[0])).join(', ')}. En 17 sílabas cada palabra cuenta; si no es un efecto buscado, cámbiala.` });
    } else {
      items.push({ status: 'ok', text: 'Sin palabras repetidas.' });
    }

    const verdict = { ok: 'Las imágenes encajan entre sí.', warn: 'Coherente, con detalles que revisar.', bad: 'Hay elementos que chocan.' }[status];
    return { status, verdict, items };
  }

  function imagen(ctx) {
    const items = [];
    const abs = find(ctx, ABSTRACT);
    const jud = find(ctx, JUDGMENT);
    const sim = find(ctx, SIMILES);
    const n = abs.length + jud.length;
    if (abs.length) items.push({ status: 'warn', text: `Abstracciones: ${abs.map((h) => q(h.word)).join(', ')}. Mejor mostrar algo que se vea, oiga o toque.` });
    if (jud.length) items.push({ status: 'warn', text: `Juicios o emociones nombradas: ${jud.map((h) => q(h.word)).join(', ')}. Deja que la imagen provoque la emoción en vez de decirla.` });
    if (sim.length) items.push({ status: 'warn', text: `Comparación explícita (${q(sim[0].word)}): el haiku prefiere yuxtaponer las imágenes sin «como».` });

    const senses = [], senseNames = [];
    for (const [sense, terms] of Object.entries(SENSES)) {
      const h = find(ctx, terms);
      if (h.length) { senseNames.push(sense); senses.push(`${sense} (${h.map((x) => q(x.word)).join(', ')})`); }
    }
    if (senses.length) items.push({ status: 'ok', text: `Sentidos presentes: ${senses.join('; ')}.` });
    if (!n && !sim.length) items.unshift({ status: 'ok', text: 'Sin abstracciones ni juicios: el poema muestra en vez de explicar.' });

    const status = n >= 2 ? 'bad' : (n === 1 || sim.length) ? 'warn' : 'ok';
    const verdict = { ok: 'Imágenes concretas.', warn: 'Imagen algo explicada.', bad: 'Demasiado abstracto.' }[status];
    return { status, verdict, items, senses: senseNames };
  }

  function presente(ctx) {
    const items = [];
    const past = [], fut = [];
    ctx.tokens.forEach((t) => {
      const v = verbTime(t.o);
      if (v === 'pasado') past.push(t.o);
      if (v === 'futuro') fut.push(t.o);
    });
    // «mañana» sin artículo = adverbio de futuro («la mañana» es un momento del día).
    ctx.tokens.forEach((t, i) => {
      const prev = ctx.tokens[i - 1];
      if (t.w === 'mañana' && !(prev && ['la', 'esta', 'cada', 'de', 'por', 'una', 'toda', 'esa'].includes(prev.w))) fut.push(t.o);
    });
    const dist = find(ctx, DISTANCE).filter((h) => !past.includes(h.word) && !fut.includes(h.word));

    if (past.length) items.push({ status: 'warn', text: `Verbos en pasado: ${[...new Set(past)].map(q).join(', ')}.` });
    if (fut.length) items.push({ status: 'warn', text: `Futuro o anticipación: ${[...new Set(fut)].map(q).join(', ')}.` });
    if (dist.length) items.push({ status: 'warn', text: `Palabras de recuerdo o lejanía: ${dist.map((h) => q(h.word)).join(', ')}.` });
    if (!items.length) {
      items.push({ status: 'ok', text: 'No hay pasados, futuros ni recuerdos: la escena ocurre ahora.' });
      return { status: 'ok', verdict: 'Instante presente.', items };
    }
    items.push({ status: 'info', text: 'El haiku capta un instante observado; prueba a contarlo en presente.' });
    return { status: 'warn', verdict: 'Se aleja del instante.', items };
  }

  function rhymeKeys(wordOrig) {
    if (!Silabas) return null;
    const w = Silabas.analyzeWord(wordOrig);
    if (!w.syllables.length) return null;
    const stressed = w.syllables[w.stress];
    const mainVowel = (nuc) => {
      const n = strip(nuc);
      const acc = nuc.search(/[áéíóú]/i);
      if (acc >= 0) return { i: acc, v: n[acc] };
      const s = n.search(/[aeo]/);
      return s >= 0 ? { i: s, v: n[s] } : { i: n.length - 1, v: n[n.length - 1] };
    };
    const mv = mainVowel(stressed.nuc);
    const tail = stressed.nuc.slice(mv.i) + stressed.post + w.syllables.slice(w.stress + 1).map((s) => s.text).join('');
    const lastSyl = w.syllables[w.syllables.length - 1];
    const assonant = mv.v + (w.stress < w.syllables.length - 1 ? mainVowel(lastSyl.nuc).v : '');
    return { consonant: strip(tail).replace(/h/g, '').replace(/y$/, 'i'), assonant };
  }

  function estilo(ctx) {
    const items = [];
    let status = 'ok';
    const finals = ctx.lines.map((_, i) => {
      const toks = ctx.tokens.filter((t) => t.line === i);
      return toks.length ? toks[toks.length - 1].o : null;
    });
    const keys = finals.map((f) => (f ? rhymeKeys(f) : null));
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        if (!keys[i] || !keys[j]) continue;
        if (keys[i].consonant === keys[j].consonant) {
          status = 'warn';
          items.push({ status: 'warn', text: `Rima consonante entre los versos ${i + 1} y ${j + 1} (${q(finals[i])} / ${q(finals[j])}). El haiku no suele rimar: puede sonar a copla.` });
        } else if (keys[i].assonant === keys[j].assonant) {
          items.push({ status: 'info', text: `Rima asonante suave entre los versos ${i + 1} y ${j + 1} (${q(finals[i])} / ${q(finals[j])}).` });
        }
      }
    }
    if (!items.length) items.push({ status: 'ok', text: 'Sin rima entre versos.' });

    const fp = find(ctx, FIRST_PERSON);
    if (fp.length) items.push({ status: 'info', text: `Primera persona (${fp.map((h) => q(h.word)).join(', ')}): es válida, aunque el haiku suele retirar al «yo» y dejar hablar a la escena.` });

    const verdict = status === 'ok' ? 'Sin rima y con voz sobria.' : 'Revisa la rima.';
    return { status, verdict, items };
  }

  /* ---------- API ---------- */

  function analyze(lines) {
    lines = lines.filter((l) => l.trim().length);
    if (!lines.length) return null;
    const ctx = context(lines);
    const est = estacion(ctx);
    const criteria = [
      Object.assign({ id: 'estacion', title: 'Estación (kigo)' }, est),
      Object.assign({ id: 'corte', title: 'Corte y contraste' }, corte(ctx)),
      Object.assign({ id: 'coherencia', title: 'Coherencia' }, coherencia(ctx, est)),
      Object.assign({ id: 'imagen', title: 'Imagen concreta' }, imagen(ctx)),
      Object.assign({ id: 'presente', title: 'Momento presente' }, presente(ctx))
    ];
    const extra = Object.assign({ id: 'estilo', title: 'Rima y voz' }, estilo(ctx));
    const ok = criteria.filter((c) => c.status === 'ok').length;
    // Rasgos estructurados para filtrar (la galería los guarda como etiquetas).
    const [cEst, cCorte, , cImg] = criteria;
    const facets = {
      estacion: cEst.season ? [cEst.season] : [],
      corte: cCorte.types,
      contraste: cCorte.contrasts.map((x) => x.label),
      sentido: cImg.senses
    };
    return { criteria, extra, facets, score: { ok, total: criteria.length } };
  }

  const api = { analyze, verbTime, raiz, KIGO, AMBIENTE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Poetica = api;
})(typeof window !== 'undefined' ? window : globalThis);
