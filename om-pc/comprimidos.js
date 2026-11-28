'use strict';
// Descomprime sets que llegan en .rar o .zip, sin depender de WinRAR ni 7-Zip.
// Todo se extrae plano (sin subcarpetas) en una carpeta temporal.

const fs = require('node:fs');
const path = require('node:path');

const LIMITE_TOTAL = 1024 * 1024 * 1024; // 1 GB descomprimido como máximo
const PROFUNDIDAD_MAXIMA = 2; // un .zip dentro de un .rar, etc.

function esComprimido(nombre) {
  return /\.(rar|zip)$/i.test(nombre);
}

// Nombre seguro: solo el nombre final (nada de "..\..\"), sin caracteres que Windows no admite.
function nombreSeguro(nombre) {
  const base = String(nombre).split(/[\\/]/).pop() || 'archivo';
  return base.replace(/[<>:"|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '') || 'archivo';
}

function rutaLibre(carpeta, nombre) {
  const ext = path.extname(nombre);
  const raiz = nombre.slice(0, nombre.length - ext.length);
  let n = 1;
  let candidato = nombre;
  while (fs.existsSync(path.join(carpeta, candidato))) candidato = raiz + ' (' + ++n + ')' + ext;
  return path.join(carpeta, candidato);
}

const IGNORAR = /(^|[\\/])(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini)([\\/]|$)/i;

async function entradasRar(buffer, password) {
  const { createExtractorFromData } = require('node-unrar-js');
  const wasm = fs.readFileSync(require.resolve('node-unrar-js/dist/js/unrar.wasm'));
  const data = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  let extractor;
  try {
    extractor = await createExtractorFromData({ wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength), data, password });
    const lista = extractor.getFileList();
    if (lista.arcHeader.flags.volume) {
      throw new Error('Es un RAR dividido en partes (.part1, .part2…). Únelo con WinRAR o pide que lo envíen en un solo archivo.');
    }
    const cabeceras = [...lista.fileHeaders];
    if (cabeceras.some((h) => h.flags.encrypted) && !password) throw new Error('CONTRASEÑA');
    const { files } = extractor.extract();
    const out = [];
    for (const f of files) {
      if (f.fileHeader.flags.directory || !f.extraction) continue;
      out.push({ nombre: f.fileHeader.name, datos: Buffer.from(f.extraction) });
    }
    return out;
  } catch (e) {
    const msg = String((e && (e.reason || e.message)) || e);
    if (msg === 'CONTRASEÑA' || /password/i.test(msg)) {
      const err = new Error(password ? 'La contraseña del RAR no es correcta.' : 'El RAR tiene contraseña.');
      err.codigo = 'contraseña';
      throw err;
    }
    if (/volume/i.test(msg)) throw new Error('Es un RAR dividido en partes. Únelo con WinRAR o pide que lo envíen en un solo archivo.');
    if (/ERAR_BAD_ARCHIVE|BAD_DATA|signature/i.test(msg)) throw new Error('El RAR está dañado o incompleto.');
    throw e instanceof Error ? e : new Error(msg);
  }
}

function entradasZip(buffer) {
  const { unzipSync } = require('fflate');
  let mapa;
  try {
    mapa = unzipSync(new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength));
  } catch (e) {
    if (/encrypt/i.test(e.message)) {
      const err = new Error('El ZIP tiene contraseña. Ábrelo con el programa de Windows y vuelve a soltar los PDF.');
      err.codigo = 'contraseña-zip';
      throw err;
    }
    throw new Error('El ZIP está dañado o incompleto.');
  }
  return Object.entries(mapa)
    .filter(([n]) => !n.endsWith('/'))
    .map(([nombre, datos]) => ({ nombre, datos: Buffer.from(datos) }));
}

// Devuelve [{ nombre, ruta, tam, origen }] con los archivos extraídos a `destino`.
async function descomprimir(ruta, destino, opciones = {}) {
  fs.mkdirSync(destino, { recursive: true });
  const resultado = [];
  let total = 0;

  async function procesar(nombreArchivo, buffer, nivel, origen) {
    const entradas = /\.rar$/i.test(nombreArchivo)
      ? await entradasRar(buffer, opciones.password)
      : entradasZip(buffer);
    for (const e of entradas) {
      if (IGNORAR.test(e.nombre)) continue;
      total += e.datos.length;
      if (total > LIMITE_TOTAL) throw new Error('El comprimido ocupa más de 1 GB descomprimido; no lo abro por seguridad.');
      const nombre = nombreSeguro(e.nombre);
      if (esComprimido(nombre) && nivel < PROFUNDIDAD_MAXIMA) {
        await procesar(nombre, e.datos, nivel + 1, origen + ' › ' + nombre);
        continue;
      }
      const destinoArchivo = rutaLibre(destino, nombre);
      fs.writeFileSync(destinoArchivo, e.datos);
      resultado.push({ nombre: path.basename(destinoArchivo), ruta: destinoArchivo, tam: e.datos.length, origen });
    }
  }

  await procesar(path.basename(ruta), fs.readFileSync(ruta), 1, path.basename(ruta));
  if (!resultado.length) throw new Error('No encontré archivos dentro de ' + path.basename(ruta) + ': está vacío o dañado.');
  return resultado.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
}

module.exports = { esComprimido, nombreSeguro, descomprimir };
