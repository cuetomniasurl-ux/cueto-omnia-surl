const assert = require('node:assert');
const C = require('../renderer/cuentas-logica.js');

// Cuentas = facturas (sin ningún %). El CIF de los BL no genera deuda.
const ext = [{ id: 'a', creado: 1, cliente: 'La Rampa', datos: { bl: 'MAEU1' }, cif: { valor: 41250, moneda: 'USD', pct: 6 } }];
const deudas = [
  { id: 'd1', tipo: 'bl', bl: 'MAEU1', factura: 'F-1', importe: 2475, moneda: 'USD', creado: 1 },
  { id: 'd2', tipo: 'bl', bl: 'MAEU1', factura: 'F-2', importe: 98500, moneda: 'CUP', creado: 2 },
  { id: 'd3', tipo: 'bl', bl: 'MSCU2', factura: 'F-3', importe: 600, moneda: 'USD', cliente: 'Otro', creado: 3 },
  { id: 'd4', tipo: 'otra', concepto: 'Almacenaje', acreedor: 'Terminal', factura: 'T-77', importe: 320, moneda: 'USD', creado: 4 },
];
assert.deepStrictEqual(C.estadoCuentas(ext, [], 6, []), []);
let cuentas = C.estadoCuentas(ext, [], 6, deudas);
assert.deepStrictEqual(cuentas.map((c) => [c.nombre, c.factura, c.moneda, c.aPagar, c.cliente, c.estado]), [
  ['MAEU1', 'F-1', 'USD', 2475, 'La Rampa', 'pendiente'], ['MAEU1', 'F-2', 'CUP', 98500, 'La Rampa', 'pendiente'],
  ['MSCU2', 'F-3', 'USD', 600, 'Otro', 'pendiente'], ['Almacenaje', 'T-77', 'USD', 320, '', 'pendiente'],
]);

// Pago de 2.800 USD a lo más antiguo en USD: salda F-1 y deja F-3 parcial; el CUP no se toca.
const rep = C.repartir(2800, cuentas.filter((c) => c.moneda === 'USD'));
assert.deepStrictEqual(rep, { aplicaciones: [
  { deuda: 'd1', nombre: 'MAEU1 · Fac. F-1', bl: 'MAEU1', importe: 2475 }, { deuda: 'd3', nombre: 'MSCU2 · Fac. F-3', bl: 'MSCU2', importe: 325 },
], sobrante: 0 });
const pagos = [{ id: 'p1', moneda: 'USD', importe: 2800, aplicaciones: rep.aplicaciones, sobrante: 0 }];
cuentas = C.estadoCuentas(ext, pagos, 6, deudas);
assert.deepStrictEqual(cuentas.map((c) => [c.factura, c.pagado, c.saldo, c.estado]),
  [['F-1', 2475, 0, 'pagado'], ['F-2', 0, 98500, 'pendiente'], ['F-3', 325, 275, 'parcial'], ['T-77', 0, 320, 'pendiente']]);

// Pago de más: salda y deja saldo a favor.
const rep2 = C.repartir(700, cuentas.filter((c) => c.moneda === 'USD'));
assert.deepStrictEqual(rep2.sobrante, 105);
pagos.push({ id: 'p2', moneda: 'USD', importe: 700, aplicaciones: rep2.aplicaciones, sobrante: rep2.sobrante });
cuentas = C.estadoCuentas(ext, pagos, 6, deudas);
const t = C.totales(cuentas, pagos);
assert.deepStrictEqual(t.USD, { aPagar: 3395, pagado: 3395, saldo: 0, aFavor: 105 });
assert.deepStrictEqual(t.CUP, { aPagar: 98500, pagado: 0, saldo: 98500, aFavor: 0 });

// Pagos antiguos aplicados por BL: van a la factura de ese BL en la moneda del pago.
cuentas = C.estadoCuentas(ext, [{ moneda: 'CUP', importe: 500, aplicaciones: [{ bl: 'MAEU1', importe: 500 }] }], 6, deudas);
assert.deepStrictEqual(cuentas.map((c) => c.pagado), [0, 500, 0, 0]);

// Borrar un pago devuelve el saldo.
cuentas = C.estadoCuentas(ext, pagos.slice(1), 6, deudas);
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
console.log('OK: cuentas por pagar (facturas, sin %)');
const lf = C.leerFactura('TERMINAL MARIEL\nFACTURA No. T-77\nFecha: 01/11/2026\nAlmacenaje\nTOTAL USD 320.00');
assert.deepStrictEqual(lf, { importe: 320, moneda: 'USD', fecha: '2026-11-01', factura: 'T-77' });
console.log('OK: leer factura');

// Factura por pagar en PDF: el total es el de la línea con moneda, no "TOTAL PACK" (bultos).
{
  const t = ['FACTURA COMERCIAL', 'FACTURA:    100001', 'FECHA: 18/10/2026',
    '  TOTAL PACK            11,700        63,180.00        78,525.00            31,495.23',
    '                                    TOTAL FOB USD.          $31,495.23',
    '                                    FLETE 3 X20 FT USD.      $9,150.00',
    '                                    TOTAL CIF MARIEL USD.   $41,545.23'].join('\n');
  assert.deepStrictEqual(C.leerFactura(t), { importe: 41545.23, moneda: 'USD', fecha: '2026-10-18', factura: '100001' });
  assert.deepStrictEqual(C.leerFactura('FACTURA No. A-12\nTOTAL PACK 300\nTOTAL A PAGAR CUP 15.000,00').moneda, 'CUP');
  console.log('OK: total de factura por pagar');
}
