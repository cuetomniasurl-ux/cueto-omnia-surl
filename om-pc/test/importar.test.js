const assert = require('node:assert');
const I = require('../renderer/importar-logica.js');

const paquete = {
  formato: 'om-paquete-1',
  bls: [
    { bl: 'cwps26282607', cliente: 'Cogru', buque: 'QUETZAL', viaje: 'CUB6129', booking: 'cat40287311', contenedores: 'XXXU9920023 (40RH)', factura: '100629', cif: { valor: '27,130.13', moneda: 'USD', pct: 6 }, expediente: { numero: '0163' } },
    { bl: 'MEDUQ8812345', cliente: 'Otro', naviera: 'MSC' }, // ya existe: solo completa lo vacío
    { cliente: 'sin numero' },
  ],
  bookings: [{ numero: '10012389', naviera: 'Puerto Rio', cliente: 'Lazaro' }, { numero: '10012228', buque: 'violet' }],
  deudas: [
    { tipo: 'bl', bl: 'OLDU1', importe: 1500, moneda: 'USD' },
    { tipo: 'bl', bl: 'OLDU1', importe: 1500, moneda: 'USD' }, // repetida
    { tipo: 'otra', concepto: 'Almacenaje', acreedor: 'Terminal', factura: 'T-77', fecha: '18/11/2026', importe: '420.00', moneda: 'USD' },
    { tipo: 'otra', concepto: 'Sin importe' },
  ],
  pagos: [
    { fecha: '25/11/2026', importe: 2000, moneda: 'USD', referencia: 'TRF-1', aplicaciones: [{ bl: 'OLDU1', importe: 1500 }, { concepto: 'Almacenaje', importe: 420 }] },
    { fecha: '26/11/2026', importe: 100, referencia: 'YA-ESTA' },
  ],
  contenedores: [
    { bl: 'SMLU9269407A', codigo: 'SMLU 463869-1', tipo: '40hc', pasos: { patio: '20/11/2026 08:00', devolucion: '2026-11-21T19:38' } },
    { bl: 'MEDUQ8812345', codigo: 'MSKU1234565', pasos: { patio: '19/11/2026 10:00', liberacion: '22/11/2026 09:00' } },
    { bl: 'X', codigo: 'malo' },
  ],
};
const actual = {
  extractos: [{ id: 'e1', creado: 1, cliente: '', datos: { bl: 'MEDUQ8812345', naviera: '', buque: 'MSC ANNA' } }],
  bookings: [{ numero: '10012228', naviera: 'PUERTO RIO', buque: '' }],
  pagos: [{ id: 'p0', referencia: 'YA-ESTA', importe: 100, fecha: '2026-11-26', aplicaciones: [] }],
  contenedores: [{ id: 'c1', bl: 'MEDUQ8812345', codigo: 'MSKU1234565', pasos: { patio: '2026-11-19T11:00' }, cambios: [] }],
  clientes: ['Otro'],
};
const texto = 'Aquí tienes:\n```json\n' + JSON.stringify(paquete) + '\n```\nListo.';
const p = I.leer(texto);
const { datos, resumen } = I.planificar(actual, p, Date.UTC(2026, 10, 28));
console.log(I.resumenTexto(resumen));
assert.deepStrictEqual(resumen.bls, { nuevos: 1, completados: 1 });
const nuevo = datos.extractos.find((x) => x.datos.bl === 'CWPS26282607');
assert.strictEqual(nuevo.datos.booking, 'CAT40287311');
assert.deepStrictEqual(nuevo.cif, { valor: 27130.13, moneda: 'USD', pct: 6, fuente: '100629' });
assert.strictEqual(nuevo.expediente.numero, '0163');
const viejo = datos.extractos.find((x) => x.datos.bl === 'MEDUQ8812345');
assert.strictEqual(viejo.datos.naviera, 'MSC'); assert.strictEqual(viejo.datos.buque, 'MSC ANNA'); assert.strictEqual(viejo.cliente, 'Otro');
assert.deepStrictEqual(resumen.bookings, { nuevos: 1, completados: 1 });
assert.strictEqual(datos.bookings.find((b) => b.numero === '10012228').buque, 'VIOLET');
assert.deepStrictEqual(resumen.deudas, { nuevas: 2, repetidas: 1 });
assert.deepStrictEqual(resumen.pagos, { nuevos: 1, repetidos: 1 });
const pago = datos.pagos.find((x) => x.referencia === 'TRF-1');
assert.strictEqual(pago.fecha, '2026-11-25');
assert.strictEqual(pago.aplicaciones[1].nombre, 'Almacenaje');
assert.strictEqual(pago.sobrante, 80);
assert.deepStrictEqual(resumen.contenedores, { nuevos: 1, completados: 1 });
const ct = datos.contenedores.find((c) => c.codigo === 'SMLU4638691');
assert.deepStrictEqual(ct.pasos, { patio: '2026-11-20T08:00', devolucion: '2026-11-21T19:38' });
const ctv = datos.contenedores.find((c) => c.codigo === 'MSKU1234565');
assert.strictEqual(ctv.pasos.patio, '2026-11-19T11:00'); // no pisa lo que había
assert.strictEqual(ctv.pasos.liberacion, '2026-11-22T09:00');
assert.deepStrictEqual(datos.clientes, ['Cogru', 'Otro']);
assert.ok(resumen.avisos.length >= 3);
// El original no se toca hasta confirmar
assert.strictEqual(actual.extractos[0].datos.naviera, '');
assert.throws(() => I.leer('hola'), /No encuentro el paquete/);
assert.throws(() => I.leer('{"formato":"otro"}'), /formato de Om/);
assert.throws(() => I.leer('{ mal json }'), /no es un JSON válido/);
assert.throws(() => I.leer(I.instruccion()), /plantilla/);
// La plantilla de la instrucción es un paquete válido.
const plantilla = I.instruccion().slice(I.instruccion().indexOf('{'), I.instruccion().lastIndexOf('}') + 1);
assert.strictEqual(JSON.parse(plantilla).formato, 'om-paquete-1');
// Importe 0 en un BL = ya pagado: queda saldado.
const C = require('../renderer/cuentas-logica.js');
const p0 = I.planificar({ extractos: [], deudas: [] }, I.leer(JSON.stringify({ formato: 'om-paquete-1', bls: [{ bl: 'PAGADO1', cif: { valor: 10000 } }], deudas: [{ tipo: 'bl', bl: 'PAGADO1', importe: 0 }] })), 1);
const c0 = C.estadoCuentas(p0.datos.extractos, [], 6, p0.datos.deudas);
assert.deepStrictEqual(c0.map((c) => [c.bl, c.aPagar, c.estado]), [['PAGADO1', 0, 'pagado']]);
for (const f of [I.instruccion, I.instruccionCargaInicial]) {
  const t = f();
  assert.strictEqual(JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)).formato, 'om-paquete-1');
  assert.throws(() => I.leer(t), /plantilla/);
}
assert.match(I.instruccionCargaInicial(), /"deudas"/);
assert.ok(!/"deudas"/.test(I.instruccion()));
console.log('OK: importar paquete de Claude');

// ---- Actualizar con JSON de seguimiento ----
const K = require('../renderer/calendario-logica.js');
const seg = 'Aquí va:\n```json\n' + JSON.stringify({
  formato: 'om-paquete-1', generado: '2026-11-28 18:00',
  bls: [{ bl: 'CWPS26282607', buque: 'QUETZAL', viaje: 'CUB6129', naviera: 'CROWLEY', booking: 'CAT40287311', cliente: 'Cogru' }],
  viajes: [{ buque: 'QUETZAL', viaje: 'CUB6129', estadoPortal: 'Arribado', fechaEstado: '25/11/2026 20:30', manifiesto: '0627/2026', fuentes: ['portal del Mariel'] },
           { buque: 'SEABOARD LEGEND', viaje: '010', estadoPortal: 'Pronosticado', fechaEstado: '2026-11-30T10:00' }],
  bookings: [{ numero: '10012228', buque: 'VIOLET', viaje: '128S', ultimoEvento: 'Load on Vessel', zarpe: '28/11/2026 15:10', etaNaviera: '30/11/2026 08:00' },
             { numero: '10012389', naviera: 'PUERTO RIO' }],
}) + '\n```';
const pj = I.paqueteDeTexto(seg);
assert.ok(pj && pj.bls.length === 1);
const parteJ = K.parsearParte(I.jsonAParte(pj));
assert.deepStrictEqual(parteJ.viajes.map((v) => [v.key, v.estadoPortal, v.fechaArribo, v.etaPortal, v.manifiesto]), [
  ['QUETZAL / CUB6129', 'Arribado', '2026-11-25T20:30', null, '0627/2026'],
  ['SEABOARD LEGEND / 010', 'Pronosticado', null, '2026-11-30T10:00', null],
]);
assert.deepStrictEqual(parteJ.bookings.map((b) => [b.numero, b.buque, b.estado, b.zarpeConfirmado]), [['10012228', 'VIOLET', 'Load on Vessel', true]]);
// JSON sin "formato" pero con listas: también vale.
assert.ok(I.paqueteDeTexto('{"bookings":[{"numero":"1"}]}'));
assert.strictEqual(I.paqueteDeTexto('Buque: X'), null);
assert.strictEqual(I.paqueteDeTexto('{"otra":"cosa"}'), null);
// Un JSON solo con bls/bookings (sin fechas) no genera parte: solo da de alta.
assert.strictEqual(I.jsonAParte({ bls: [{ bl: 'A', buque: 'X', viaje: '1' }], bookings: [{ numero: '9' }] }), '');
console.log('OK: Actualizar con JSON');
