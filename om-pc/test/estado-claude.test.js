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
