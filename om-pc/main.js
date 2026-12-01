'use strict';
// Om para PC — proceso principal de Electron.
// Guarda todo en el PC de Beatriz (carpeta de datos de la app). No usa ninguna API de pago:
// el seguimiento de buques lo hace Claude y Beatriz pega aquí su parte.

const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const expediente = require('./expediente.js');
const estadoClaude = require('./estado-claude.js');
const comprimidos = require('./comprimidos.js');
const os = require('node:os');

// Carpetas temporales de los .rar/.zip abiertos en esta sesión; se borran al cerrar.
const temporales = new Set();

const ARCHIVO = () => path.join(app.getPath('userData'), 'om-datos.json');

const VACIO = {
  ajustes: { separador: '━━━━━━━━━━━━━━━━━━━━', ocultarVacios: true, carpetaExpedientes: '', clientes: [], porcentajeImportadora: 6,
  },
  extractos: [],
  pagos: [],
  contenedores: [],
  deudas: [],
  viajes: [],
  bookings: [],
  chat: [],
};

const COPIAS = () => path.join(app.getPath('userData'), 'copias');
const completar = (d) => ({ ...VACIO, ...d, ajustes: { ...VACIO.ajustes, ...(d.ajustes || {}) } });

// Lee los datos. Si el archivo existe pero está dañado, NUNCA se arranca vacío encima de él:
// se aparta con otro nombre y se recupera la copia más reciente.
function leer() {
  if (!fs.existsSync(ARCHIVO())) return structuredClone(VACIO);
  try {
    return completar(JSON.parse(fs.readFileSync(ARCHIVO(), 'utf8')));
  } catch {
    const apartado = ARCHIVO().replace(/\.json$/, '') + '.dañado-' + Date.now() + '.json';
    try { fs.renameSync(ARCHIVO(), apartado); } catch { /* sin acceso: se intenta igual la copia */ }
    const copias = fs.existsSync(COPIAS()) ? fs.readdirSync(COPIAS()).filter((f) => f.endsWith('.json')).sort().reverse() : [];
    for (const f of copias) {
      try {
        const d = JSON.parse(fs.readFileSync(path.join(COPIAS(), f), 'utf8'));
        fs.writeFileSync(ARCHIVO(), JSON.stringify(d, null, 2), 'utf8');
        console.error('Datos dañados apartados en', apartado, '— recuperada la copia', f);
        return completar(d);
      } catch { /* probar la siguiente */ }
    }
    return structuredClone(VACIO);
  }
}

// Copias automáticas: al estrenar una versión nueva y una al día (se guardan las 30 últimas diarias).
function copiaAutomatica(motivo) {
  if (!fs.existsSync(ARCHIVO())) return null;
  fs.mkdirSync(COPIAS(), { recursive: true });
  const sello = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const destino = path.join(COPIAS(), 'Om-copia-' + sello + '-' + motivo + '.json');
  fs.copyFileSync(ARCHIVO(), destino);
  return destino;
}

function copiasAlArrancar() {
  try {
    const d = leer();
    const version = app.getVersion();
    if (d.versionApp && d.versionApp !== version) copiaAutomatica('antes-de-version-' + version);
    const hoy = new Date().toISOString().slice(0, 10);
    if (fs.existsSync(ARCHIVO()) && d.ultimaCopiaDiaria !== hoy) {
      copiaAutomatica('diaria');
      d.ultimaCopiaDiaria = hoy;
      const diarias = fs.readdirSync(COPIAS()).filter((f) => f.endsWith('-diaria.json')).sort();
      for (const f of diarias.slice(0, Math.max(diarias.length - 30, 0))) fs.rmSync(path.join(COPIAS(), f), { force: true });
    }
    if (fs.existsSync(ARCHIVO()) && (d.versionApp !== version || d.ultimaCopiaDiaria === hoy)) {
      d.versionApp = version;
      escribir(d);
    }
  } catch (err) {
    console.error('No se pudo hacer la copia automática:', err.message);
  }
}

function escribir(datos) {
  fs.mkdirSync(path.dirname(ARCHIVO()), { recursive: true });
  const tmp = ARCHIVO() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(datos, null, 2), 'utf8');
  fs.renameSync(tmp, ARCHIVO());
}

// ---------- Datos ----------
ipcMain.handle('datos:leer', () => {
  const d = leer();
  // La clave nunca viaja a la ventana; solo si existe o no.
  // Restos de versiones anteriores (clave de IA, accesos con contraseña) no viajan a la ventana.
  const { claveCifrada, accesos, ...ajustes } = d.ajustes;
  return { ...d, ajustes };
});

ipcMain.handle('datos:guardar', (_e, parcial) => {
  const d = leer();
  if (parcial.extractos) d.extractos = parcial.extractos;
  if (parcial.chat) d.chat = parcial.chat.slice(-200);
  if (parcial.pagos) d.pagos = parcial.pagos;
  if (parcial.contenedores) d.contenedores = parcial.contenedores;
  if (parcial.deudas) d.deudas = parcial.deudas;
  if (parcial.viajes) d.viajes = parcial.viajes;
  if (parcial.bookings) d.bookings = parcial.bookings;
  if (parcial.metas) d.metas = parcial.metas;
  if (parcial.conciliaciones) d.conciliaciones = parcial.conciliaciones;
  if (parcial.conflictos) d.conflictos = parcial.conflictos;
  if (parcial.fichas) d.fichas = parcial.fichas;
  if (parcial.decisiones) d.decisiones = parcial.decisiones;
  if ('ultimaActualizacion' in parcial) d.ultimaActualizacion = parcial.ultimaActualizacion;
  if ('ultimaLecturaSeguimiento' in parcial) d.ultimaLecturaSeguimiento = parcial.ultimaLecturaSeguimiento;
  if (parcial.ajustes) {
    const { claveCifrada, tieneClave, accesos, ...resto } = parcial.ajustes;
    d.ajustes = { ...d.ajustes, ...resto };
  }
  escribir(d);
  programarEstado();
  return true;
});

// ---------- Vigilar el seguimiento ----------
// Om mira el archivo del seguimiento cada 5 s; si Claude lo cambia, avisa a la pantalla para que lo aplique solo.
let vigilado = '';
function vigilarSeguimiento() {
  const ruta = (leer().ajustes || {}).archivoSeguimiento || '';
  if (ruta === vigilado) return;
  if (vigilado) fs.unwatchFile(vigilado);
  vigilado = ruta;
  if (!ruta) return;
  fs.watchFile(ruta, { interval: 5000 }, (ahora, antes) => {
    if (!ahora.mtimeMs || ahora.mtimeMs === antes.mtimeMs) return;
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('seguimiento:cambiado');
  });
}

// ---------- Estado para Claude ----------
// Cada cambio en Om se vuelca (a los 3 s) a «Om - estado para Claude.md» y «om-estado.json»
// en la carpeta de Claude: la elegida en Ajustes o, si no, la del archivo del seguimiento.
const carpetaClaude = (aj) => (aj && (aj.carpetaClaude || (aj.archivoSeguimiento ? path.dirname(aj.archivoSeguimiento) : ''))) || '';
let tEstado = null;
let ultimoEstado = null;
function exportarEstado() {
  const d = leer();
  const dir = carpetaClaude(d.ajustes);
  if (!dir) return { ok: false, error: 'Elige primero la carpeta de Claude (o el archivo del seguimiento) en Ajustes.' };
  if (!fs.existsSync(dir)) return { ok: false, error: 'No encuentro la carpeta ' + dir + '.' };
  const { md, json } = estadoClaude.generar(d);
  fs.writeFileSync(path.join(dir, 'Om - estado para Claude.md'), md, 'utf8');
  fs.writeFileSync(path.join(dir, 'om-estado.json'), JSON.stringify(json, null, 1), 'utf8');
  return { ok: true, dir, cuando: new Date().toISOString() };
}
function exportarSeguro() {
  try { ultimoEstado = exportarEstado(); } catch (e) { ultimoEstado = { ok: false, error: 'No pude escribir el estado para Claude: ' + e.message }; }
  return ultimoEstado;
}
function programarEstado() {
  clearTimeout(tEstado);
  tEstado = setTimeout(exportarSeguro, 3000);
}
ipcMain.handle('estado:exportar', () => { clearTimeout(tEstado); return exportarSeguro(); });
ipcMain.handle('estado:info', () => ({ carpeta: carpetaClaude(leer().ajustes), ultimo: ultimoEstado }));
ipcMain.handle('estado:elegirCarpeta', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, { title: 'Carpeta de Claude (donde Om deja su estado)', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return '';
  const d = leer();
  d.ajustes.carpetaClaude = r.filePaths[0];
  escribir(d);
  exportarSeguro();
  return r.filePaths[0];
});

// Tipos de archivo de los diálogos de guardar/abrir.
const FILTROS = {
  txt: { name: 'Texto', extensions: ['txt'] },
  csv: { name: 'Excel (CSV)', extensions: ['csv'] },
  json: { name: 'Copia de seguridad de Om', extensions: ['json'] },
};

ipcMain.handle('archivo:guardarTexto', async (e, { nombre, texto, tipo }) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showSaveDialog(win, {
    defaultPath: nombre,
    filters: [FILTROS[tipo] || FILTROS.txt],
  });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, texto, 'utf8');
  return true;
});

ipcMain.handle('archivo:descomprimir', async (_e, ruta) => {
  if (!ruta || !comprimidos.esComprimido(ruta) || !fs.existsSync(ruta)) return { error: 'No encuentro ese archivo comprimido.' };
  const destino = fs.mkdtempSync(path.join(os.tmpdir(), 'om-set-'));
  temporales.add(destino);
  try {
    const archivos = await comprimidos.descomprimir(ruta, destino);
    // Al renderer solo viajan los bytes de lo que tiene que leer (PDF y texto).
    return {
      archivos: archivos.map((a) => ({
        nombre: a.nombre, ruta: a.ruta, origen: a.origen,
        datos: /\.(pdf|txt)$/i.test(a.nombre) ? new Uint8Array(fs.readFileSync(a.ruta)) : null,
      })),
    };
  } catch (err) {
    return { error: err.message, codigo: err.codigo };
  }
});

ipcMain.handle('carpeta:datos', () => shell.showItemInFolder(ARCHIVO()));

// ---------- Reportes en PDF ----------
// La pantalla manda el HTML del reporte; aquí se imprime a PDF (sin JavaScript) y se guarda donde diga Beatriz.
ipcMain.handle('pdf:guardar', async (e, { nombre, html, horizontal }) => {
  const padre = BrowserWindow.fromWebContents(e.sender);
  const destino = await dialog.showSaveDialog(padre, { defaultPath: nombre || 'Reporte Om.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (destino.canceled || !destino.filePath) return false;
  const aj = leer().ajustes || {};
  const foto = /^data:image\/(png|jpeg|webp);base64,/.test(aj.foto || '') ? aj.foto : '';
  const logo = foto || 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'build', 'icon.png')).toString('base64');
  const marca = String(aj.nombreMarca || '').trim() || 'Cueto Omnia SURL';
  const escH = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const tmp = path.join(app.getPath('temp'), 'om-reporte-' + Date.now() + '.html');
  fs.writeFileSync(tmp, String(html).replace('{{LOGO}}', logo).split('{{MARCA}}').join(escH(marca)), 'utf8');
  const win = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true } });
  try {
    await win.loadFile(tmp);
    const pdf = await win.webContents.printToPDF({
      pageSize: 'A4', landscape: !!horizontal, printBackground: true,
      margins: { top: 0.5, bottom: 0.6, left: 0.5, right: 0.5 },
      displayHeaderFooter: true, headerTemplate: '<span></span>',
      footerTemplate: '<div style="font-size:8px;color:#5f6b7a;width:100%;text-align:center;font-family:Segoe UI,Arial">Om · ' + escH(marca) + ' — página <span class="pageNumber"></span> de <span class="totalPages"></span></div>',
    });
    fs.writeFileSync(destino.filePath, pdf);
    shell.openPath(destino.filePath);
    return true;
  } finally {
    if (!win.isDestroyed()) win.destroy();
    fs.rmSync(tmp, { force: true });
  }
});

// ---------- Archivo del seguimiento (artefacto de Claude) ----------
// Beatriz elige el archivo una vez; «Actualizar» lo lee. Solo se lee ese archivo.
ipcMain.handle('seguimiento:elegir', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, {
    title: 'Archivo del seguimiento de Claude',
    properties: ['openFile'],
    filters: [{ name: 'Seguimiento (HTML o texto)', extensions: ['html', 'htm', 'txt', 'md'] }],
  });
  if (r.canceled || !r.filePaths[0]) return '';
  const d = leer();
  d.ajustes.archivoSeguimiento = r.filePaths[0];
  escribir(d);
  vigilarSeguimiento();
  return r.filePaths[0];
});

ipcMain.handle('seguimiento:leer', () => {
  const ruta = leer().ajustes.archivoSeguimiento;
  if (!ruta) return { error: 'Elige primero el archivo del seguimiento en Ajustes.' };
  if (!fs.existsSync(ruta)) return { error: 'No encuentro el archivo del seguimiento (' + path.basename(ruta) + '). ¿Se movió o cambió de nombre? Elígelo de nuevo en Ajustes.' };
  const st = fs.statSync(ruta);
  if (st.size > 20 * 1024 * 1024) return { error: 'El archivo del seguimiento es demasiado grande.' };
  return { texto: fs.readFileSync(ruta, 'utf8'), modificado: st.mtimeMs, nombre: path.basename(ruta) };
});

// ---------- Expedientes ----------
ipcMain.handle('expedientes:elegirCarpeta', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, {
    title: 'Carpeta donde se crean los expedientes',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (r.canceled || !r.filePaths[0]) return '';
  const d = leer();
  d.ajustes.carpetaExpedientes = r.filePaths[0];
  escribir(d);
  return r.filePaths[0];
});

// items: [{ bl, factura, producto, buque, viaje, extracto, cotejo }]
const huella = (ruta) => require('node:crypto').createHash('sha1').update(fs.readFileSync(ruta)).digest('hex');

// Antes de sustituir: qué hay en la carpeta guardada y qué trae el set nuevo (por nombre y contenido),
// y los PDF guardados para que la pantalla compare los datos del set viejo con el nuevo.
ipcMain.handle('expedientes:comparar', async (_e, { items, archivoRuta }) => {
  const base = leer().ajustes.carpetaExpedientes;
  if (!base) return { error: 'Elige primero la carpeta de expedientes en Ajustes.' };
  try {
    const originales = [].concat(archivoRuta || []).filter((r) => r && fs.existsSync(r) && fs.statSync(r).isFile());
    const nuevos = originales.map((r) => ({ nombre: path.basename(r), tamano: fs.statSync(r).size, hash: huella(r) }));
    const salida = [];
    for (const it of items) {
      const ex = expediente.buscarPorBL(base, it.bl);
      if (!ex) { salida.push({ bl: it.bl, carpeta: null, nuevos }); continue; }
      const deOm = new Set(expediente.leerRegistro(ex.ruta).archivos.map((f) => path.basename(f)));
      const existentes = [];
      const pdfs = [];
      for (const d of fs.readdirSync(ex.ruta, { withFileTypes: true })) {
        if (!d.isFile() || d.name === expediente.REGISTRO) continue;
        const ruta = path.join(ex.ruta, d.name);
        const st = fs.statSync(ruta);
        existentes.push({ nombre: d.name, tamano: st.size, fecha: st.mtime.toISOString(), hash: huella(ruta), deOm: deOm.has(d.name) });
        if (/\.pdf$/i.test(d.name) && st.size < 20e6 && pdfs.length < 20) pdfs.push({ nombre: d.name, datos: fs.readFileSync(ruta) });
        if (/^Extracto BL .*\.txt$/i.test(d.name)) pdfs.push({ nombre: d.name, texto: fs.readFileSync(ruta, 'utf8') });
      }
      salida.push({ bl: it.bl, carpeta: { nombre: ex.nombre, ruta: ex.ruta, deOm: ex.deOm }, existentes, nuevos, pdfs });
    }
    return { ok: true, items: salida };
  } catch (err) {
    return { error: 'No pude comparar con lo guardado: ' + err.message };
  }
});

// Si algún BL ya tiene expediente y no se pidió sustituir, no toca nada y devuelve los conflictos.
ipcMain.handle('expedientes:guardar', async (_e, { items, archivoRuta, textoSet, sustituir, decisiones }) => {
  const base = leer().ajustes.carpetaExpedientes;
  if (!base) return { error: 'Elige primero la carpeta de expedientes en Ajustes.' };
  try {
    const conflictos = items
      .map((it) => ({ bl: it.bl, existente: expediente.buscarPorBL(base, it.bl) }))
      .filter((c) => c.existente);
    if (conflictos.length && !sustituir) {
      return { conflictos: conflictos.map((c) => ({ bl: c.bl, nombre: c.existente.nombre })) };
    }
    // Uno o varios archivos originales (varios cuando el set vino en .rar/.zip).
    const originales = [].concat(archivoRuta || []).filter((r) => r && fs.existsSync(r) && fs.statSync(r).isFile());
    const resultados = [];
    for (const it of items) {
      const existente = expediente.buscarPorBL(base, it.bl);
      // Lo viejo se elimina enviándolo a la Papelera de Windows.
      const r = existente
        ? await expediente.sustituir(base, existente, it, (f) => shell.trashItem(f), decisiones && decisiones[it.bl] ? decisiones[it.bl].quitar : undefined)
        : expediente.crear(base, it);
      const escritos = [];
      if (originales.length) {
        for (const o of originales) {
          let nombre = path.basename(o);
          if (escritos.includes(nombre)) nombre = path.basename(o, path.extname(o)) + ' (' + escritos.length + ')' + path.extname(o);
          let destino = path.join(r.ruta, nombre);
          if (fs.existsSync(destino)) {
            if (huella(destino) === huella(o)) { escritos.push(nombre); continue; } // idéntico: no se copia otra vez
            if (decisiones && decisiones[it.bl]) {
              // Beatriz decidió conservar el viejo: el nuevo entra con otro nombre.
              nombre = path.basename(o, path.extname(o)) + ' (nuevo)' + path.extname(o);
              destino = path.join(r.ruta, nombre);
            } else {
              await shell.trashItem(destino); r.eliminados = [...(r.eliminados || []), nombre];
            }
          }
          fs.copyFileSync(o, destino);
          escritos.push(nombre);
        }
      } else if (textoSet) {
        const n = 'Set BL ' + expediente.limpiar(it.bl) + '.txt';
        fs.writeFileSync(path.join(r.ruta, n), textoSet, 'utf8');
        escritos.push(n);
      }
      const resumen = [it.extracto, it.cotejo].filter(Boolean).join('\n\n');
      const nExt = 'Extracto BL ' + expediente.limpiar(it.bl) + '.txt';
      fs.writeFileSync(path.join(r.ruta, nExt), resumen + '\n', 'utf8');
      escritos.push(nExt);
      expediente.escribirRegistro(r.ruta, escritos, it.bl);
      resultados.push({
        bl: it.bl, ruta: r.ruta, nombre: r.nombre, numero: r.numero,
        sustituido: !!existente, renombrada: !!r.renombrada, eliminados: r.eliminados || [],
      });
    }
    return { ok: true, resultados };
  } catch (err) {
    return { error: 'No pude guardar el expediente: ' + err.message };
  }
});

ipcMain.handle('expedientes:abrir', async (_e, ruta) => {
  const base = leer().ajustes.carpetaExpedientes;
  // Solo se abren carpetas dentro de la de expedientes.
  if (!base || !ruta || path.relative(base, ruta).startsWith('..') || path.isAbsolute(path.relative(base, ruta))) return false;
  if (!fs.existsSync(ruta)) return false;
  return (await shell.openPath(ruta)) === '';
});

// ---------- Comprobantes de pago ----------
const CARPETA_COMPROBANTES = () => path.join(app.getPath('userData'), 'comprobantes');
const dentroDe = (base, ruta) => {
  const rel = path.relative(base, ruta);
  return !!base && !!ruta && !rel.startsWith('..') && !path.isAbsolute(rel);
};

// Copia el comprobante a la carpeta de la app y a la carpeta del expediente de cada BL pagado.
// `origen`: ruta del archivo; o `datos` + `nombre` cuando la foto viene pegada (Ctrl+V) y no tiene ruta.
ipcMain.handle('pagos:guardarComprobante', (_e, { origen, datos, nombre: nombreOriginal, id, fecha, expedientes }) => {
  const tieneRuta = origen && fs.existsSync(origen) && fs.statSync(origen).isFile();
  if (!tieneRuta && !(datos && datos.length)) return { error: 'No encuentro el comprobante.' };
  fs.mkdirSync(CARPETA_COMPROBANTES(), { recursive: true });
  const base0 = path.basename(tieneRuta ? origen : (nombreOriginal || 'comprobante.png'));
  const destino = path.join(CARPETA_COMPROBANTES(), expediente.limpiar(id + ' - ' + base0));
  if (tieneRuta) fs.copyFileSync(origen, destino);
  else fs.writeFileSync(destino, Buffer.from(datos));
  origen = destino;
  const base = leer().ajustes.carpetaExpedientes;
  const copiados = [];
  for (const ruta of expedientes || []) {
    if (!dentroDe(base, ruta) || !fs.existsSync(ruta)) continue;
    // No va al registro del expediente: un set corregido no lo borra.
    fs.copyFileSync(origen, path.join(ruta, expediente.limpiar('Pago ' + (fecha || '') + ' - ' + path.basename(origen))));
    copiados.push(ruta);
  }
  return { ruta: destino, copiados };
});

// Abre un documento del set (PDF u hoja) en el programa que Beatriz tiene instalado para ese tipo de archivo.
ipcMain.handle('archivo:abrirDocumento', async (_e, ruta) => {
  if (!ruta || !/\.(pdf|jpe?g|png|txt|xlsx?|docx?)$/i.test(ruta) || !fs.existsSync(ruta) || !fs.statSync(ruta).isFile()) return false;
  return (await shell.openPath(ruta)) === '';
});

ipcMain.handle('pagos:abrirComprobante', async (_e, ruta) => {
  if (!dentroDe(CARPETA_COMPROBANTES(), ruta) || !fs.existsSync(ruta)) return false;
  return (await shell.openPath(ruta)) === '';
});

ipcMain.handle('respaldo:exportar', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const hoy = new Date().toISOString().slice(0, 10);
  const r = await dialog.showSaveDialog(win, { defaultPath: 'Om-respaldo-' + hoy + '.json', filters: [FILTROS.json] });
  if (r.canceled || !r.filePath) return false;
  const d = leer();
  // La clave cifrada solo sirve en este PC: no va en la copia.
  // Nada de claves ni contraseñas en la copia.
  delete d.ajustes.claveCifrada;
  delete d.ajustes.accesos;
  fs.writeFileSync(r.filePath, JSON.stringify(d, null, 2), 'utf8');
  return true;
});

// Copia automática antes de importar un paquete (en la carpeta de datos de Om).
ipcMain.handle('respaldo:automatico', (_e, motivo) => {
  const d = leer();
  delete d.ajustes.claveCifrada;
  delete d.ajustes.accesos;
  const carpeta = COPIAS();
  fs.mkdirSync(carpeta, { recursive: true });
  const sello = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const ruta = path.join(carpeta, 'Om-copia-' + sello + '-' + String(motivo || 'auto').replace(/[^a-z0-9-]/gi, '') + '.json');
  fs.writeFileSync(ruta, JSON.stringify(d, null, 2), 'utf8');
  return ruta;
});

ipcMain.handle('respaldo:importar', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [FILTROS.json] });
  if (r.canceled || !r.filePaths[0]) return { ok: false };
  let entrada;
  try {
    entrada = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
  } catch {
    return { ok: false, error: 'Ese archivo no es una copia de seguridad de Om.' };
  }
  if (!entrada || !Array.isArray(entrada.extractos)) return { ok: false, error: 'Ese archivo no es una copia de seguridad de Om.' };
  const d = leer();
  // Se suman los extractos; si un BL ya existe, gana el más reciente.
  const porBL = new Map(d.extractos.map((x) => [String(x.datos.bl).toUpperCase(), x]));
  let añadidos = 0;
  for (const x of entrada.extractos) {
    if (!x || !x.datos || !x.datos.bl) continue;
    const k = String(x.datos.bl).toUpperCase();
    const actual = porBL.get(k);
    const fx = (o) => o.actualizado || o.creado || 0;
    if (!actual) añadidos++;
    if (!actual || fx(x) > fx(actual)) porBL.set(k, x);
  }
  d.extractos = [...porBL.values()].sort((a, b) => (b.actualizado || b.creado || 0) - (a.actualizado || a.creado || 0));
  // Calendario: viajes guardados y bookings en seguimiento (se suman los que no estén).
  if (Array.isArray(entrada.viajes)) {
    const ks = new Set((d.viajes || []).map((v) => v.key));
    d.viajes = [...(d.viajes || []), ...entrada.viajes.filter((v) => v && v.key && !ks.has(v.key))];
  }
  if (Array.isArray(entrada.bookings)) {
    const clave = (b) => (b.numero ? b.numero : b.bl ? 'BL:' + String(b.bl).toUpperCase() : '');
    const ns = new Set((d.bookings || []).map(clave));
    d.bookings = [...(d.bookings || []), ...entrada.bookings.filter((b) => b && clave(b) && !ns.has(clave(b)))];
  }
  // Saldos iniciales y otras cuentas: se suman los que no estén ya (por id).
  if (Array.isArray(entrada.deudas)) {
    const ids = new Set((d.deudas || []).map((x) => x.id));
    d.deudas = [...(d.deudas || []), ...entrada.deudas.filter((x) => x && x.id && !ids.has(x.id))];
  }
  // Contenedores: se suman los que no estén ya (por id).
  if (Array.isArray(entrada.contenedores)) {
    const ids = new Set((d.contenedores || []).map((c) => c.id));
    d.contenedores = [...(d.contenedores || []), ...entrada.contenedores.filter((c) => c && c.id && !ids.has(c.id))];
  }
  // Pagos: se suman los que no estén ya (por id).
  if (Array.isArray(entrada.pagos)) {
    const ids = new Set((d.pagos || []).map((p) => p.id));
    d.pagos = [...(d.pagos || []), ...entrada.pagos.filter((p) => p && p.id && !ids.has(p.id))];
  }
  escribir(d);
  return { ok: true, añadidos, total: d.extractos.length };
});

// ---------- Ventana ----------
function crearVentana() {
  const win = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: 'Om',
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#f4f6fa',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      plugins: true, // visor de PDF de Chromium (el mismo de Edge/Chrome) para ver el set dentro de Om
    },
  });
  // Enlaces externos, al navegador; nunca dentro de la app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // No se navega fuera de la app; solo se permite recargarla (tras vaciar o recuperar una copia).
  win.webContents.on('will-navigate', (ev, url) => { if (url !== win.webContents.getURL()) ev.preventDefault(); });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

// Fechas, horas y números siempre en español (dd/mm/aaaa), sea cual sea el idioma de Windows.
app.commandLine.appendSwitch('lang', 'es-ES');
app.setAppUserModelId('com.cuetoomnia.om');
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [w] = BrowserWindow.getAllWindows();
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });
  app.whenReady().then(() => { copiasAlArrancar(); crearVentana(); vigilarSeguimiento(); });
  app.on('window-all-closed', () => app.quit());
  // Al cerrar, lo último que quedara por volcar se escribe ya.
  app.on('before-quit', () => { if (tEstado) { clearTimeout(tEstado); tEstado = null; exportarSeguro(); } });
  app.on('will-quit', () => {
    for (const t of temporales) { try { fs.rmSync(t, { recursive: true, force: true }); } catch { /* en uso */ } }
  });
}
