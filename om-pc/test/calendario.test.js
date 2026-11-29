const assert = require('node:assert');
const K = require('../renderer/calendario-logica.js');
const ahora = new Date('2026-11-26T12:00');

const ext = [
  { cliente: 'M&L', datos: { bl: 'CWPS26273709', buque: 'Quetzal', viaje: 'CUB6129', naviera: 'CROWLEY', contenedores: 'CAXU5289986 (40RH)' } },
  { cliente: '', datos: { bl: 'CWPS26282607', buque: 'QUETZAL', viaje: 'cub6129', contenedores: 'XXXU9920023' } },
  { cliente: 'Onbazar', datos: { bl: 'SMLU9269407A', buque: 'SEABOARD LEGEND', viaje: '010', naviera: 'SEABOARD' } },
  { datos: { bl: 'SIN-BUQUE-1' } },
];
const vs = K.viajesDesdeBL(ext, []);
assert.deepStrictEqual(vs.map((v) => [v.key, v.bls.length]), [['QUETZAL / CUB6129', 2], ['SEABOARD LEGEND / 010', 1]]);
assert.deepStrictEqual(vs[0].bls[0].contenedores, ['CAXU5289986']);

const base = (o) => ({ key: 'X', conCarga: true, ...o });
// Regla: portal manda (amarillo)
assert.strictEqual(K.clasificar(base({ etaPortal: '2026-11-27T16:00', etaNaviera: '2026-11-23T16:00', zarpeConfirmado: true }), ahora).tipo, 'portal');
// Rojo: naviera con zarpe confirmado y sin ETA del portal
assert.strictEqual(K.clasificar(base({ etaNaviera: '2026-11-28T13:30', zarpeConfirmado: true }), ahora).tipo, 'naviera');
// Sin zarpe ni ETA del portal → fuera
const fuera = K.clasificar(base({ etaNaviera: '2026-11-28T13:30', zarpeConfirmado: false }), ahora);
assert.ok(!fuera.enCalendario); assert.match(fuera.motivo, /sin zarpe confirmado/);
// Arribado solo por el portal
assert.strictEqual(K.clasificar(base({ estadoPortal: 'Arribado', fechaArribo: '2026-11-25T20:30', etaPortal: '2026-11-25T19:00' }), ahora).tipo, 'arribado');
// ETA del portal vencida sin arribo → sale del calendario
const vencida = K.clasificar(base({ etaPortal: '2026-11-24T00:00', estadoPortal: 'Pronosticado' }), ahora);
assert.ok(!vencida.enCalendario); assert.match(vencida.motivo, /pasó sin arribo/);
// Sin carga de Beatriz → no entra aunque tenga ETA
assert.ok(!K.clasificar({ key: 'IREMOS', conCarga: false, etaPortal: '2026-11-29T16:00' }, ahora).enCalendario);
// Salida real vs estimada
assert.deepStrictEqual(K.clasificar(base({ fechaZarpe: '2026-11-21T20:34', etd: '2026-11-21T20:00' }), ahora).salida, { fecha: '2026-11-21T20:34', real: true });

// Aplicar actualización: null no toca; el arribo de la naviera no cuenta; registra cambios.
const g = [{ key: 'SEABOARD LEGEND / 010', etaPortal: '2026-11-24T00:00', cambios: [] }];
const r = K.aplicar(g, [
  { key: 'SEABOARD LEGEND / 010', etaPortal: '2026-11-24T10:00', manifiesto: '0633/2026', estadoPortal: null, etaNaviera: '2026-11-24T14:00', zarpeConfirmado: true, fuentes: ['seaboardmarine.com'] },
  { key: 'NUEVO / 1', estadoPortal: 'Arribado', origenEstado: 'naviera' },
], '2026-11-25T14:08');
const legend = r.viajes.find((v) => v.key === 'SEABOARD LEGEND / 010');
assert.strictEqual(legend.etaPortal, '2026-11-24T10:00');
assert.strictEqual(legend.manifiesto, '0633/2026');
assert.strictEqual(legend.cambios.length, 4);
assert.strictEqual(legend.cambios[0].fuente, 'portal del Mariel');
assert.strictEqual(legend.cambios.find((c) => c.campo === 'etaNaviera').fuente, 'seaboardmarine.com');
assert.strictEqual(r.viajes.find((v) => v.key === 'NUEVO / 1').estadoPortal, undefined);
assert.strictEqual(r.resumen.length, 4);

const comb = K.combinar(vs, [{ key: 'QUETZAL / CUB6129', etaPortal: '2026-11-25T19:00', cambios: [] }, { key: 'IREMOS / 0NGHEN1MA', etaPortal: '2026-11-29T16:00' }]);
assert.strictEqual(comb.find((v) => v.key === 'QUETZAL / CUB6129').etaPortal, '2026-11-25T19:00');
assert.strictEqual(comb.find((v) => v.key === 'IREMOS / 0NGHEN1MA').conCarga, false);

assert.strictEqual(K.normalizarFecha('27/11/2026 16:00'), '2026-11-27T16:00');
assert.strictEqual(K.normalizarFecha('2026-11-27 08:00'), '2026-11-27T08:00');
assert.strictEqual(K.normalizarFecha('2026-11-27'), '2026-11-27T00:00');
assert.strictEqual(K.normalizarFecha('sin dato'), null);
assert.strictEqual(K.claveViaje('Violet', 'V. 128S'), 'VIOLET / 128S');
const conBk = K.añadirBookings(vs, [
  { numero: '10012228', naviera: 'PUERTO RIO', buque: 'Violet', viaje: '128S', cliente: 'Lazaro' },
  { numero: 'CAT40287311', buque: 'QUETZAL', viaje: 'CUB6129' },
  { numero: '10012389' }, // sin buque asignado todavía: no hace viaje
]);
assert.deepStrictEqual(conBk.map((v) => [v.key, v.bls.length, v.bookings.length]), [['QUETZAL / CUB6129', 2, 1], ['SEABOARD LEGEND / 010', 1, 0], ['VIOLET / 128S', 0, 1]]);
console.log('OK: calendario (reglas)');

// ---- Parte de Claude pegado en la app ----
const parte = `Aquí tienes el parte de buques:

━━━━━━━━━━━━━━━━━━━━
**Buque:** QUETZAL
**Viaje:** CUB6129
Estado portal: Arribado
Fecha estado: 25/11/2026 20:30
Manifiesto: 0627/2026
ETD: 21/11/2026 20:00
Zarpe: 21/11/2026 20:34
ETA naviera: —
Fuente: portal del Mariel; Crowley
━━━━━━━━━━━━━━━━━━━━
Buque: SEABOARD LEGEND
Viaje: 010
Estado portal: Pronosticado
Fecha estado: 28/11/2026 10:00
Manifiesto: No consta
ETD: 27/11/2026 15:00
Zarpe: —
ETA naviera: 28/11/2026 13:30
━━━━━━━━━━━━━━━━━━━━
Booking: 10012228
Buque: Violet
Viaje: 128S
Último evento: Load on Vessel
Zarpe: 28/11/2026 15:10
ETA naviera: 30/11/2026 08:00
Fuente: Puerto Río
━━━━━━━━━━━━━━━━━━━━
Booking: 10012389
Buque: —
Último evento: sin asignar
━━━━━━━━━━━━━━━━━━━━`;
const pp = K.parsearParte(parte);
assert.strictEqual(pp.bloques, 4);
assert.deepStrictEqual(pp.viajes.map((v) => [v.key, v.estadoPortal, v.fechaArribo, v.etaPortal, v.manifiesto, v.zarpeConfirmado]), [
  ['QUETZAL / CUB6129', 'Arribado', '2026-11-25T20:30', null, '0627/2026', true],
  ['SEABOARD LEGEND / 010', 'Pronosticado', null, '2026-11-28T10:00', null, null],
]);
assert.deepStrictEqual(pp.viajes[0].fuentes, ['portal del Mariel', 'Crowley']);
assert.deepStrictEqual(pp.bookings.map((b) => [b.numero, b.buque, b.viaje, b.estado, b.fechaZarpe, b.zarpeConfirmado]), [
  ['10012228', 'VIOLET', '128S', 'Load on Vessel', '2026-11-28T15:10', true],
  ['10012389', null, null, 'sin asignar', null, null],
]);
// Aplicado sobre el calendario: el parte de Claude cuenta como portal para el estado.
const ap = K.aplicar([], pp.viajes, '2026-11-28T14:00');
assert.strictEqual(ap.viajes[0].estadoPortal, 'Arribado');
assert.strictEqual(K.clasificar({ ...ap.viajes[0], conCarga: true }, ahora).tipo, 'arribado');
const ped = K.pedidoParte(vs, [{ numero: '10012228', naviera: 'Puerto Río' }], '28/11/2026');
assert.match(ped, /QUETZAL \/ CUB6129 \(CROWLEY\) · BL CWPS26273709, CWPS26282607/);
assert.match(ped, /Booking 10012228 \(Puerto Río\) · sin buque conocido/);
assert.match(ped, /Estado portal:/);
// El pedido se puede parsear a sí mismo sin romper (plantilla con valores de ejemplo).
assert.ok(K.parsearParte(ped).bloques >= 2);
console.log('OK: parte de Claude');

// ---- Archivo del seguimiento (artefacto de Claude) ----
const html = '<!doctype html><html><body><h1>Seguimiento</h1><p>Buque: esto es prosa, no cuenta</p>' +
  '<pre id="parte-om" hidden>━━━━━━━━━━━━━━━━━━━━\nBuque: QUETZAL\nViaje: CUB6129\nEstado portal: Arribado\nFecha estado: 25/11/2026 20:30\nManifiesto: 0627/2026 &amp; anexo\n━━━━━━━━━━━━━━━━━━━━</pre></body></html>';
const pa = K.parteDeArchivo(html);
assert.strictEqual(pa.origen, 'bloque');
const pq = K.parsearParte(pa.texto);
assert.deepStrictEqual(pq.viajes.map((v) => [v.key, v.estadoPortal, v.manifiesto]), [['QUETZAL / CUB6129', 'Arribado', '0627/2026 & anexo']]);
assert.strictEqual(K.parteDeArchivo('<html><body>sin bloque</body></html>').origen, 'sin-bloque');
assert.strictEqual(K.parteDeArchivo('Buque: X\nViaje: 1').origen, 'texto');
assert.strictEqual(K.parteDeArchivo('<script type="text/plain" id="parte-om">Booking: 123</script>').texto, 'Booking: 123');
assert.match(K.pedidoParte([], [], 'x'), /<pre id="parte-om" hidden>/);
console.log('OK: archivo del seguimiento');

// Bookings: el mismo número escrito distinto y el booking dentro del BL (Seaboard).
{
  const K2 = require('../renderer/calendario-logica.js');
  assert.ok(K2.mismoBooking('MIA 9315687 A', 'MIA9315687A'));
  assert.ok(K2.mismoBooking('MIA 9315687 A', '9315687A'));
  assert.ok(K2.mismoBooking('cat40287311', 'CAT40287311'));
  assert.ok(!K2.mismoBooking('MIA 9315687 A', 'MIA 9315688 A'));
  assert.ok(!K2.mismoBooking('', '9315687A'));
  const ext = [{ datos: { bl: 'SMLU9315687A', booking: '9315687A' } }, { datos: { bl: 'CWPS26282607', booking: 'CAT40287311' } }, { datos: { bl: 'SMLU9269407A', booking: '' } }];
  assert.strictEqual(K2.extractoDeBooking({ numero: 'MIA 9315687 A' }, ext).datos.bl, 'SMLU9315687A');
  assert.strictEqual(K2.extractoDeBooking({ numero: 'CAT40287311' }, ext).datos.bl, 'CWPS26282607');
  assert.strictEqual(K2.extractoDeBooking({ numero: 'MIA 9269407 A' }, ext).datos.bl, 'SMLU9269407A'); // por el número dentro del BL
  assert.strictEqual(K2.extractoDeBooking({ numero: 'MIA 9313004 A' }, ext), null);
  console.log('OK: bookings enlazados con su BL');
}
