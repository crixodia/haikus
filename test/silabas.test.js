// Ejecutar con:  node test/silabas.test.js
const assert = require('node:assert');
const { analyzeWord, analyzeLine } = require('../js/silabas.js');

const words = {
  // palabra: silabeo esperado
  ahora: 'a-ho-ra', país: 'pa-ís', baúl: 'ba-úl', huevo: 'hue-vo', buey: 'buey',
  averiguáis: 'a-ve-ri-guáis', pingüino: 'pin-güi-no', guitarra: 'gui-ta-rra',
  queso: 'que-so', ciudad: 'ciu-dad', cuidado: 'cui-da-do', reír: 're-ír', leer: 'le-er',
  poeta: 'po-e-ta', aéreo: 'a-é-re-o', oído: 'o-í-do', río: 'rí-o', huí: 'huí',
  construí: 'cons-truí', prohibido: 'prohi-bi-do', ahí: 'a-hí', búho: 'bú-ho',
  alcohol: 'al-co-hol', zanahoria: 'za-na-ho-ria', Paraguay: 'Pa-ra-guay', hoy: 'hoy',
  rey: 'rey', reyes: 're-yes', mayo: 'ma-yo', y: 'y', estoy: 'es-toy',
  cigüeña: 'ci-güe-ña', vergüenza: 'ver-güen-za', süave: 'sü-a-ve', camión: 'ca-mión',
  murciélago: 'mur-cié-la-go', instante: 'ins-tan-te', obstruir: 'obs-truir',
  transatlántico: 'tran-sa-tlán-ti-co', lluvia: 'llu-via', aire: 'ai-re', aún: 'a-ún',
  reúne: 're-ú-ne', veía: 've-í-a', caer: 'ca-er', creo: 'cre-o', héroe: 'hé-ro-e',
  geografía: 'ge-o-gra-fí-a', creíais: 'cre-í-ais', huía: 'huí-a', deshacer: 'des-ha-cer',
  glorïoso: 'glo-rï-o-so', Ahumado: 'Ahu-ma-do', Hielo: 'Hie-lo', pájaro: 'pá-ja-ro'
};

let fails = 0;
for (const [w, expected] of Object.entries(words)) {
  const got = analyzeWord(w).syllables.map((s) => s.text).join('-');
  if (got !== expected) { fails++; console.log(`✗ ${w}: ${got} (esperado ${expected})`); }
}

const lines = [
  ['un viejo estanque', 5],
  ['se zambulle una rana', 7],
  ['ruido del agua', 5],
  ['Hojas de otoño', 5],
  ['cubren el viejo banco.', 7],
  ['Nadie se sienta.', 5],
  ['la hierba alta', 4],          // sin sinalefa ante «hie»: la-hier-ba‿al-ta
  ['cae la tarde. Ella espera', 9], // pausa fuerte: de‿E no se funde
  ['agua y aire', 4],
  ['oh alma mía', 4]               // h final muda: oh‿al-ma-mí-a
];
for (const [l, n] of lines) {
  const r = analyzeLine(l);
  const shown = r.groups.map((g) => g.map((p) => p.text).join('‿')).join(' · ');
  if (r.count !== n) { fails++; console.log(`✗ «${l}»: ${r.count} (esperado ${n}) → ${shown}`); }
  else console.log(`✓ «${l}» = ${r.count} → ${shown}`);
}

// Sinalefa deshecha a mano
assert.strictEqual(analyzeLine('un viejo estanque', { 0: false, 1: false }).count, 6);
// Ley del acento final
const ag = analyzeLine('canta el reloj');
assert.strictEqual(ag.finalType, 'aguda'); assert.strictEqual(ag.metricCount, ag.count + 1);
const es = analyzeLine('vuela un pájaro');
assert.strictEqual(es.finalType, 'esdrújula'); assert.strictEqual(es.metricCount, es.count - 1);

console.log(fails ? `\n${fails} fallos` : `\nTodo correcto (${Object.keys(words).length} palabras, ${lines.length} versos).`);
process.exit(fails ? 1 : 0);
