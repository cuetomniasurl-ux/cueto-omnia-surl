'use strict';
// Expedientes: carpeta por set, con número consecutivo según las que ya existen.
// Nombre, con el formato de Beatriz: "0167 BL SMLU9315687A POLLO FRUTAS SELECTAS 100633 LEGEND 10"
// (número, BL, producto, cliente, factura, buque sin el nombre de la naviera, viaje; separados por espacios).

const fs = require('node:fs');
const path = require('node:path');

const ANCHO_MINIMO = 3; // 001, 002… (si ya hay carpetas con más cifras, se respeta)
const LARGO_MAXIMO = 150; // Windows limita la ruta completa; se deja margen

// Quita lo que Windows no admite en nombres de carpeta.
function limpiar(texto) {
  return String(texto || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
}

// Número siguiente y cuántas cifras usar, mirando las carpetas que empiezan por número.
// Las cifras son las de la carpeta con el número más alto ("0171" → "0172"); carpetas
// sueltas como "0000000 CONCILIACIONES" o "00000" (número 0) no cuentan.
function siguienteNumero(nombres) {
  let max = 0;
  let ancho = ANCHO_MINIMO;
  for (const n of nombres) {
    const m = /^(\d+)(?=\D|$)/.exec(n);
    if (!m) continue;
    const v = parseInt(m[1], 10);
    if (v > max || (v === max && v > 0 && m[1].length > ancho)) { max = v; ancho = Math.max(ANCHO_MINIMO, m[1].length); }
  }
  return { numero: max + 1, ancho };
}

const { productoCorto } = require('./renderer/bl-parser.js');

// Buque sin la naviera delante ("SEABOARD LEGEND" → "LEGEND"), como en las carpetas de Beatriz.
function buqueCorto(buque, naviera) {
  const b = limpiar(buque).toUpperCase();
  const n = limpiar(naviera).toUpperCase().split(' ')[0];
  if (n && b.startsWith(n + ' ') && b.length > n.length + 1) return b.slice(n.length + 1);
  return b;
}

function nombreCarpeta({ numero, ancho, bl, factura, producto, cliente, buque, naviera, viaje }) {
  const partes = [String(numero).padStart(ancho, '0')];
  if (bl) partes.push('BL ' + limpiar(bl));
  for (const x of [producto, cliente, factura]) if (limpiar(x)) partes.push(limpiar(x).toUpperCase());
  const bv = limpiar([buqueCorto(buque, naviera), viaje].filter(Boolean).join(' '));
  if (bv) partes.push(bv.toUpperCase());
  let nombre = partes.join(' ');
  if (nombre.length > LARGO_MAXIMO) nombre = nombre.slice(0, LARGO_MAXIMO).replace(/[ .-]+$/, '');
  return nombre;
}

// Crea la carpeta con el siguiente consecutivo. Si otra se crea a la vez, salta al siguiente número.
function crear(carpetaBase, datos) {
  if (!carpetaBase || !fs.existsSync(carpetaBase) || !fs.statSync(carpetaBase).isDirectory()) {
    throw new Error('La carpeta de expedientes no existe. Elígela de nuevo en Ajustes.');
  }
  const existentes = fs.readdirSync(carpetaBase, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  let { numero, ancho } = siguienteNumero(existentes);
  for (let intento = 0; intento < 50; intento++, numero++) {
    const nombre = nombreCarpeta({ ...datos, numero, ancho });
    const ruta = path.join(carpetaBase, nombre);
    try {
      fs.mkdirSync(ruta);
      return { ruta, nombre, numero: String(numero).padStart(ancho, '0') };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
  throw new Error('No pude crear la carpeta del expediente.');
}

// Registro de los archivos que puso la app, para sustituir solo esos.
const REGISTRO = '.om-expediente.json';

function leerRegistro(ruta) {
  try {
    const r = JSON.parse(fs.readFileSync(path.join(ruta, REGISTRO), 'utf8'));
    return Array.isArray(r.archivos) ? r : { archivos: [] };
  } catch {
    return { archivos: [] };
  }
}

function escribirRegistro(ruta, archivos, bl) {
  const reg = { bl, actualizado: new Date().toISOString(), archivos };
  fs.writeFileSync(path.join(ruta, REGISTRO), JSON.stringify(reg, null, 2), 'utf8');
  if (process.platform === 'win32') {
    // Oculto en el Explorador para que no estorbe.
    try { require('node:child_process').execFileSync('attrib', ['+h', path.join(ruta, REGISTRO)]); } catch { /* sin importancia */ }
  }
}

// Busca la carpeta del expediente de un BL. Primero las de Om ("… - BL MEDUQ8812345 - …");
// si no hay, cualquier carpeta cuyo nombre lleve el número de BL (las hechas a mano,
// p. ej. "0166 BL SMLU9315687A POLLO FRUTAS SELECTAS 100633 LEGEND 10").
function buscarPorBL(carpetaBase, bl) {
  if (!bl || !carpetaBase || !fs.existsSync(carpetaBase)) return null;
  const num = limpiar(bl).toUpperCase();
  const marca = 'BL ' + num;
  const nombres = fs.readdirSync(carpetaBase, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  const deOm = nombres.find((n) => n.toUpperCase().split(' - ').includes(marca) && fs.existsSync(path.join(carpetaBase, n, REGISTRO)))
    || nombres.find((n) => n.toUpperCase().split(' - ').includes(marca));
  // El BL tal cual (con su guion: "SDR26TRCU104928-2"), sin que valga uno más largo ("…-21", "…7A").
  const esc = num.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const reBL = new RegExp('(?:^|[^A-Z0-9])' + esc + '(?![A-Z0-9]|-\\d)');
  const aMano = deOm ? null : nombres.find((n) => reBL.test(n.toUpperCase()));
  const nombre = deOm || aMano;
  if (!nombre) return null;
  const m = /^(\d+)/.exec(nombre);
  const ruta = path.join(carpetaBase, nombre);
  // De Om = tiene su registro oculto; las hechas a mano no se renombran.
  return { ruta, nombre, numero: m ? m[1] : '', deOm: !!deOm || fs.existsSync(path.join(ruta, REGISTRO)) };
}

// Set corregido: elimina los archivos viejos que puso la app (los que el usuario
// añadió a mano se respetan) y, si la carpeta es de Om, la renombra si cambiaron los datos.
// En una carpeta hecha a mano se conserva el nombre. Los archivos del set nuevo que
// se llamen igual que uno que ya está los sustituye quien copia (ver archivosQueSePisan).
// `eliminar(ruta)` decide cómo borrar (en la app: a la Papelera de Windows).
async function sustituir(carpetaBase, existente, datos, eliminar, quitar) {
  const borrar = eliminar || (async (f) => fs.rmSync(f, { force: true }));
  // Si Beatriz eligió qué quitar, manda su elección; si no, se quitan los que puso Om.
  const archivos = Array.isArray(quitar) ? quitar : leerRegistro(existente.ruta).archivos;
  const eliminados = [];
  for (const f of archivos) {
    const completo = path.join(existente.ruta, path.basename(f));
    if (fs.existsSync(completo)) { await borrar(completo); eliminados.push(path.basename(f)); }
  }
  const numero = existente.numero || '0';
  let ruta = existente.ruta;
  let renombrada = false;
  if (existente.deOm !== false) {
    const nombre = nombreCarpeta({ ...datos, numero: parseInt(numero, 10), ancho: numero.length });
    if (nombre !== existente.nombre) {
      try {
        fs.renameSync(existente.ruta, path.join(carpetaBase, nombre));
        ruta = path.join(carpetaBase, nombre);
        renombrada = true;
      } catch {
        // Abierta en el Explorador u otro programa: se queda con el nombre de antes.
      }
    }
  }
  return { ruta, nombre: path.basename(ruta), numero, renombrada, eliminados };
}

module.exports = { buqueCorto, limpiar, siguienteNumero, productoCorto, nombreCarpeta, crear, buscarPorBL, sustituir, escribirRegistro, leerRegistro, REGISTRO };
