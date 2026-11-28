const assert = require('node:assert');
const BL = require('../renderer/bl-parser.js');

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
