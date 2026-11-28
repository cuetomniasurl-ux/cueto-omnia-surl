const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const E = require('../expediente.js');

assert.deepStrictEqual(E.siguienteNumero([]), { numero: 1, ancho: 3 });
assert.deepStrictEqual(E.siguienteNumero(['001 - BL X', '014 - BL Y', 'Plantillas', '2026 notas']), { numero: 2027, ancho: 4 });
assert.deepStrictEqual(E.siguienteNumero(['001 - BL X', '014 - BL Y', 'Plantillas']), { numero: 15, ancho: 3 });
assert.deepStrictEqual(E.siguienteNumero(['0099 algo']), { numero: 100, ancho: 4 });
assert.strictEqual(E.limpiar('ACME: "TOOLS" / PARTS?.'), 'ACME TOOLS PARTS');
assert.strictEqual(E.productoCorto('1,200 CARTONS CANNED TUNA IN OIL, NET WEIGHT 20 MT'), 'CANNED TUNA IN OIL');
assert.strictEqual(E.productoCorto('SAID TO CONTAIN: HOUSEHOLD GOODS'), 'HOUSEHOLD GOODS');
assert.strictEqual(
  E.nombreCarpeta({ numero: 2, ancho: 3, bl: 'MEDUQ8812345', factura: 'GHG-7781', producto: 'HOUSEHOLD GOODS', buque: 'MSC ANNA', viaje: 'FA245R' }),
  '002 BL MEDUQ8812345 HOUSEHOLD GOODS GHG-7781 MSC ANNA FA245R');
assert.strictEqual(E.nombreCarpeta({ numero: 7, ancho: 3, bl: 'X1/23' }), '007 BL X1 23');
assert.ok(E.nombreCarpeta({ numero: 1, ancho: 3, producto: 'A'.repeat(300) }).length <= 150);

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'om-exp-'));
fs.mkdirSync(path.join(base, '001 - BL VIEJO'));
fs.mkdirSync(path.join(base, 'Plantillas'));
const r1 = E.crear(base, { bl: 'MEDUQ8812345', buque: 'MSC ANNA', viaje: 'FA245R' });
assert.strictEqual(r1.nombre, '002 BL MEDUQ8812345 MSC ANNA FA245R');
const r2 = E.crear(base, { bl: 'MAEU1' });
assert.strictEqual(r2.numero, '003');
assert.throws(() => E.crear(path.join(base, 'no-existe'), {}), /no existe/);
fs.rmSync(base, { recursive: true });
console.log('OK: expedientes');

// ---- Set corregido: elimina lo viejo que puso la app, respeta lo demás ----
(async () => {
  const b2 = fs.mkdtempSync(path.join(os.tmpdir(), 'om-exp-'));
  const e1 = E.crear(b2, { bl: 'MEDUQ8812345', factura: 'GHG-7781', buque: 'MSC ANNA', viaje: 'FA245R' });
  fs.writeFileSync(path.join(e1.ruta, 'set v1.pdf'), 'v1');
  fs.writeFileSync(path.join(e1.ruta, 'Extracto BL MEDUQ8812345.txt'), 'viejo');
  E.escribirRegistro(e1.ruta, ['set v1.pdf', 'Extracto BL MEDUQ8812345.txt'], 'MEDUQ8812345');
  fs.writeFileSync(path.join(e1.ruta, 'DUA pagado.pdf'), 'de Beatriz'); // puesto a mano
  E.crear(b2, { bl: 'MEDUQ88123456' }); // BL parecido: no debe confundirse
  const hallado = E.buscarPorBL(b2, 'meduq8812345');
  assert.strictEqual(hallado.numero, '001');
  assert.strictEqual(E.buscarPorBL(b2, 'NOEXISTE'), null);
  const papelera = [];
  const s1 = await E.sustituir(b2, hallado, { bl: 'MEDUQ8812345', factura: 'GHG-7781-R1', buque: 'MSC ANNA', viaje: 'FA245R' },
    async (f) => { papelera.push(path.basename(f)); fs.rmSync(f); });
  assert.strictEqual(s1.nombre, '001 BL MEDUQ8812345 GHG-7781-R1 MSC ANNA FA245R');
  assert.ok(s1.renombrada);
  assert.deepStrictEqual(papelera.sort(), ['Extracto BL MEDUQ8812345.txt', 'set v1.pdf']);
  assert.deepStrictEqual(fs.readdirSync(s1.ruta).filter((f) => f !== E.REGISTRO), ['DUA pagado.pdf']);
  assert.strictEqual(E.siguienteNumero(fs.readdirSync(b2)).numero, 3); // el consecutivo no se altera
  fs.rmSync(b2, { recursive: true });
  console.log('OK: set corregido');
})().catch((e) => { console.error(e); process.exit(1); });

// Formato de Beatriz y consecutivo de TEMP ONBAZAR.
{
  const E2 = require('../expediente.js');
  const nombres = ['0000000 CONCILIACIONES INTERNAS', '00000', '0001 REPORTES SEMANALES A ERNESTO VEGA', '0166 BL SMLU9315687A POLLO FRUTAS SELECTAS 100633 LEGEND 10', '0171 BL SMLU9310799A GALLETAS FRUTAS SELECTAS 100636 LEGEND 10', 'OM', 'CLAUDE'];
  assert.deepStrictEqual(E2.siguienteNumero(nombres), { numero: 172, ancho: 4 });
  assert.strictEqual(E2.nombreCarpeta({ numero: 172, ancho: 4, bl: 'SMLU9315687A', producto: 'Pollo', cliente: 'Frutas Selectas', factura: '100633', buque: 'SEABOARD LEGEND', naviera: 'SEABOARD', viaje: '10' }),
    '0172 BL SMLU9315687A POLLO FRUTAS SELECTAS 100633 LEGEND 10');
  const b3 = fs.mkdtempSync(path.join(os.tmpdir(), 'om-exp3-'));
  for (const n of nombres) fs.mkdirSync(path.join(b3, n));
  const h = E2.buscarPorBL(b3, 'smlu9315687a');
  assert.deepStrictEqual([h.nombre, h.numero, h.deOm], ['0166 BL SMLU9315687A POLLO FRUTAS SELECTAS 100633 LEGEND 10', '0166', false]);
  assert.strictEqual(E2.buscarPorBL(b3, 'SMLU931568'), null); // un BL parecido no vale
  // Carpeta hecha a mano: no se renombra y solo se quita lo que elija Beatriz.
  fs.writeFileSync(path.join(h.ruta, 'FACTURA.pdf'), 'vieja');
  fs.writeFileSync(path.join(h.ruta, 'DUA.pdf'), 'mío');
  (async () => {
    const quitados = [];
    const s = await E2.sustituir(b3, h, { bl: 'SMLU9315687A', producto: 'X' }, async (f) => { quitados.push(path.basename(f)); fs.rmSync(f); }, ['FACTURA.pdf']);
    assert.deepStrictEqual([s.renombrada, s.nombre, quitados], [false, h.nombre, ['FACTURA.pdf']]);
    assert.deepStrictEqual(fs.readdirSync(h.ruta), ['DUA.pdf']);
    fs.rmSync(b3, { recursive: true });
    console.log('OK: carpetas de Beatriz (formato, consecutivo y sustituir)');
  })().catch((e) => { console.error(e); process.exit(1); });
}

// BL con guion ("ABC12DEFG000001-2"): encuentra su carpeta, sin confundirse con "-21" ni con el BL sin sufijo.
{
  const E3 = require('../expediente.js');
  const b4 = fs.mkdtempSync(path.join(os.tmpdir(), 'om-exp4-'));
  for (const n of ['0010 BL ABC12DEFG000001-2 JUGO CLIENTE BUQUE V1', '0011 BL ABC12DEFG000002-14 HARINA CLIENTE BUQUE V1', '0012 BL ABC12DEFG000003 ACEITE CLIENTE', '0013 BL ABCD1234567A POLLO']) fs.mkdirSync(path.join(b4, n));
  const nom = (bl) => (E3.buscarPorBL(b4, bl) || {}).numero || null;
  assert.deepStrictEqual(['ABC12DEFG000001-2', 'abc12defg000002-14', 'ABC12DEFG000002-1', 'ABC12DEFG000003', 'ABC12DEFG000003-2', 'ABCD1234567A', 'ABCD1234567'].map(nom),
    ['0010', '0011', null, '0012', null, '0013', null]);
  fs.rmSync(b4, { recursive: true });
  console.log('OK: carpeta de un BL con guion');
}
