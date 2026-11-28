const assert = require('node:assert');
const C = require('../renderer/cuentas-logica.js');

const ext = [
  { id: 'a', creado: 1, cliente: 'La Rampa', datos: { bl: 'MAEU1' }, cif: { valor: 41250, moneda: 'USD', pct: 6 } }, // debe 2475
  { id: 'b', creado: 2, cliente: '', datos: { bl: 'MSCU2' }, cif: { valor: 10000, moneda: 'USD' } },                // debe 600 (pct por defecto)
  { id: 'c', creado: 3, cliente: 'X', datos: { bl: 'ZIMU3' }, cif: { valor: null, moneda: 'USD' } },               // sin CIF
  { id: 'd', creado: 4, cliente: 'Y', datos: { bl: 'CMAU4' }, cif: { valor: 5000, moneda: 'EUR' } },               // debe 300 EUR
];
let cuentas = C.estadoCuentas(ext, [], 6);
assert.deepStrictEqual(cuentas.map((c) => [c.bl, c.aPagar, c.estado]), [['MAEU1', 2475, 'pendiente'], ['MSCU2', 600, 'pendiente'], ['ZIMU3', null, 'sin-cif'], ['CMAU4', 300, 'pendiente']]);

// Pago de 2.800 USD a lo más antiguo: salda MAEU1 (2.475) y deja MSCU2 con 275 de saldo.
const usd = cuentas.filter((c) => c.moneda === 'USD');
const rep = C.repartir(2800, usd);
assert.deepStrictEqual(rep, { aplicaciones: [{ bl: 'MAEU1', importe: 2475 }, { bl: 'MSCU2', importe: 325 }], sobrante: 0 });
const pagos = [{ id: 'p1', moneda: 'USD', importe: 2800, aplicaciones: rep.aplicaciones, sobrante: 0 }];
cuentas = C.estadoCuentas(ext, pagos, 6);
assert.deepStrictEqual(cuentas.map((c) => [c.bl, c.pagado, c.saldo, c.estado]),
  [['MAEU1', 2475, 0, 'pagado'], ['MSCU2', 325, 275, 'parcial'], ['ZIMU3', 0, null, 'sin-cif'], ['CMAU4', 0, 300, 'pendiente']]);

// Pago de más: salda y deja saldo a favor.
const rep2 = C.repartir(500, cuentas.filter((c) => c.moneda === 'USD'));
assert.deepStrictEqual(rep2, { aplicaciones: [{ bl: 'MSCU2', importe: 275 }], sobrante: 225 });
pagos.push({ id: 'p2', moneda: 'USD', importe: 500, aplicaciones: rep2.aplicaciones, sobrante: rep2.sobrante });
cuentas = C.estadoCuentas(ext, pagos, 6);
const t = C.totales(cuentas, pagos);
assert.deepStrictEqual(t.USD, { aPagar: 3075, pagado: 3075, saldo: 0, aFavor: 225, sinCif: 1 });
assert.deepStrictEqual(t.EUR, { aPagar: 300, pagado: 0, saldo: 300, aFavor: 0, sinCif: 0 });

// Borrar un pago devuelve el saldo.
cuentas = C.estadoCuentas(ext, pagos.slice(1), 6);
assert.strictEqual(cuentas[0].estado, 'pendiente');

// Lectura de comprobantes.
const comp = C.leerComprobante(`BANCO METROPOLITANO
Comprobante de transferencia
Fecha: 25/11/2026
No. de operación: TRF-2026-889911
Concepto: pago 6% BL MAEU1 y MSCU2
Importe transferido: USD 2,800.00`, ['MAEU1', 'MSCU2', 'ZIMU3']);
assert.deepStrictEqual(comp, { importe: 2800, moneda: 'USD', fecha: '2026-11-25', referencia: 'TRF-2026-889911', bls: ['MAEU1', 'MSCU2'] });
const comp2 = C.leerComprobante('Transfer confirmation\nDate: 3 NOV 2026\nTransaction ID: AB12CD34\nYou sent 1.250,50 EUR to IMPORTADORA', []);
assert.deepStrictEqual(comp2, { importe: 1250.5, moneda: 'EUR', fecha: '2026-11-03', referencia: 'AB12CD34', bls: [] });
assert.strictEqual(C.fechaDe('12 de noviembre de 2026'), '2026-11-12');
assert.strictEqual(C.fechaDe('2026-01-05'), '2026-01-05');
assert.strictEqual(C.leerComprobante('foto sin texto').importe, null);
console.log('OK: cuentas por pagar');

// ---- Saldo inicial de BL y otras cuentas por pagar ----
const deudas = [
  { id: 'd1', tipo: 'bl', bl: 'MAEU1', importe: 2000, moneda: 'USD', concepto: 'Saldo inicial', creado: 0 },   // manda sobre el CIF × %
  { id: 'd2', tipo: 'bl', bl: 'OLDU999', importe: 1500, moneda: 'USD', cliente: 'Viejo', creado: 0.5 },          // BL que no está en el historial
  { id: 'd3', tipo: 'otra', concepto: 'Almacenaje patio', acreedor: 'Terminal', factura: 'T-77', importe: 320, moneda: 'USD', creado: 5 },
];
let cs = C.estadoCuentas(ext, [], 6, deudas);
assert.deepStrictEqual(cs.map((c) => [c.nombre, c.tipo, c.aPagar, c.estado]), [
  ['MAEU1', 'bl', 2000, 'pendiente'], ['OLDU999', 'bl', 1500, 'pendiente'], ['MSCU2', 'bl', 600, 'pendiente'],
  ['ZIMU3', 'bl', null, 'sin-cif'], ['CMAU4', 'bl', 300, 'pendiente'], ['Almacenaje patio', 'otra', 320, 'pendiente'],
]);
const rp = C.repartir(4500, cs.filter((c) => c.moneda === 'USD'));
assert.deepStrictEqual(rp.aplicaciones, [
  { bl: 'MAEU1', importe: 2000 }, { bl: 'OLDU999', importe: 1500 }, { bl: 'MSCU2', importe: 600 },
  { deuda: 'd3', nombre: 'Almacenaje patio', importe: 320 },
]);
assert.strictEqual(rp.sobrante, 80);
cs = C.estadoCuentas(ext, [{ moneda: 'USD', aplicaciones: rp.aplicaciones, sobrante: 80 }], 6, deudas);
assert.ok(cs.filter((c) => c.moneda === 'USD' && c.aPagar != null).every((c) => c.estado === 'pagado'));
const lf = C.leerFactura('TERMINAL MARIEL\nFACTURA No. T-77\nFecha: 01/11/2026\nAlmacenaje\nTOTAL USD 320.00');
assert.deepStrictEqual(lf, { importe: 320, moneda: 'USD', fecha: '2026-11-01', factura: 'T-77' });
console.log('OK: saldos iniciales y otras cuentas');

// Carga inicial: el importe del saldo ya es el % calculado; nunca se aplica % al CIF de un BL importado.
{
  const ext = [
    { id: 'i1', importado: true, datos: { bl: 'IMPA' }, cif: { valor: 100000, moneda: 'USD', pct: 6 }, creado: 1 },
    { id: 'i2', importado: true, datos: { bl: 'IMPB' }, cif: { valor: 50000, moneda: 'CUP', pct: 6 }, creado: 2 },
    { id: 'n1', datos: { bl: 'NUEVO' }, cif: { valor: 1000, moneda: 'USD', pct: 6 }, creado: 3 },
  ];
  const ds = [{ id: 'k', tipo: 'bl', bl: 'IMPA', importe: 6000, moneda: 'USD', importado: true }];
  const cs2 = C.estadoCuentas(ext, [], 6, ds);
  assert.deepStrictEqual(cs2.map((c) => [c.bl, c.aPagar, c.moneda, c.pct, c.estado]), [
    ['IMPA', 6000, 'USD', null, 'pendiente'], ['IMPB', 0, 'CUP', null, 'pagado'], ['NUEVO', 60, 'USD', 6, 'pendiente'],
  ]);
  console.log('OK: carga inicial sin % encima');
}
