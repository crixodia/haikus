// Ejecutar con:  node test/poetica.test.js
const assert = require('node:assert');
const P = require('../js/poetica.js');

const status = (lines) => {
  const r = P.analyze(lines);
  const s = Object.fromEntries([...r.criteria, r.extra].map((c) => [c.id, c.status]));
  s.score = r.score.ok;
  return s;
};

const cases = [
  // [versos, estado esperado por criterio]
  [['Hojas de otoño', 'cubren el viejo banco.', 'Nadie se sienta.'],
    { estacion: 'ok', corte: 'ok', coherencia: 'ok', imagen: 'ok', presente: 'ok', estilo: 'ok', score: 5 }],
  [['Nieve en el techo.', 'En casa, la tetera', 'hierve sin prisa.'],
    { estacion: 'ok', corte: 'ok', presente: 'ok', score: 5 }],
  [['Mi alma está triste', 'recordaba la nieve', 'sobre las rosas'],
    { corte: 'warn', imagen: 'bad', presente: 'warn', score: 2 }],
  [['Cigarras y nieve —', 'el niño come helado', 'como un recuerdo de'],
    { estacion: 'bad', coherencia: 'bad', imagen: 'warn', presente: 'warn' }],
  [['Cae la hoja', 'sobre el agua quieta', 'y se moja'],
    { estacion: 'warn', estilo: 'warn' }]
];

let fails = 0;
for (const [lines, expected] of cases) {
  const got = status(lines);
  for (const [k, v] of Object.entries(expected)) {
    if (got[k] !== v) { fails++; console.log(`✗ «${lines.join(' / ')}» ${k}: ${got[k]} (esperado ${v})`); }
  }
}

// Detección de tiempos verbales
const times = {
  cantó: 'pasado', caían: 'pasado', había: 'pasado', miraba: 'pasado', cayeron: 'pasado', dormía: 'pasado',
  seré: 'futuro', será: 'futuro', vendrán: 'futuro',
  día: null, alegría: null, fría: null, todavía: null, café: null, aldaba: null, vacías: null, corazón: null, canta: null
};
for (const [w, t] of Object.entries(times)) {
  if (P.verbTime(w) !== t) { fails++; console.log(`✗ verbTime(${w}) = ${P.verbTime(w)} (esperado ${t})`); }
}

assert.strictEqual(P.analyze(['', '  ']), null);

// Familias de palabras: todas las formas deben compartir raíz.
const sinTilde = (w) => w.normalize('NFD').replace(/[̀-̂̄-ͯ]/g, '').normalize('NFC').toLowerCase();
const familias = [
  ['cálido', 'cálida', 'cálidos', 'calidez', 'calidísimo', 'cálidamente'],
  ['frío', 'fría', 'fríos', 'friísimo'],
  ['fresco', 'fresca', 'frescura', 'frescor', 'fresquito'],
  ['flor', 'flores', 'florecita'],
  ['nieve', 'nieves', 'nievecita'],
  ['cerezo', 'cerezos', 'cereza'],
  ['nuez', 'nueces'],
  ['tibio', 'tibia', 'tibieza']
];
for (const fam of familias) {
  const rs = new Set(fam.map((w) => P.raiz(sinTilde(w))));
  if (rs.size !== 1) { fails++; console.log(`✗ familia ${fam.join('/')}: ${[...rs].join(', ')}`); }
}
// Palabras que no deben confundirse.
for (const [a, b] of [['luna', 'lunes'], ['copo', 'copa'], ['helado', 'helada'], ['sombrilla', 'sombra'], ['segador', 'segado']]) {
  const ea = P.analyze([a]).criteria[0], eb = P.analyze([b]).criteria[0];
  if (ea.season && ea.season === eb.season) { fails++; console.log(`✗ «${a}» y «${b}» dan la misma estación (${ea.season})`); }
}

// Estación: [versos, estación esperada, fuerza o estado]
const est = [
  [['Tarde cálida', 'el perro duerme', 'junto al portal'], 'verano', 'implícita'],
  [['Calidez del sol', 'sobre la piedra', 'una lagartija'], 'verano', 'implícita'],
  [['Lluvia tibia', 'sobre los brotes', 'del almendro'], 'primavera', 'clara'],
  [['Nieve en el tejado', 'dentro, el calor', 'de la estufa'], 'invierno', 'clara'],
  [['Hace un frío', 'que tirita el perro', 'bajo la manta'], 'invierno', 'clara'],
  [['Nieve en la sierra', 'en el valle el calor', 'pesa'], null, 'warn'],
  [['Cigarras y nieve', 'el niño come helado', 'en la puerta'], null, 'bad'],
  [['Cae la hoja', 'sobre el agua quieta', 'y se moja'], null, 'warn']
];
for (const [lines, season, f] of est) {
  const c = P.analyze(lines).criteria[0];
  const got = season ? c.fuerza : c.status;
  if (c.season !== season || got !== f) { fails++; console.log(`✗ «${lines.join(' / ')}»: ${c.season} ${got} (esperado ${season} ${f})`); }
}

console.log(fails ? `\n${fails} fallos` : `Todo correcto (${cases.length + est.length} haikus, ${Object.keys(times).length} formas verbales, ${familias.length} familias).`);
process.exit(fails ? 1 : 0);
