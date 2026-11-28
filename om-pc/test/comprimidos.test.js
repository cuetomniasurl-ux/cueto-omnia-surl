const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const C = require('../comprimidos.js');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'om-cmp-'));
  const r = await C.descomprimir(path.join(__dirname, 'fixtures/set.rar'), path.join(tmp, 'a'));
  assert.deepStrictEqual(r.map((x) => x.nombre), ['BL MEDUQ8812345.pdf']);
  assert.strictEqual(fs.readFileSync(r[0].ruta).subarray(0, 5).toString(), '%PDF-');

  const z = await C.descomprimir(path.join(__dirname, 'fixtures/set.zip'), path.join(tmp, 'b'));
  assert.deepStrictEqual(z.map((x) => x.nombre), ['BL MEDUQ8812345.pdf', 'evil.txt', 'Factura GHG-7781.pdf']);
  assert.ok(z.every((x) => path.dirname(x.ruta) === path.join(tmp, 'b')), 'todo extraído plano, dentro de la carpeta');
  assert.match(z[0].origen, /BL\.rar/);
  assert.ok(!fs.existsSync(path.join(tmp, 'evil.txt')));

  await assert.rejects(C.descomprimir(path.join(__dirname, 'bl-parser.test.js').replace('.js', '.zip'), path.join(tmp, 'c')).catch((e) => { throw e; }));
  fs.writeFileSync(path.join(tmp, 'roto.rar'), Buffer.from('Rar!\x1a\x07\x00basura'));
  await assert.rejects(C.descomprimir(path.join(tmp, 'roto.rar'), path.join(tmp, 'd')));
  assert.strictEqual(C.nombreSeguro('..\\..\\Windows\\x:y?.pdf'), 'x_y_.pdf');
  fs.rmSync(tmp, { recursive: true });
  console.log('OK: comprimidos');
})().catch((e) => { console.error(e); process.exit(1); });
