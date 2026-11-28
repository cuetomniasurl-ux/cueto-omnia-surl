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
// Carga inicial: facturas pagadas y pendientes, cada una en su moneda, sin ningún %.
const C = require('../renderer/cuentas-logica.js');
const p0 = I.planificar({ extractos: [], deudas: [], pagos: [] }, I.leer(JSON.stringify({ formato: 'om-paquete-1',
  bls: [{ bl: 'PAGADO1', cliente: 'Cogru' }],
  deudas: [
    { tipo: 'bl', bl: 'PAGADO1', factura: 'F-1', importe: 98500, pagado: 98500, moneda: 'CUP' },
    { tipo: 'bl', bl: 'PAGADO1', factura: 'F-2', importe: 1627.81, pagado: 0, moneda: 'USD' },
    { tipo: 'bl', bl: 'PARC1', factura: 'F-3', importe: 2000, pagado: 500, moneda: 'USD' },
    { tipo: 'otra', concepto: 'Almacenaje', factura: 'T-9', importe: 420, estado: 'pagada', moneda: 'USD' },
    { tipo: 'bl', bl: 'CERO', importe: 0 },
  ] })), 1);
const c0 = C.estadoCuentas(p0.datos.extractos, p0.datos.pagos, 6, p0.datos.deudas);
assert.deepStrictEqual(c0.map((c) => [c.nombre, c.factura, c.moneda, c.aPagar, c.pagado, c.saldo, c.estado]), [
  ['PAGADO1', 'F-1', 'CUP', 98500, 98500, 0, 'pagado'], ['PAGADO1', 'F-2', 'USD', 1627.81, 0, 1627.81, 'pendiente'],
  ['PARC1', 'F-3', 'USD', 2000, 500, 1500, 'parcial'], ['Almacenaje', 'T-9', 'USD', 420, 420, 0, 'pagado'],
]);
assert.strictEqual(c0[0].cliente, 'Cogru');
assert.deepStrictEqual(p0.resumen.pagos, { nuevos: 3, repetidos: 0 });
assert.ok(p0.datos.pagos.every((x) => x.referencia === 'Carga inicial' && x.importado));
assert.deepStrictEqual(C.totales(c0, p0.datos.pagos), {
  CUP: { aPagar: 98500, pagado: 98500, saldo: 0, aFavor: 0 }, USD: { aPagar: 4047.81, pagado: 920, saldo: 3127.81, aFavor: 0 },
});
// Volver a cargar lo mismo no duplica.
const p1 = I.planificar({ extractos: p0.datos.extractos, deudas: p0.datos.deudas, pagos: p0.datos.pagos }, I.leer(JSON.stringify({ formato: 'om-paquete-1',
  deudas: [{ tipo: 'bl', bl: 'PAGADO1', factura: 'F-1', importe: 98500, pagado: 98500, moneda: 'CUP' }] })), 2);
assert.deepStrictEqual([p1.resumen.deudas.repetidas, p1.datos.pagos.length], [1, 3]);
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

// Sustituir la carga anterior: quita lo importado sin tocar lo hecho en la app.
{
  const antes = {
    extractos: [
      { id: 'x1', importado: true, cliente: 'Cogru', datos: { bl: 'IMP1', buque: 'VIEJO' }, cif: { valor: 1000, moneda: 'USD', pct: 6 } },
      { id: 'x2', importado: true, datos: { bl: 'IMP2' }, cif: { valor: 500, moneda: 'USD', pct: 6 } },
      { id: 'x3', importado: true, conSet: true, datos: { bl: 'SET1' }, cif: { valor: 9, moneda: 'USD', pct: 6, manual: true } },
      { id: 'x4', datos: { bl: 'MANUAL1' }, cif: { valor: 7, moneda: 'USD', pct: 6 } },
    ],
    deudas: [
      { id: 'd1', importado: true, tipo: 'otra', concepto: 'Almacenaje', importe: 420, moneda: 'USD' },
      { id: 'd2', importado: true, editadoAMano: true, tipo: 'otra', concepto: 'Flete', importe: 10, moneda: 'USD' },
      { id: 'd3', tipo: 'otra', concepto: 'Mía', importe: 5, moneda: 'USD' },
    ],
    pagos: [{ id: 'p1', importe: 1, moneda: 'USD', aplicaciones: [] }],
    bookings: [{ numero: 'B1', importado: true }, { numero: 'B2' }], contenedores: [], clientes: [],
  };
  const pq = I.leer(JSON.stringify({ formato: 'om-paquete-1', bls: [{ bl: 'IMP1', buque: 'NUEVO', cif: { valor: 900000, moneda: 'CUP' } }],
    deudas: [{ tipo: 'otra', concepto: 'Almacenaje', importe: 30000, moneda: 'CUP' }] }));
  const { datos: n, resumen: rr } = I.planificar(antes, pq, 5, { reemplazar: true });
  assert.deepStrictEqual(n.extractos.map((x) => x.datos.bl), ['IMP1', 'SET1', 'MANUAL1']);
  const imp1 = n.extractos[0];
  assert.deepStrictEqual([imp1.datos.buque, imp1.cif.valor, imp1.cif.moneda, imp1.cliente], ['NUEVO', 900000, 'CUP', 'Cogru']);
  assert.strictEqual(n.extractos[1].cif.valor, 9);
  assert.deepStrictEqual(n.deudas.map((x) => x.concepto + ' ' + x.moneda), ['Flete USD', 'Mía USD', 'Almacenaje CUP']);
  assert.deepStrictEqual(n.bookings.map((b) => b.numero), ['B2']);
  assert.deepStrictEqual(rr.quitados, { bls: 1, deudas: 1, pagos: 0, bookings: 1 });
  // Sin la opción, no se quita nada.
  const sin = I.planificar(antes, pq, 5).datos;
  assert.strictEqual(sin.deudas.length, 4);
  assert.strictEqual(sin.extractos.find((x) => x.datos.bl === 'IMP1').cif.moneda, 'USD');
  console.log('OK: sustituir la carga anterior');
}
