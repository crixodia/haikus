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

console.log(fails ? `\n${fails} fallos` : `Todo correcto (${cases.length} haikus, ${Object.keys(times).length} formas verbales).`);
process.exit(fails ? 1 : 0);
