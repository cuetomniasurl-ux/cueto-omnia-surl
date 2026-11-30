const assert = require('node:assert');
const BL = require('../renderer/bl-parser.js');
const fs = require('node:fs');
const path = require('node:path');

const muestra = `MAERSK LINE
BILL OF LADING FOR OCEAN TRANSPORT
B/L No.: MAEU245678901
SHIPPER:
SHANDONG FOODS CO., LTD
NO. 18 HAIER ROAD, QINGDAO, CHINA
CONSIGNEE:
ONBAZAR S.A.
CALLE 23 NO. 456, VEDADO, LA HABANA, CUBA
NOTIFY PARTY:
SAME AS CONSIGNEE
VESSEL: MAERSK KOLKATA / 245W
PORT OF LOADING: QINGDAO, CHINA
PORT OF DISCHARGE: MARIEL, CUBA
PLACE OF DELIVERY: MARIEL, CUBA
CONTAINER NO. MSKU1234565 40HC SEAL NO: ML1234567
1,200 CARTONS SAID TO CONTAIN
DESCRIPTION OF GOODS: CANNED TUNA IN OIL
GROSS WEIGHT 24,500.00 KGS   MEASUREMENT 58.5 CBM
FREIGHT PREPAID
SHIPPED ON BOARD DATE: 12 NOV 2026
PLACE AND DATE OF ISSUE: QINGDAO, 12 NOV 2026`;

const r = BL.analizar(muestra);
console.log(BL.formatear(r));
assert.strictEqual(r.bl, 'MAEU245678901');
assert.strictEqual(r.naviera, 'MAERSK');
assert.strictEqual(r.buque, 'MAERSK KOLKATA');
assert.strictEqual(r.viaje, '245W');
assert.match(r.embarcador, /SHANDONG FOODS/);
assert.match(r.embarcador, /QINGDAO/);
assert.match(r.consignatario, /^ONBAZAR S\.A\./);
assert.strictEqual(r.notificar, 'SAME AS CONSIGNEE');
assert.strictEqual(r.puertoCarga, 'QINGDAO, CHINA');
assert.strictEqual(r.puertoDescarga, 'MARIEL, CUBA');
assert.strictEqual(r.contenedores, 'MSKU1234565 (40HC)');
assert.strictEqual(r.precintos, 'ML1234567');
assert.strictEqual(r.bultos, '1,200 CARTONS');
assert.strictEqual(r.pesoBruto, '24,500.00 KGS');
assert.strictEqual(r.volumen, '58.5 CBM');
assert.strictEqual(r.flete, 'PREPAID');
assert.strictEqual(r.fechaEmbarque, '12 NOV 2026');
assert.match(r.descripcion, /CANNED TUNA/);
assert.ok(BL.pareceBL(muestra));
assert.ok(!BL.pareceBL('Buenos días, ¿cómo va todo?'));

const esp = `CONOCIMIENTO DE EMBARQUE No. CMDU7788990
EMBARCADOR: COMERCIAL IBERIA SL
CONSIGNATARIO: CUETO OMNIA SURL
BUQUE: CMA CGM TAGE
VIAJE: 0XB12E1MA
PUERTO DE CARGA: VALENCIA
PUERTO DE DESCARGA: MARIEL
CONTENEDOR: CMAU 123456 4 20GP PRECINTO: F998877
300 BULTOS 8.400 KG 22 M3
FLETE POR COBRAR`;
const e = BL.analizar(esp);
console.log(BL.formatear(e));
assert.strictEqual(e.bl, 'CMDU7788990');
assert.strictEqual(e.naviera, 'CMA CGM');
assert.strictEqual(e.viaje, '0XB12E1MA');
assert.strictEqual(e.contenedores, 'CMAU1234564 (20GP)');
assert.strictEqual(e.flete, 'COLLECT');
assert.strictEqual(e.bultos, '300 BULTOS');
assert.strictEqual(e.pesoBruto, '8.400 KG');

const varios = BL.analizarVarios(muestra + '\n\n' + esp);
assert.strictEqual(varios.length, 2);
assert.strictEqual(varios[1].bl, 'CMDU7788990');
assert.strictEqual(varios[1].consignatario, 'CUETO OMNIA SURL');
console.log('OK: todas las pruebas pasan');
assert.match(BL.analizar('CONTAINER: ABCU1234561').contenedores, /ABCU1234561 ⚠ revisar dígito/);
console.log('OK: dígito de control');
const cols = `SHIPPER:   B/L No.: HLCUBSC2611AAA1
ACME TRADING LTD   BOOKING NO: 99887766
VESSEL: HAPAG EXPRESS / 012E`;
const c = BL.analizar(cols);
assert.strictEqual(c.bl, 'HLCUBSC2611AAA1');
assert.strictEqual(c.embarcador, 'ACME TRADING LTD');
assert.strictEqual(c.naviera, 'HAPAG-LLOYD');
console.log('OK: columnas');
const tabla = `BILL OF LADING NO. ZIMUSNH1234567
SHIPPER                              CONSIGNEE
NINGBO TOOLS CO                      GYPS ESCAMBRAY
ZHEJIANG, CHINA                      SANCTI SPIRITUS, CUBA
PORT OF LOADING                      PORT OF DISCHARGE
NINGBO                               MARIEL
OCEAN VESSEL                         VOYAGE NO.
ZIM ROTTERDAM                        77E
CONTAINER: ZIMU1234561`;
const tb = BL.analizar(tabla);
console.log(BL.formatear(tb));
assert.strictEqual(tb.bl, 'ZIMUSNH1234567');
assert.strictEqual(tb.embarcador, 'NINGBO TOOLS CO, ZHEJIANG, CHINA');
assert.strictEqual(tb.consignatario, 'GYPS ESCAMBRAY, SANCTI SPIRITUS, CUBA');
assert.strictEqual(tb.puertoCarga, 'NINGBO');
assert.strictEqual(tb.puertoDescarga, 'MARIEL');
assert.strictEqual(tb.buque, 'ZIM ROTTERDAM');
assert.strictEqual(tb.viaje, '77E');
assert.strictEqual(tb.naviera, 'ZIM');
console.log('OK: tabla en columnas');

// ---- Set documental completo ----
const set = muestra + `
COMMERCIAL INVOICE
INVOICE NO: SF-2026-118
B/L NO: MAEU245678901
CONTAINER: MSKU1234565
1,200 CARTONS CANNED TUNA
GROSS WEIGHT: 24,500.00 KGS
TOTAL AMOUNT CFR MARIEL USD 86,400.00
PACKING LIST
CONTAINER: MSKU1234565  MSKU1234560
1,180 CARTONS
GROSS WEIGHT 24.180,00 KG
CERTIFICATE OF ORIGIN
EXPORTER: SHANDONG FOODS CO., LTD
GOODS: CANNED TUNA`;
const rs = BL.analizarSet(set);
console.log(rs.documentos.map((d) => d.nombre + (d.datos.numero ? ' ' + d.datos.numero : '')).join(' | '));
assert.deepStrictEqual(rs.documentos.map((d) => d.tipo), ['bl', 'factura', 'packing', 'origen']);
assert.strictEqual(rs.bls.length, 1);
const b0 = rs.bls[0];
// El extracto sale solo del BL: los datos del packing no lo contaminan.
assert.strictEqual(b0.datos.bl, 'MAEU245678901');
assert.strictEqual(b0.datos.naviera, 'MAERSK');
assert.strictEqual(b0.datos.pesoBruto, '24,500.00 KGS');
assert.strictEqual(b0.datos.contenedores, 'MSKU1234565 (40HC)');
assert.strictEqual(rs.documentos[1].datos.numero, 'SF-2026-118');
assert.strictEqual(rs.documentos[1].datos.total, 'USD 86,400.00');
const cot = BL.formatearCotejo(b0.notas);
console.log(cot);
assert.match(cot, /✔ Factura comercial SF-2026-118: contenedores cuadran/);
assert.match(cot, /✔ Factura comercial SF-2026-118: peso bruto cuadra/);
assert.match(cot, /✔ Factura comercial SF-2026-118: bultos cuadran/);
assert.match(cot, /✖ Lista de empaque: trae MSKU1234560, que no está en el BL MAEU245678901/);
assert.match(cot, /✖ Lista de empaque: peso bruto 24\.180 kg/);
assert.match(cot, /✖ Lista de empaque: 1\.180 bultos; el BL MAEU245678901 dice 1,200 CARTONS/);
// Un BL suelto sigue funcionando igual.
assert.strictEqual(BL.analizarSet(muestra).bls[0].datos.bl, 'MAEU245678901');
assert.strictEqual(BL.analizarSet(esp).bls[0].datos.bl, 'CMDU7788990');
// Páginas de PDF (\f) con BL de 2 páginas.
const pdfSet = 'BILL OF LADING\nB/L No: ZIMUSNH1234567\nCONTAINER: ZIMU1234561\f\nGROSS WEIGHT: 9,000 KGS\f\nPACKING LIST\nCONTAINER ZIMU1234561\nGROSS WEIGHT 9,000 KGS';
const rp = BL.analizarSet(pdfSet);
assert.deepStrictEqual(rp.documentos.map((d) => [d.tipo, d.paginas]), [['bl', 2], ['packing', 1]]);
assert.strictEqual(rp.bls[0].datos.pesoBruto, '9,000 KGS');
assert.ok(rp.bls[0].notas.every(([k]) => k === 'ok'));
assert.strictEqual(BL.aNumero('24.500,00'), 24500);
assert.strictEqual(BL.aNumero('24,500.00'), 24500);
assert.strictEqual(BL.aNumero('58.5'), 58.5);
console.log('OK: set documental');
assert.strictEqual(BL.analizar('B/L No: MEDUQ8812345\n850 CARTONS  HOUSEHOLD GOODS\nGROSS WEIGHT: 12,300 KGS').descripcion, 'HOUSEHOLD GOODS');
assert.strictEqual(BL.analizar(muestra).descripcion, 'CANNED TUNA IN OIL'); // con etiqueta, manda la etiqueta
console.log('OK: descripción tras bultos');

// ---- Valor CIF y 6% para la importadora ----
const fac = (txt) => ({ datos: BL.analizarSet('BILL OF LADING\nB/L No: MEDUQ8812345\f\nCOMMERCIAL INVOICE\nINVOICE NO: INV-100\n' + txt).documentos[1].datos });
const f1 = fac('SUBTOTAL 300 CARTONS\nTOTAL AMOUNT CIF MARIEL USD 41,250.00');
assert.strictEqual(f1.datos.totalValor, 41250); assert.strictEqual(f1.datos.moneda, 'USD'); assert.strictEqual(f1.datos.incoterm, 'CIF');
assert.deepStrictEqual(BL.cifDeFacturas([f1]), { valor: 41250, moneda: 'USD', aviso: '', fuente: 'INV-100' });
assert.strictEqual(BL.comision(41250, 6), 2475);
assert.strictEqual(BL.comision(12345.67, 6), 740.74);
assert.strictEqual(BL.comision(null, 6), null);
const fFob = fac('TERMS: FOB NINGBO\nTOTAL VALUE EUR 10.000,00');
assert.strictEqual(fFob.datos.totalValor, 10000); assert.strictEqual(fFob.datos.moneda, 'EUR');
assert.match(BL.cifDeFacturas([fFob]).aviso, /FOB, no CIF/);
assert.strictEqual(BL.cifDeFacturas([fFob]).valor, null);
const f2 = fac('TOTAL CIF USD 1,000.50');
assert.strictEqual(BL.cifDeFacturas([f1, f2]).valor, 42250.5);
assert.match(BL.cifDeFacturas([]).aviso, /No hay factura/);
console.log('OK: CIF y comisión');
assert.strictEqual(BL.analizar('B/L No: MEDUQ8812345\nBOOKING NO: CAT40279795\nSHIPPER: X').booking, 'CAT40279795');
assert.strictEqual(BL.analizar(cols).booking, '99887766');
assert.ok(!BL.formatear(BL.analizar('B/L No: MEDUQ8812345\nBOOKING NO: CAT40279795')).includes('CAT40279795'));
console.log('OK: booking del BL');

// Monedas: USD y CUP (cada factura con la suya).
const facM = (s) => BL.analizarSet('BILL OF LADING\nB/L No: MAEU123456789\n\f\nFACTURA COMERCIAL\n' + s).documentos[1].datos;
assert.deepStrictEqual([facM('TOTAL CIF 1.250.000,00 CUP').moneda, facM('TOTAL CIF 1.250.000,00 CUP').totalValor], ['CUP', 1250000]);
assert.strictEqual(facM('TOTAL: $ 45,000.00 pesos cubanos').moneda, 'CUP');
assert.strictEqual(facM('IMPORTE TOTAL 3,500.00 MN').moneda, 'CUP');
assert.strictEqual(facM('Pago en CUP\nTOTAL $ 900.00').moneda, 'CUP');
assert.strictEqual(facM('TOTAL CIF MARIEL USD.   $27,130.52').moneda, 'USD');
assert.strictEqual(facM('TOTAL $100').moneda, 'USD');
assert.match(BL.cifDeFacturas([{ datos: { totalValor: 10, moneda: 'USD', incoterm: 'CIF' } }, { datos: { totalValor: 5, moneda: 'CUP', incoterm: 'CIF' } }]).aviso, /monedas distintas/);
console.log('OK: monedas USD y CUP');

// Set maquetado (columnas): el título de la página manda sobre etiquetas como "FACTURA:".
const cab = (titulo) => [
  '                         EXPORTADOR SA                                  FECHA:        21/11/2026',
  '                         Calle 1                                        FACTURA:          100633',
  '                         TEL: 000                                       CONTENEDOR:  1X40 RH/ SZLU7014478',
  '                                                   ' + titulo,
  'CLIENTE:                 Cliente X',
  '          CANTIDAD      Peso Neto (kg) Peso Bruto (kg)      Descripcion',
  '             1450         26,308.80        26,808.80     4/10# CHICKEN DRUMSTICK',
  '  TOTAL PACK  1,450       26,308.80        26,808.80',
].join('\n');
const setM = BL.analizarSet(['BILL OF LADING\nB/L No: SMLU9315687A\nCONTAINER SZLU7014478\n1450 CASES  26808.80 KGS',
  cab('FACTURA COMERCIAL') + '\n                                          TOTAL CIF MARIEL USD.   $27,130.52',
  cab('PACKING LIST'), cab('OFERTA COMERCIAL')].join('\n\f\n'));
assert.deepStrictEqual(setM.documentos.map((d) => d.tipo), ['bl', 'factura', 'packing', 'oferta']);
const fM = setM.documentos[1].datos;
assert.deepStrictEqual([fM.numero, fM.peso, fM.bultos, fM.totalValor, fM.moneda], ['100633', 26808.8, 1450, 27130.52, 'USD']);
assert.ok(!setM.bls[0].notas.some(([k]) => k === 'mal'), JSON.stringify(setM.bls[0].notas));
console.log('OK: set maquetado (factura, PL y oferta)');

// Peso neto: del BL (libras con su equivalente en kilos) o, si falta, de la lista de empaque.
{
  const bl = 'BILL OF LADING\nB/L No: SMLU9315687A\nCONTAINER SZLU7014478\n1450 CASES  26808.80 KGS\n4/10# CHICKEN  1 NET WEIGHT 58000L';
  const pl = 'PACKING LIST\n  CANTIDAD   Peso Neto (kg)  Peso Bruto (kg)\n   1450      26,308.80       26,808.80';
  const r = BL.analizarSet(bl + '\n\f\n' + pl);
  assert.strictEqual(r.bls[0].datos.pesoNeto, '58000 LBS (26.308,36 KG)');
  assert.ok(r.bls[0].notas.some(([k, t]) => k === 'ok' && /peso neto cuadra/.test(t)));
  const r2 = BL.analizarSet(bl.replace(/1 NET WEIGHT 58000L/, '') + '\n\f\n' + pl);
  assert.strictEqual(r2.bls[0].datos.pesoNeto, '26.308,8 KG (según lista de empaque)');
  console.log('OK: peso neto');
}

// Diferencias entre el set guardado y el nuevo.
{
  const viejo = { datos: { bl: 'SMLU1', buque: 'SEABOARD LEGEND', pesoBruto: '26808.80 KG' }, documentos: [{ tipo: 'factura', nombre: 'Factura comercial', datos: { numero: '100633', total: 'USD 27,130.52' } }] };
  const nuevo = { datos: { bl: 'SMLU1', buque: 'SEABOARD  legend', pesoBruto: '26900 KG' }, documentos: [{ tipo: 'factura', nombre: 'Factura comercial', datos: { numero: '100633', total: 'USD 27,500.00' } }] };
  assert.deepStrictEqual(BL.diferencias(viejo, nuevo), [
    { campo: 'Peso bruto', antes: '26808.80 KG', ahora: '26900 KG' },
    { campo: 'Factura', antes: '100633 · USD 27,130.52', ahora: '100633 · USD 27,500.00' },
  ]);
  assert.deepStrictEqual(BL.diferencias(viejo, viejo), []);
  const ex = BL.leerExtractoGuardado(BL.formatear({ bl: 'SMLU1', buque: 'X', viaje: '10' }));
  assert.deepStrictEqual(ex, { bl: 'SMLU1', buque: 'X', viaje: '10' });
  console.log('OK: diferencias con lo guardado');
}

// Formatos de las navieras de Beatriz (textos inventados con las mismas columnas que los reales).
{
  const fx = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', 'bl-' + n + '.txt'), 'utf8');
  const cr = BL.analizar(fx('crowley'));
  assert.deepStrictEqual([cr.bl, cr.booking, cr.buque, cr.viaje, cr.puertoCarga, cr.puertoDescarga, cr.lugarEntrega, cr.bultos, cr.descripcion, cr.pesoBruto, cr.pesoNeto, cr.emision, cr.embarcador, cr.consignatario],
    ['DEMO11112222', 'BKG10000001', 'BUQUE DEMO', 'VOY0001', 'Puerto Origen, FL', 'Puerto Destino', 'Puerto Destino', '500 CASES', 'PRODUCTO DEMO CONGELADO', '12000.50 KG', '11000.25 KG', 'Jan 05, 2026',
      'EXPORTADOR DEMO LLC, 1 DEMO STREET, DEMO CITY FL 00000', 'CLIENTE DEMO, Calle Demo s/n.']);
  const pr = BL.analizar(fx('puertorio'));
  assert.deepStrictEqual([pr.bl, pr.booking, pr.buque, pr.viaje, pr.puertoCarga, pr.puertoDescarga, pr.lugarEntrega, pr.bultos, pr.descripcion, pr.pesoBruto, pr.pesoNeto],
    ['DEMOQA000111', '20000001', 'Demo Star', '101S', 'Demo River, US', 'Puerto Destino, XX', 'Puerto Destino, XX', '2000 CASES', 'BEBIDA DEMO 330 ML LATA, FOODSTUFF', '40001.00 KG', '36000.50 KG']);
  const bo = BL.analizar(fx('borrador'));
  assert.deepStrictEqual([bo.bl, bo.buque, bo.viaje, bo.puertoCarga, bo.puertoDescarga, bo.consignatario, bo.notificar, bo.bultos, bo.descripcion, bo.pesoBruto, bo.pesoNeto, bo.fechaEmbarque],
    ['ABC12DEFG000001-2', 'BUQUE DEMO', 'V001', 'PUERTO ORIGEN PORT', 'DESTINO', 'CLIENTE DEMO, PO BOX 1, DEMO STREET, CIUDAD, PAIS', 'SAME AS CONSIGNEE', '2000 PACKAGES', 'JUGO DEMO 200 ML X 27', '22000.00 KG', '20000.00 KG', '05.01.2026']);
  assert.ok(!/20ST|40FR/.test(bo.contenedores), bo.contenedores); // los tipos de las tarifas de demora no son del contenedor
  // El tipo de documento sale también del nombre del archivo (el borrador no dice "BILL OF LADING").
  const set = BL.analizarSet(BL.marcaArchivo('100001_ABC12DEFG000001-2_BL.pdf') + fx('borrador') + '\n\f\n' + BL.marcaArchivo('100001_X_FACTURA.pdf') + 'FACTURA COMERCIAL\nTOTAL CIF USD 100.00');
  assert.deepStrictEqual(set.documentos.map((d) => d.tipo), ['bl', 'factura']);
  assert.strictEqual(set.bls[0].datos.bl, 'ABC12DEFG000001-2');
  console.log('OK: formatos Crowley, Puerto Rio Miami y borrador sin etiquetas');
}

// Pesos partidos por el PDF con espacios sueltos: se leen enteros y el cotejo no da error falso.
{
  const pb = (x) => BL.analizar('B/L NO: ABCD123456789\n' + x).pesoBruto;
  assert.strictEqual(pb('MSKU 123456-5 20DC   1000 CARTONS   26 .205,000 KGS'), '26.205,000 KGS');
  assert.strictEqual(pb('PESO 26.13 5,000 KGS'), '26.135,000 KGS');
  assert.strictEqual(pb('2 9 1 45.76 Kg'), '29145.76 KG');
  assert.strictEqual(pb('BULTOS 100 25000 KGS'), '25000 KGS'); // dos números distintos no se juntan
  const set = BL.analizarSet('BILL OF LADING\nB/L NO: ABCD123456789\nMSKU1234565\n1000 CARTONS   26 .205,000 KGS\n\f\nPACKING LIST\n  CANTIDAD     PESO BRUTO (KG)\n  1000         26,205.00');
  assert.ok(!set.bls[0].notas.some(([k]) => k === 'mal'), JSON.stringify(set.bls[0].notas));
  console.log('OK: pesos partidos con espacios');
}

// Varios contenedores (estilo Seaboard: pesos con L/K pegada, neto en LBS): se suman cantidades y pesos.
{
  const t = [
    'BILL OF LADING', 'B/L NO. TEST0000001A',
    ' MARKS AND NO./ CONTAINER(S) NO.        DESCRIPTION OF PACKAGES AND GOODS            GROSS WEIGHT',
    ' ABCU 123456 5                 1     40\' REEFER CONTAINER S.L.W.C.',
    '                                     100 CASES                                        2200.00L',
    '                                     PRODUCTO PRUEBA          1   NET      WEIGHT 2000L     1000.00K',
    ' DEFU 654321 0                 1     40\' REEFER CONTAINER S.L.W.C.',
    '',
    '                                     150 CASES                                        3300.00L',
    '                                     PRODUCTO PRUEBA          1   NET      WEIGHT 3000L     1500.00K',
    '  TOTAL NO. OF PKGS.            2',
  ].join('\n');
  const d = BL.analizar(t);
  assert.strictEqual(d.bultos, '250 CASES');
  assert.strictEqual(d.pesoBruto, '2500.00 KG');
  assert.ok(/^5000 LBS/.test(d.pesoNeto), d.pesoNeto);
  console.log('OK: varios contenedores suman cantidades y pesos');
}
