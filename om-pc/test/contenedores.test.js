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
  ['BL → Patio', '', false],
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
const conBL = K.tramos({ bl: '2026-11-18T10:00', patio: '2026-11-20T08:00', devolucion: '2026-11-25T09:00', liberacion: '2026-11-22T10:00', extraccion: '2026-11-23T09:00' });
assert.strictEqual(conBL.tramos[0].texto, '1 d 22 h');
assert.strictEqual(conBL.total.texto, '6 d 23 h'); // desde la llegada del BL
assert.strictEqual(K.estadoDe({ bl: '2026-11-18T10:00' }), 'bl');
assert.deepStrictEqual(K.avisos({ patio: '2026-11-20T08:00' }), []); // sin llegada del BL no se avisa (es automática)
console.log('OK: contenedores');

// Parte de Claude (portal del Mariel): Descarga → patio, Salida → extracción, Entrada → devolución.
{
  const Kc = require('../renderer/calendario-logica.js');
  const pp = Kc.parsearParte('━━━━\nContenedor: XXXU 992002-3\nBL: CWPS26282607\nDescarga: 26/11/2026 01:50\nSalida: 28/11/2026 09:15\n━━━━\nContenedor: AAAU1111110\nEntrada: 29/11/2026 10:00\n━━━━');
  assert.strictEqual(pp.contenedores.length, 2);
  assert.strictEqual(pp.viajes.length + pp.bookings.length, 0);
  const lista = [
    { codigo: 'XXXU9920023', bl: 'CWPS26282607', pasos: { patio: '2026-11-26T02:00' }, cambios: [] },
    { codigo: 'AAAU1111110', bl: 'VIEJO', pasos: { devolucion: '2026-01-01T00:00' }, creado: 1, cambios: [] },
    { codigo: 'AAAU1111110', bl: 'NUEVO', pasos: { extraccion: '2026-11-28T00:00' }, creado: 2, cambios: [] },
  ];
  const r = K.aplicarParte(lista, pp.contenedores, '2026-11-29T10:00:00Z');
  assert.deepStrictEqual(r.contenedores[0].pasos, { patio: '2026-11-26T01:50', extraccion: '2026-11-28T09:15' });
  assert.strictEqual(r.contenedores[1].pasos.devolucion, '2026-01-01T00:00');
  assert.strictEqual(r.contenedores[2].pasos.devolucion, '2026-11-29T10:00');
  assert.strictEqual(r.contenedores[0].cambios.length, 2);
  console.log('OK: contenedores desde el parte de Claude');
}

// Transferencia = liberación (por contenedor o por BL entero).
{
  const Kc = require('../renderer/calendario-logica.js');
  const pp = Kc.parsearParte('━━━━\nContenedor: XXXU9920023\nBL: CWPS26282607\nTransferencia: 27/11/2026 11:00\n━━━━\nBL: SDR26TRCU634397-2\nTransferencia: 28/11/2026 09:30\n━━━━');
  const lista = [
    { codigo: 'XXXU9920023', bl: 'CWPS26282607', pasos: { patio: '2026-11-26T01:50' }, cambios: [] },
    { codigo: 'GESU5406342', bl: 'SDR26TRCU634397-2', pasos: {}, cambios: [] },
    { codigo: 'GESU5406343', bl: 'SDR26TRCU634397-2', pasos: {}, cambios: [] },
  ];
  const r = K.aplicarParte(lista, pp.contenedores, '2026-11-29T10:00:00Z');
  assert.strictEqual(r.contenedores[0].pasos.liberacion, '2026-11-27T11:00');
  assert.strictEqual(r.contenedores[1].pasos.liberacion, '2026-11-28T09:30');
  assert.strictEqual(r.contenedores[2].pasos.liberacion, '2026-11-28T09:30');
  console.log('OK: transferencia = liberación');
}
