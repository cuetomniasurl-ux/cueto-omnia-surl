const assert = require('node:assert');
const C = require('../renderer/conciliaciones-logica.js');

const extractos = [
  { cliente: 'Onbazar', contrato: 'CVI 249/2025', fechaSet: '2026-10-23T15:00:00', datos: { bl: 'CWPS26275746', descripcion: 'NECTAR MANZANA', bultos: '5600 CASES', contenedores: 'AAAU1111110, AAAU2222220' },
    cif: { valor: 83950, moneda: 'USD', fuente: '100608' }, facturas: [{ numero: '100608', fecha: '2026-10-23', total: 83950, moneda: 'USD' }] },
  { cliente: 'Onbazar', fechaSet: '2026-10-21T10:00:00', datos: { bl: 'CWPS26278114', descripcion: 'CEBOLLA', contenedores: 'BBBU1111110' },
    cif: { valor: 47523.73, moneda: 'USD', fuente: '100610' } },
  { cliente: 'Miguelito', fechaSet: '2026-10-05T10:00:00', datos: { bl: 'MIAQMA004497', descripcion: 'POLLO', contenedores: 'PREU4037464' }, cif: { valor: 30912, moneda: 'USD', fuente: '100162' } },
  { cliente: 'Onbazar', fechaSet: '2026-11-02T10:00:00', datos: { bl: 'SMLU9261282A', descripcion: 'GALLETAS', contenedores: 'CCCU1111110' }, cif: { valor: 37510, moneda: 'USD', fuente: '100614' } },
];
const ct = (bl, codigo, ext, llegada) => ({ bl, codigo, pasos: { bl: llegada, extraccion: ext } });
const contenedores = [
  ct('CWPS26275746', 'AAAU1111110', '2026-10-28T10:00', '2026-10-23T15:00'),
  ct('CWPS26275746', 'AAAU2222220', '2026-11-02T10:00', '2026-10-23T15:00'), // se extrae en noviembre
  ct('CWPS26278114', 'BBBU1111110', '2026-10-30T09:00', '2026-10-21T10:00'),
  ct('MIAQMA004497', 'PREU4037464', '2026-10-16T09:00', '2026-10-05T10:00'),
  ct('SMLU9261282A', 'CCCU1111110', '2026-10-31T09:00', '2026-11-02T10:00'),
];

// Economía: por fecha de extracción; CIF de cada factura una sola vez; excluidos fuera de los totales.
const eco = C.economia({ extractos, contenedores, mes: '2026-10', excluidos: { PREU4037464: 'Destino MPM Miguelito jr., no es Onbazar' } });
assert.deepStrictEqual([eco.filas.length, eco.incluidos, eco.excluidos, eco.facturas, eco.cif.USD], [4, 3, 1, 3, 83950 + 47523.73 + 37510]);
assert.strictEqual(eco.filas.find((f) => f.codigo === 'AAAU1111110').contrato, 'CVI 249/2025');
// Filtro de clientes.
assert.strictEqual(C.economia({ extractos, contenedores, mes: '2026-10', clientes: ['Miguelito'] }).incluidos, 1);

// Liana: por la fecha del set final; galletas (set del 02/11) va a noviembre aunque se extrajo en octubre.
const lia = C.liana({ extractos, contenedores, mes: '2026-10', clientes: ['Onbazar'] });
assert.deepStrictEqual(lia.filas.map((f) => [f.factura, f.bl, f.conts, f.cif]), [['100610', 'CWPS26278114', 1, 47523.73], ['100608', 'CWPS26275746', 2, 83950]]);
assert.deepStrictEqual([lia.facturas, lia.conts, lia.cif.USD], [2, 3, 131473.73]);
assert.strictEqual(C.liana({ extractos, contenedores, mes: '2026-11' }).filas[0].factura, '100614');

// Cotejo con la relación de Liana.
const texto = ['No. Factura BL Fecha Producto Cont. CIF USD', '1 100608 CWPS26275746 23/10/2026 Néctar manzana 5 83,950.00',
  '2 100610 CWPS26278114 21/10/2026 Cebolla 2 47,523.70', '3 100612 CWPS26275741 23/10/2026 Néctar pera y piña 5 83,950.00', 'TOTAL 12 215,423.70'].join('\n');
const cot = C.cotejarLiana(lia.filas, texto);
assert.deepStrictEqual(cot.om.map((f) => [f.factura, f.estado, f.cifLiana]), [['100610', 'difiere', 47523.7], ['100608', 'coincide', 83950]]);
assert.deepStrictEqual(cot.soloLiana.map((f) => [f.factura, f.bl, f.cifLiana]), [['100612', 'CWPS26275741', 83950]]);

// Diferencia de alcance.
const al = C.alcance(eco, lia);
assert.deepStrictEqual([al.conts.economia, al.conts.liana, al.compartidas.sort(), al.soloEconomia], [3, 3, ['100608', '100610'], ['100614']]);
console.log('OK: conciliaciones');
