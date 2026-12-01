const assert = require('node:assert');
const P = require('../renderer/parte-logica.js');

const extractos = [
  { cliente: 'Cogru', datos: { bl: 'MIAQMA008594', buque: 'INDIGO', viaje: '007S', descripcion: 'RTZ 24/12 OZ CAN COLA' } },
  { cliente: 'Frutas Selectas', datos: { bl: 'CWPS1', buque: 'QUETZAL', viaje: 'CUB6129', descripcion: 'POLLO' } },
  { cliente: 'Frutas Selectas', datos: { bl: 'SMLU1', buque: 'SEABOARD LEGEND', viaje: '11', descripcion: 'NECTAR', booking: 'MIA 9313004 A' } },
  { cliente: 'Lazaro', datos: { bl: 'SDR1', buque: 'SIDRA AHLAM', viaje: 'HMS2603', descripcion: 'ACEITE' } },
  { cliente: '', datos: { bl: 'X1', buque: 'VIOLET', viaje: '128S' } },
];
const contenedores = [
  ...['A', 'B', 'C', 'D'].map((x) => ({ bl: 'MIAQMA008594', codigo: 'XXXU000000' + x, pasos: { bl: '2026-11-15' }, gestion: { punto: 7, nota: 'documentos con el apoderado' } })),
  { bl: 'CWPS1', codigo: 'CAXU1', pasos: { patio: '2026-11-26' } },
  { bl: 'CWPS1', codigo: 'CAXU2', pasos: { patio: '2026-11-26', liberacion: '2026-11-28' } },
  { bl: 'CWPS1', codigo: 'CAXU3', pasos: { patio: '2026-11-26', liberacion: '2026-11-28', extraccion: '2026-11-28' } },
  { bl: 'SMLU1', codigo: 'SMLU2', pasos: {} },
  { bl: 'SDR1', codigo: 'GESU1', pasos: {} },
  { bl: 'X1', codigo: 'PREU1', pasos: {} },
];
const viajes = [
  { key: 'INDIGO / 007S', fechaArribo: '2026-11-20T11:18', manifiesto: '0615/2026' },
  { key: 'QUETZAL / CUB6129', fechaArribo: '2026-11-25T20:30', manifiesto: '0627/2026' },
  { key: 'SIDRA AHLAM / HMS2603', fechaArribo: '2026-11-28T14:18' }, // arribado sin manifiesto → punto 6
  { key: 'SEABOARD LEGEND / 11', etaNaviera: '2026-12-02T15:00' },
];
const bookings = [{ numero: 'MIA 9313004 A', cliente: 'Frutas Selectas' }, { numero: '10012389', cliente: 'Lazaro', buque: 'VIOLET', viaje: '128S' }];
const r = P.armar({ extractos, contenedores, viajes, bookings });
assert.deepStrictEqual([r.porPunto[1], r.porPunto[6], r.porPunto[7], r.porPunto[0], r.porPunto[10], r.enPuerto, r.total], [1, 1, 4, 1, 2, 7, 9]);
assert.deepStrictEqual(r.sinSet.map((b) => b.numero), ['10012389']); // MIA 9313004 A ya tiene BL
// Filtro de varios clientes a la vez (y "sin cliente").
const f = P.armar({ extractos, contenedores, viajes, bookings, filtroClientes: ['Cogru', 'Lazaro'] });
assert.deepStrictEqual([f.porPunto[7], f.porPunto[6], f.porPunto[10], f.total, f.sinSet.length], [4, 1, 0, 5, 1]);
const s = P.armar({ extractos, contenedores, viajes, bookings, filtroClientes: [P.SIN_CLIENTE] });
assert.deepStrictEqual([s.total, s.porPunto[10]], [1, 1]);
// Texto del parte.
const t = P.texto(r, { fecha: 'domingo 29/11/2026', clientes: [] });
assert.match(t, /^ESTADO DE SITUACIÓN DE IMPORTACIONES — domingo 29\/11\/2026, 4:00 p\.m\./);
assert.match(t, /7\. Pendiente importadora: 4 contenedores\.\n   - RTZ 24\/12 OZ CAN COLA · BL MIAQMA008594 · cliente Cogru · INDIGO\/007S · manif\. 0615\/2026: XXXU000000A, XXXU000000B, XXXU000000C, XXXU000000D — documentos con el apoderado/);
assert.match(t, /1\. Liberados pendientes por extraer: 1 contenedor\./);
assert.match(t, /Sin clasificar .*: 1 contenedor\./);
assert.match(t, /TOTAL DE CONTENEDORES EN PUERTO: 7\. TOTAL GENERAL: 9 \(más 1 booking\(s\) sin set\)\./);
console.log('OK: parte de las 4');

// Un BL con cliente de la carga y un contenedor con otro cliente del equipo: cuenta para los dos.
{
  const P2 = require('../renderer/parte-logica.js');
  const r = P2.armar({
    extractos: [{ cliente: 'Cogru', datos: { bl: 'BLX', buque: 'B', viaje: '1' } }],
    contenedores: [{ bl: 'BLX', codigo: 'AAAU1111110', pasos: {} }, { bl: 'BLX', codigo: 'BBBU2222220', clienteEquipo: 'Lazaro', pasos: {} }],
    viajes: [], bookings: [],
  });
  assert.strictEqual(r.filas.length, 2);
  assert.deepStrictEqual(r.filas.map((f) => f.cliente), ['Cogru', 'Cogru']); // cliente de la carga en los dos
  assert.deepStrictEqual(r.filas.map((f) => f.equipo).sort(), ['', 'Lazaro']); // y el del equipo en el suyo
  const solo = P2.armar({ extractos: [{ cliente: 'Cogru', datos: { bl: 'BLX', buque: 'B', viaje: '1' } }], contenedores: [{ bl: 'BLX', codigo: 'AAAU1111110', pasos: {} }, { bl: 'BLX', codigo: 'BBBU2222220', clienteEquipo: 'Lazaro', pasos: {} }], viajes: [], bookings: [], filtroClientes: ['Lazaro'] });
  assert.deepStrictEqual(solo.filas.map((f) => f.conts), [['BBBU2222220']]);
  const cog = P2.armar({ extractos: [{ cliente: 'Cogru', datos: { bl: 'BLX', buque: 'B', viaje: '1' } }], contenedores: [{ bl: 'BLX', codigo: 'AAAU1111110', pasos: {} }, { bl: 'BLX', codigo: 'BBBU2222220', clienteEquipo: 'Lazaro', pasos: {} }], viajes: [], bookings: [], filtroClientes: ['Cogru'] });
  assert.strictEqual(cog.filas.reduce((t, f) => t + f.conts.length, 0), 2); // para la carga cuentan los dos
  console.log('OK: cliente de la carga y cliente del equipo en el parte');
}

// Un BL con 2 contenedores y 4 clientes: cada contenedor con su dueño de la carga y su dueño del equipo.
{
  const P3 = require('../renderer/parte-logica.js');
  const base = { extractos: [{ cliente: '', datos: { bl: 'BLY', buque: 'B', viaje: '1' } }], viajes: [], bookings: [],
    contenedores: [{ bl: 'BLY', codigo: 'AAAU1111110', clienteCarga: 'Cogru', clienteEquipo: 'Naviera X', pasos: {} }, { bl: 'BLY', codigo: 'BBBU2222220', clienteCarga: 'Lazaro', clienteEquipo: 'Janio', pasos: {} }] };
  const r = P3.armar(base);
  assert.strictEqual(r.filas.length, 2);
  for (const [cli, cont] of [['Cogru', 'AAAU1111110'], ['Naviera X', 'AAAU1111110'], ['Lazaro', 'BBBU2222220'], ['Janio', 'BBBU2222220']]) {
    assert.deepStrictEqual(P3.armar({ ...base, filtroClientes: [cli] }).filas.map((f) => f.conts), [[cont]], cli);
  }
  console.log('OK: 4 clientes en un BL de 2 contenedores');
}
