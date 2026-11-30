const assert = require('node:assert');
const E = require('../estado-claude.js');
const d = {
  extractos: [{ cliente: 'Cogru', datos: { bl: 'TEST0000001', buque: 'BUQUE A', viaje: '1N', contenedores: 'ABCU1234565' }, seguimiento: { buque: 'BUQUE B', viaje: '2N' }, cif: { valor: 1000, moneda: 'USD' } }],
  contenedores: [{ bl: 'TEST0000001', codigo: 'ABCU1234565', pasos: { patio: '2026-11-26T01:50', liberacion: '2026-11-27T11:00' }, gestion: { punto: 7, nota: 'documentos' } }],
  viajes: [{ key: 'BUQUE A / 1N', buque: 'BUQUE A', viaje: '1N', oculto: { cuando: 'x' } }],
  deudas: [{ id: 'D1', bl: 'TEST0000001', importe: 500, moneda: 'CUP' }],
  pagos: [{ aplicaciones: [{ deuda: 'D1', importe: 200 }] }],
  bookings: [],
};
const r = E.generar(d, new Date('2026-11-30T10:00:00Z'));
assert.strictEqual(r.json.bls[0].buque, 'BUQUE B');
assert.strictEqual(r.json.bls[0].buqueDelBL, 'BUQUE A / 1N');
assert.strictEqual(r.json.contenedores[0].transferencia, '2026-11-27T11:00');
assert.strictEqual(r.json.cuentas[0].saldo, 300);
assert.ok(r.json.viajes[0].sinCarga);
assert.ok(/Descarga: 26\/11\/2026 01:50/.test(r.md));
assert.ok(/Parte de las 4: 7 · Pendiente importadora — documentos/.test(r.md));
assert.ok(/Saldo: CUP 300\.00/.test(r.md));
assert.ok(/Ya no trae carga/.test(r.md));
console.log('OK: estado para Claude');

// Pendientes para Claude, cambios de Beatriz y diferencias.
{
  const ahora = new Date('2026-12-01T10:00:00Z');
  const d2 = {
    extractos: [{ datos: { bl: 'BL1', buque: 'BUQUE A', viaje: '1N' } }, { datos: { bl: 'BL2', buque: 'BUQUE B', viaje: '2N' } }],
    viajes: [
      { key: 'BUQUE A / 1N', buque: 'BUQUE A', viaje: '1N', estadoPortal: 'Arribado', fechaArribo: '2026-11-28T10:00', cambios: [] },
      { key: 'BUQUE B / 2N', buque: 'BUQUE B', viaje: '2N', etaPortal: '2026-11-29T08:00', cambios: [{ cuando: '2026-11-30T12:00:00Z', campo: 'etaPortal', antes: '', despues: '2026-11-29T08:00', fuente: 'a mano' }] },
    ],
    contenedores: [
      { bl: 'BL1', codigo: 'ABCU1234565', pasos: {}, cambios: [] },
      { bl: 'BL1', codigo: 'DEFU6543210', pasos: { patio: '2026-11-29T10:00', liberacion: '2026-11-30T10:00' }, cambios: [{ cuando: '2026-11-30T13:00:00Z', paso: 'liberacion', antes: '', despues: '2026-11-30T10:00' }] },
    ],
    bookings: [{ numero: 'BK9', naviera: 'CROWLEY' }],
    ultimaActualizacion: { cuando: '2026-11-30T11:00:00Z', origen: 'Archivo', cambios: 3, detalle: ['X'], avisos: ['BL Z no está'], noLeidas: ['ETA Mariel: 01/12/2026'] },
    conflictos: [{ tipo: 'contenedor', key: 'DEFU6543210', bl: 'BL1', campo: 'liberacion', nombre: 'Liberación', tuyo: '2026-11-30T10:00', claude: '2026-11-30T15:00' }],
  };
  const r2 = E.generar(d2, ahora);
  const p = r2.json.pendientesParaClaude;
  assert.ok(p.buques.some((x) => /BUQUE B.*ya pasó/.test(x)), JSON.stringify(p.buques));
  assert.ok(p.contenedores.some((x) => /ABCU1234565.*arribó y no consta la descarga/.test(x)));
  assert.ok(p.contenedores.some((x) => /DEFU6543210.*sin salida/.test(x)));
  assert.ok(p.bookings.some((x) => /BK9.*sin buque/.test(x)));
  assert.strictEqual(r2.json.cambiosDeBeatrizDesdeElUltimoParte.length, 2);
  assert.strictEqual(r2.json.diferenciasPorDecidir.length, 1);
  assert.ok(/Líneas que no entendí/.test(r2.md) && /ETA Mariel: 01\/12\/2026/.test(r2.md));
  console.log('OK: pendientes, acuse y diferencias para Claude');
}

// Lo puesto a mano manda: el parte no lo pisa y deja la diferencia.
{
  const K = require('../renderer/calendario-logica.js');
  const C = require('../renderer/contenedores-logica.js');
  const g = [{ key: 'X / 1', etaPortal: '2026-12-01T08:00', cambios: [{ campo: 'etaPortal', fuente: 'a mano' }] }];
  const r = K.aplicar(g, [{ key: 'X / 1', etaPortal: '2026-12-02T08:00', manifiesto: '0001/2026' }], 'c', { respetarManual: true });
  assert.strictEqual(r.viajes[0].etaPortal, '2026-12-01T08:00');
  assert.strictEqual(r.viajes[0].manifiesto, '0001/2026');
  assert.strictEqual(r.conflictos.length, 1);
  const r2 = K.aplicar(g, [{ key: 'X / 1', etaPortal: '2026-12-02T08:00' }], 'c', { respetarManual: true, rechazados: [{ tipo: 'viaje', key: 'X / 1', campo: 'etaPortal', claude: '2026-12-02T08:00' }] });
  assert.strictEqual(r2.conflictos.length, 0);
  const cs = [{ codigo: 'ABCU1234565', bl: 'BL1', pasos: { patio: '2026-11-26T01:00' }, cambios: [{ paso: 'patio', despues: '2026-11-26T01:00' }] }];
  const rc = C.aplicarParte(cs, [{ codigo: 'ABCU1234565', bl: 'BL1', patio: '2026-11-26T05:00', liberacion: '2026-11-27T10:00' }], 'c');
  assert.strictEqual(rc.contenedores[0].pasos.patio, '2026-11-26T01:00');
  assert.strictEqual(rc.contenedores[0].pasos.liberacion, '2026-11-27T10:00');
  assert.strictEqual(rc.conflictos.length, 1);
  console.log('OK: lo puesto a mano no se pisa');
}
