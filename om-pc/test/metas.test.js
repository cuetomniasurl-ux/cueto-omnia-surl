const assert = require('node:assert');
const M = require('../renderer/metas-logica.js');

// Días hábiles: después del día de inicio, hasta el final incluido; sábado y domingo no cuentan.
assert.strictEqual(M.diasHabiles('2026-11-17T13:42', '2026-11-21'), 3); // martes → sábado
assert.strictEqual(M.diasHabiles('2026-11-20', '2026-11-20'), 0);
assert.strictEqual(M.diasHabiles('2026-11-20', '2026-11-21'), 0);       // viernes → sábado
assert.strictEqual(M.diasHabiles('2026-11-12', '2026-11-16'), 2);       // jueves → lunes
assert.strictEqual(M.diasHabiles('2026-11-13', '2026-11-16'), 1);
assert.strictEqual(M.diasHabiles('2026-11-21', '2026-11-20'), 0);

// Tramos: hecho en meta, un día por encima (ámbar), en curso con días que quedan, sin empezar.
assert.deepStrictEqual(M.evaluarTramo('2026-11-16', '2026-11-17', 0).color, 'ambar');
assert.deepStrictEqual(M.evaluarTramo('2026-11-16', '2026-11-19', 0).color, 'rojo');
const c = M.evaluarTramo('2026-11-20', null, 5, new Date(2026, 10, 25));
assert.deepStrictEqual([c.estado, c.dias, c.quedan, c.color], ['curso', 3, 2, 'verde']);
assert.strictEqual(M.evaluarTramo('2026-11-20', null, 3, new Date(2026, 10, 25)).color, 'ambar');
assert.strictEqual(M.evaluarTramo('2026-11-20', null, 2, new Date(2026, 10, 25)).color, 'rojo');
assert.strictEqual(M.evaluarTramo(null, null, 2).color, 'gris');

// Viajes: LEGEND 9 (completo, todo en verde) y CUB6128 (2 contenedores un día tarde).
const extractos = [
  { datos: { bl: 'SMLU9300458A', buque: 'SEABOARD LEGEND', viaje: '9', naviera: 'SEABOARD' } },
  { datos: { bl: 'CWPS1', buque: 'QUETZAL', viaje: 'CUB6128' } },
  { datos: { bl: 'MIAQ1', buque: 'INDIGO', viaje: '007S' } },
];
const p = (patio, liberacion, extraccion) => ({ patio, liberacion, extraccion });
const contenedores = [
  ...[1, 2].map((i) => ({ bl: 'SMLU9300458A', codigo: 'L' + i, pasos: p('2026-11-20T08:00', '2026-11-20T15:00', '2026-11-21T09:00') })),
  { bl: 'CWPS1', codigo: 'Q1', pasos: p('2026-11-13', '2026-11-16', '2026-11-16') },
  { bl: 'CWPS1', codigo: 'Q2', pasos: p('2026-11-13', '2026-11-16', '2026-11-17') },
  { bl: 'MIAQ1', codigo: 'I1', pasos: {} },
];
const viajesCal = [
  { key: 'SEABOARD LEGEND / 9', fechaArribo: '2026-11-17T13:42' },
  { key: 'INDIGO / 007S', fechaArribo: '2026-11-20T11:18' },
];
const vs = M.viajes({ extractos, contenedores, viajesCal, llegadas: { 'QUETZAL / CUB6128': '2026-11-12' }, hoy: new Date(2026, 10, 25) });
const leg = vs.find((v) => v.key === 'SEABOARD LEGEND / 9');
assert.deepStrictEqual([leg.completo, leg.tramos.patioLib.diasMax, leg.tramos.libExt.diasMax, leg.tramos.llegExt.diasMax, leg.color], [true, 0, 0, 3, 'verde']);
const q = vs.find((v) => v.key === 'QUETZAL / CUB6128');
assert.deepStrictEqual([q.llegadaFuente, q.tramos.patioLib.color, q.tramos.libExt.color, q.tramos.libExt.enMeta, q.tramos.llegExt.diasMax, q.color], ['manual', 'verde', 'ambar', 1, 3, 'ambar']);
const ind = vs.find((v) => v.key === 'INDIGO / 007S');
assert.deepStrictEqual([ind.completo, ind.tramos.patioLib.color, ind.tramos.llegExt.estado, ind.tramos.llegExt.quedan, ind.tramos.llegExt.color], [false, 'gris', 'curso', 2, 'verde']);
assert.strictEqual(M.referencia(vs).key, 'SEABOARD LEGEND / 9');
// Metas editables.
const vs2 = M.viajes({ extractos, contenedores, viajesCal, limites: { libExt: 1 }, llegadas: { 'QUETZAL / CUB6128': '2026-11-12' }, hoy: new Date(2026, 10, 25) });
assert.strictEqual(vs2.find((v) => v.key === 'QUETZAL / CUB6128').tramos.libExt.color, 'verde');
console.log('OK: metas de eficiencia');
