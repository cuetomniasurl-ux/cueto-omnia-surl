const assert = require('node:assert');
const K = require('../renderer/contenedores-logica.js');

assert.deepStrictEqual(K.desglosar('MSKU1234565 (40HC)'), [{ codigo: 'MSKU1234565', tipo: '40HC' }]);
assert.deepStrictEqual(K.desglosar('MSKU1234565, CMAU1234564 (40HC, 20GP)'), [{ codigo: 'MSKU1234565', tipo: '' }, { codigo: 'CMAU1234564', tipo: '' }]);
assert.deepStrictEqual(K.desglosar('ABCU1234561 ⚠ revisar dígito'), [{ codigo: 'ABCU1234561', tipo: '' }]);
assert.deepStrictEqual(K.desglosar(''), []);

assert.strictEqual(K.duracion('2026-11-20T08:00', '2026-11-20T13:30').texto, '5 h 30 min');
assert.strictEqual(K.duracion('2026-11-20T08:00', '2026-11-22T11:00').texto, '2 d 3 h');
assert.strictEqual(K.duracion('2026-11-20T08:00', '2026-11-22T11:00').horas, 51);
assert.strictEqual(K.duracion('2026-11-20T08:00', '2026-11-20T08:40').texto, '40 min');
assert.strictEqual(K.duracion('2026-11-21T08:00', '2026-11-20T08:00').texto, '−1 d');
assert.strictEqual(K.duracion('', '2026-11-20T08:00'), null);

const pasos = { patio: '2026-11-20T08:00', liberacion: '2026-11-22T10:00', extraccion: '2026-11-23T09:00' };
assert.strictEqual(K.estadoDe(pasos), 'extraccion');
assert.strictEqual(K.estadoDe({}), 'sin-datos');
const t = K.tramos(pasos, new Date('2026-11-28T09:00'));
assert.deepStrictEqual(t.tramos.map((x) => [x.nombre, x.texto, x.enCurso]), [
  ['Patio → Liberación', '2 d 2 h', false],
  ['Liberación → Extracción', '23 h', false],
  ['Extracción → Devolución', '5 d', true], // lleva 5 días sin devolver
]);
assert.strictEqual(t.total.texto, '8 d 1 h'); assert.ok(t.total.enCurso);
const fin = K.tramos({ ...pasos, devolucion: '2026-11-25T09:00' });
assert.strictEqual(fin.total.texto, '5 d 1 h'); assert.ok(!fin.total.enCurso);
assert.deepStrictEqual(K.avisos({ patio: '2026-11-20T08:00', liberacion: '2026-11-19T08:00' }), ['Liberación es anterior a llegada a patio.']);
assert.deepStrictEqual(K.avisos({ extraccion: '2026-11-20T08:00' }), ['Falta llegada a patio.', 'Falta liberación.']);
assert.deepStrictEqual(K.avisos(pasos), []);
console.log('OK: contenedores');
