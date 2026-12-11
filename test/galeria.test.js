// Ejecutar con:  node test/galeria.test.js
const assert = require('node:assert');
const { abrirDB, insertar, sembrar, listar, consultaFts } = require('../server.js');
const SEMILLA = require('../data/semilla.js');

const db = abrirDB(':memory:');

// Toda la semilla cumple y entra una sola vez.
const s = sembrar(db, SEMILLA);
assert.deepStrictEqual(s.invalidos, [], 'Semilla inválida: ' + JSON.stringify(s.invalidos));
assert.strictEqual(s.creados, SEMILLA.length);
assert.strictEqual(sembrar(db, SEMILLA).creados, 0, 'resembrar no debe duplicar');

// Repetidos: misma huella aunque cambien tildes, mayúsculas, signos o espacios.
const r1 = insertar(db, 'HOJAS DE OTOÑO\n cubren el viejo banco \nNadie se sienta');
assert.strictEqual(r1.estado, 'repetido');
assert.ok(r1.id > 0);

// No cumple → no entra.
const r2 = insertar(db, 'Mi alma está triste,\nrecordaba la nieve\nsobre las rosas.');
assert.strictEqual(r2.estado, 'invalido');
assert.ok(r2.fallos.length > 0);

// Uno nuevo válido sí entra y aparece el primero.
const r3 = insertar(db, 'Hojas de otoño\ncubren el viejo banco.\nNadie lo mira.');
assert.strictEqual(r3.estado, 'creado');
assert.strictEqual(listar(db, {}).items[0].id, r3.id);

// Paginación.
const total = SEMILLA.length + 1;
const p1 = listar(db, { por: 9 });
assert.strictEqual(p1.total, total);
assert.strictEqual(p1.paginas, Math.ceil(total / 9));
assert.strictEqual(p1.items.length, 9);
const ultima = listar(db, { por: 9, pagina: 999 });
assert.strictEqual(ultima.pagina, p1.paginas, 'una página fuera de rango se ajusta a la última');
assert.strictEqual(ultima.items.length, total - 9 * (p1.paginas - 1));

// Búsqueda por palabras: sin tildes, por prefijo y con varias palabras (Y).
assert.strictEqual(consultaFts('otoño, viej'), '"otoño"* "viej"*');
assert.strictEqual(consultaFts('  ¿?  '), null);
const sinTilde = listar(db, { q: 'otono' });
assert.ok(sinTilde.total >= 2 && sinTilde.items.every((it) => /otoño/i.test(it.lineas.join(' '))));
assert.strictEqual(listar(db, { q: 'gato' }).total, 3);
assert.strictEqual(listar(db, { q: 'gato luna' }).total, 1);
assert.strictEqual(listar(db, { q: 'xyzzy' }).total, 0);

// Filtros por criterio, combinables entre sí y con la búsqueda.
const inv = listar(db, { estacion: 'invierno', por: 48 });
assert.ok(inv.total > 0 && inv.items.every((it) => it.estacion === 'invierno'));
const contra = listar(db, { corte: 'contradicción', por: 48 });
assert.ok(contra.total > 0 && contra.items.every((it) => it.etiquetas.corte.includes('contradicción')));
const dieresis = listar(db, { recurso: 'diéresis' });
assert.strictEqual(dieresis.total, 1);
const combo = listar(db, { estacion: 'invierno', sentido: 'oído', q: 'perro' });
assert.ok(combo.items.every((it) => it.estacion === 'invierno' && it.etiquetas.sentido.includes('oído')));

// Facetas: cada una cuenta con los demás filtros aplicados, no con el suyo.
const f = listar(db, { estacion: 'invierno' }).facetas;
assert.ok(f.estacion.length >= 4, 'la faceta propia no se filtra a sí misma');
const sumaCortes = f.corte.find((x) => x.valor === 'corte').n;
assert.ok(sumaCortes <= inv.total);

console.log(`Todo correcto: ${total} haikus, ${p1.paginas} páginas, facetas ${Object.keys(p1.facetas).join(', ')}.`);
