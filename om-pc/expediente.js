'use strict';
// Expedientes: carpeta por set, con número consecutivo según las que ya existen.
// Nombre: "002 - BL MEDUQ8812345 - FAC GHG-7781 - HOUSEHOLD GOODS - MSC ANNA FA245R"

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
function siguienteNumero(nombres) {
  let max = 0;
  let ancho = ANCHO_MINIMO;
  for (const n of nombres) {
    const m = /^(\d+)(?=\D|$)/.exec(n);
    if (!m) continue;
    max = Math.max(max, parseInt(m[1], 10));
    ancho = Math.max(ancho, m[1].length);
  }
  return { numero: max + 1, ancho };
}

const { productoCorto } = require('./renderer/bl-parser.js');

function nombreCarpeta({ numero, ancho, bl, factura, producto, buque, viaje }) {
  const partes = [String(numero).padStart(ancho, '0')];
  if (bl) partes.push('BL ' + limpiar(bl));
  if (factura) partes.push('FAC ' + limpiar(factura));
  if (producto) partes.push(limpiar(producto));
  const bv = limpiar([buque, viaje].filter(Boolean).join(' '));
  if (bv) partes.push(bv);
  let nombre = partes.join(' - ');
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

// Busca la carpeta del expediente de un BL ("… - BL MEDUQ8812345 - …").
function buscarPorBL(carpetaBase, bl) {
  if (!bl || !carpetaBase || !fs.existsSync(carpetaBase)) return null;
  const marca = 'BL ' + limpiar(bl).toUpperCase();
  const nombre = fs.readdirSync(carpetaBase, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .find((n) => n.toUpperCase().split(' - ').includes(marca));
  if (!nombre) return null;
  const m = /^(\d+)/.exec(nombre);
  return { ruta: path.join(carpetaBase, nombre), nombre, numero: m ? m[1] : '' };
}

// Set corregido: elimina los archivos viejos que puso la app (los que el usuario
// añadió a mano se respetan), conserva el número y renombra si cambiaron los datos.
// `eliminar(ruta)` decide cómo borrar (en la app: a la Papelera de Windows).
async function sustituir(carpetaBase, existente, datos, eliminar) {
  const borrar = eliminar || (async (f) => fs.rmSync(f, { force: true }));
  const { archivos } = leerRegistro(existente.ruta);
  const eliminados = [];
  for (const f of archivos) {
    const completo = path.join(existente.ruta, path.basename(f));
    if (fs.existsSync(completo)) { await borrar(completo); eliminados.push(path.basename(f)); }
  }
  const numero = existente.numero || '0';
  const nombre = nombreCarpeta({ ...datos, numero: parseInt(numero, 10), ancho: numero.length });
  let ruta = existente.ruta;
  let renombrada = false;
  if (nombre !== existente.nombre) {
    try {
      fs.renameSync(existente.ruta, path.join(carpetaBase, nombre));
      ruta = path.join(carpetaBase, nombre);
      renombrada = true;
    } catch {
      // Abierta en el Explorador u otro programa: se queda con el nombre de antes.
    }
  }
  return { ruta, nombre: path.basename(ruta), numero, renombrada, eliminados };
}

module.exports = { limpiar, siguienteNumero, productoCorto, nombreCarpeta, crear, buscarPorBL, sustituir, escribirRegistro, leerRegistro, REGISTRO };
