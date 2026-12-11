/*
 * poetica.js — Lectura poética del haiku por reglas (sin IA).
 *
 * Criterios:
 *  1. Estación (kigo): diccionario de palabras de estación.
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
 * Sintaxis de los términos: «palabra» admite plural (-s/-es); «raíz*» admite cualquier final.
 */
(function (root) {
  'use strict';

  const Silabas = root.Silabas || (typeof require === 'function' ? require('./silabas.js') : null);

  /* ---------- Léxico ---------- */

  const KIGO = {
    primavera: [
      'primavera*', 'cerezo*', 'sakura', 'almendro*', 'en flor', 'florec*', 'floraci*', 'capullo*',
      'brote*', 'retoño*', 'golondrina*', 'mariposa*', 'abeja*', 'ruiseñor*', 'nido*', 'polen',
      'deshielo', 'marzo', 'abril', 'mayo', 'lila', 'azahar*', 'amapola*', 'tulipan*', 'glicina*',
      'rana', 'renacuajo*', 'violeta', 'cordero*', 'alondra*', 'ciruelo*', 'pascua*'
    ],
    verano: [
      'verano*', 'estival*', 'estio', 'cigarra*', 'chicharra*', 'grillo*', 'luciernaga*', 'canicula',
      'bochorno*', 'calor', 'siesta*', 'sandia*', 'playa*', 'sudor', 'junio', 'julio', 'agosto',
      'mosquito*', 'abanico*', 'girasol*', 'siega*', 'segador*', 'trigal*', 'medusa*', 'helado',
      'loto*', 'luna de agosto'
    ],
    'otoño': [
      'otoño*', 'otoñal*', 'hojarasca', 'hoja seca', 'hojas secas', 'hoja caida', 'hojas caidas',
      'castaña*', 'vendimia*', 'uva', 'niebla*', 'grulla*', 'septiembre', 'octubre', 'noviembre',
      'crisantemo*', 'seta', 'calabaza*', 'membrillo*', 'espantapajaro*', 'arce*', 'granada',
      'luna llena', 'luna de cosecha', 'cosecha*', 'bellota*', 'tordo*', 'caqui*'
    ],
    invierno: [
      'invierno*', 'invernal*', 'nieve*', 'nevad*', 'nieva', 'escarcha*', 'helada*', 'hielo*',
      'frio', 'fria', 'diciembre', 'enero', 'febrero', 'chimenea*', 'brasero*', 'copo*', 'carambano*',
      'ventisca*', 'bufanda*', 'lumbre*', 'granizo*', 'rama desnuda', 'ramas desnudas',
      'arbol desnudo', 'arboles desnudos', 'aliento blanco', 'estufa*'
    ],
    'año nuevo': ['año nuevo', 'nochevieja', 'primer dia del año', 'campanadas', 'uvas de la suerte']
  };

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

  function estacion(ctx) {
    const bySeason = {};
    for (const [season, terms] of Object.entries(KIGO)) {
      const hits = find(ctx, terms);
      if (hits.length) bySeason[season] = hits.map((h) => h.word);
    }
    const seasons = Object.keys(bySeason);
    const chips = seasons.map((s) => ({ season: s, words: bySeason[s] }));
    if (seasons.length === 1) {
      return { status: 'ok', verdict: `Estación: ${seasons[0]}.`, seasons: chips, items: [{ status: 'ok', text: `Kigo encontrado: ${bySeason[seasons[0]].map(q).join(', ')}.` }] };
    }
    if (seasons.length > 1) {
      return { status: 'bad', verdict: 'Mezcla varias estaciones.', seasons: chips, items: [{ status: 'bad', text: `Hay palabras de ${seasons.join(' y ')}: el haiku suele anclarse en una sola estación.` }] };
    }
    return { status: 'warn', verdict: 'No se detecta estación.', seasons: [], items: [{ status: 'warn', text: 'No hay ninguna palabra de estación del diccionario. Si la estación es implícita, puede que no la reconozca; si no la hay, añade un kigo (p. ej. «escarcha», «cigarra», «hojarasca», «cerezo»).' }] };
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

    if (est.seasons.length > 1) {
      worse('bad');
      items.push({ status: 'bad', text: `Estaciones en conflicto: ${est.seasons.map((s) => `${s.season} (${s.words.map(q).join(', ')})`).join(' / ')}.` });
    } else {
      items.push({ status: 'ok', text: est.seasons.length ? 'Una sola estación en todo el poema.' : 'Sin estaciones en conflicto.' });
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
      estacion: cEst.seasons.map((x) => x.season),
      corte: cCorte.types,
      contraste: cCorte.contrasts.map((x) => x.label),
      sentido: cImg.senses
    };
    return { criteria, extra, facets, score: { ok, total: criteria.length } };
  }

  const api = { analyze, verbTime, KIGO };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Poetica = api;
})(typeof window !== 'undefined' ? window : globalThis);
