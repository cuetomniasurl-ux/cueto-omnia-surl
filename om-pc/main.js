'use strict';
// Om para PC — proceso principal de Electron.
// Guarda todo en el PC de Beatriz (carpeta de datos de la app). Nada sale a internet
// salvo el chat con IA, y solo si se configura una clave de Anthropic.

const { app, BrowserWindow, ipcMain, dialog, safeStorage, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const expediente = require('./expediente.js');
const comprimidos = require('./comprimidos.js');
const os = require('node:os');

// Carpetas temporales de los .rar/.zip abiertos en esta sesión; se borran al cerrar.
const temporales = new Set();

const ARCHIVO = () => path.join(app.getPath('userData'), 'om-datos.json');

const VACIO = {
  ajustes: { separador: '━━━━━━━━━━━━━━━━━━━━', ocultarVacios: true, claveCifrada: '', carpetaExpedientes: '', clientes: [], porcentajeImportadora: 6 },
  extractos: [],
  pagos: [],
  contenedores: [],
  deudas: [],
  chat: [],
};

function leer() {
  try {
    const d = JSON.parse(fs.readFileSync(ARCHIVO(), 'utf8'));
    return { ...VACIO, ...d, ajustes: { ...VACIO.ajustes, ...(d.ajustes || {}) } };
  } catch {
    return structuredClone(VACIO);
  }
}

function escribir(datos) {
  fs.mkdirSync(path.dirname(ARCHIVO()), { recursive: true });
  const tmp = ARCHIVO() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(datos, null, 2), 'utf8');
  fs.renameSync(tmp, ARCHIVO());
}

function claveApi() {
  const { claveCifrada } = leer().ajustes;
  if (!claveCifrada) return '';
  try {
    return safeStorage.decryptString(Buffer.from(claveCifrada, 'base64'));
  } catch {
    return '';
  }
}

// ---------- Datos ----------
ipcMain.handle('datos:leer', () => {
  const d = leer();
  // La clave nunca viaja a la ventana; solo si existe o no.
  return { ...d, ajustes: { ...d.ajustes, claveCifrada: undefined, tieneClave: !!d.ajustes.claveCifrada } };
});

ipcMain.handle('datos:guardar', (_e, parcial) => {
  const d = leer();
  if (parcial.extractos) d.extractos = parcial.extractos;
  if (parcial.chat) d.chat = parcial.chat.slice(-200);
  if (parcial.pagos) d.pagos = parcial.pagos;
  if (parcial.contenedores) d.contenedores = parcial.contenedores;
  if (parcial.deudas) d.deudas = parcial.deudas;
  if (parcial.ajustes) {
    const { claveCifrada, tieneClave, ...resto } = parcial.ajustes;
    d.ajustes = { ...d.ajustes, ...resto };
  }
  escribir(d);
  return true;
});

ipcMain.handle('clave:guardar', (_e, clave) => {
  const d = leer();
  if (!clave) {
    d.ajustes.claveCifrada = '';
  } else {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows no permite cifrar la clave en este equipo.');
    d.ajustes.claveCifrada = safeStorage.encryptString(clave.trim()).toString('base64');
  }
  escribir(d);
  return !!d.ajustes.claveCifrada;
});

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
// Si algún BL ya tiene expediente y no se pidió sustituir, no toca nada y devuelve los conflictos.
ipcMain.handle('expedientes:guardar', async (_e, { items, archivoRuta, textoSet, sustituir }) => {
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
        ? await expediente.sustituir(base, existente, it, (f) => shell.trashItem(f))
        : expediente.crear(base, it);
      const escritos = [];
      if (originales.length) {
        for (const o of originales) {
          let nombre = path.basename(o);
          if (escritos.includes(nombre)) nombre = path.basename(o, path.extname(o)) + ' (' + escritos.length + ')' + path.extname(o);
          fs.copyFileSync(o, path.join(r.ruta, nombre));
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
  d.ajustes = { ...d.ajustes, claveCifrada: '' };
  fs.writeFileSync(r.filePath, JSON.stringify(d, null, 2), 'utf8');
  return true;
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

// ---------- Chat con IA (opcional) ----------
const SISTEMA = `Eres Om, el asistente personal de Beatriz Aguila Cueto (Directora de Importaciones de Onbazar, fundadora de Cueto Omnia SURL, gerente de Gyps Escambray). Trabajas dentro de su aplicación de escritorio.

Estilo: español, directo y fluido, divertido y ocurrente; en temas de trabajo, ocurrente pero serio. Tu rol crítico es permanente: da el veredicto franco primero, sin adornos. Datos escuetos, listos para copiar y pegar.

Importaciones: el BL manda y se cita siempre. Los extractos van por plecas: un bloque por BL, un campo por línea, con este formato exacto:
━━━━━━━━━━━━━━━━━━━━
BL: ...
Naviera: ...
(un campo por línea)
━━━━━━━━━━━━━━━━━━━━
Si un dato no aparece en el documento, no lo inventes: omítelo o márcalo como pendiente.

Si te pasan el set completo (BL, factura comercial, packing list, certificados…), el extracto sale solo del BL. Después coteja el resto contra el BL (contenedores, bultos, peso bruto, número de BL citado, descripción) y lista cada discrepancia así: "✖ Documento: dato que trae; el BL [número] dice [dato]". Lo que cuadre, en una línea con ✔.

En esta aplicación los BL se organizan por cliente, que asigna Beatriz a mano: nunca supongas el cliente a partir del consignatario.

Mensajes de WhatsApp en nombre de Beatriz: empiezan "Buenos días [Nombre]" o "Buenas tardes [Nombre]", sin presentarse.

Límites: en esta aplicación no tienes acceso a portales, WhatsApp, correo ni herramientas operativas. Si te piden algo operativo, dilo claro y orienta a Beatriz a pedírselo al Om agente. Usa texto plano, sin markdown pesado.`;

let controlador = null;

ipcMain.handle('ia:cancelar', () => {
  if (controlador) controlador.abort();
  return true;
});

ipcMain.handle('ia:chat', async (e, mensajes) => {
  const clave = claveApi();
  if (!clave) return { error: 'sin-clave' };
  const Anthropic = require('@anthropic-ai/sdk').default;
  const cliente = new Anthropic({ apiKey: clave });
  controlador = new AbortController();
  try {
    const stream = cliente.beta.messages.stream(
      {
        model: 'claude-opus-5-5',
        max_tokens: 64000,
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: SISTEMA,
        messages: mensajes.map((m) => ({ role: m.rol === 'om' ? 'assistant' : 'user', content: m.texto })),
      },
      { signal: controlador.signal },
    );
    stream.on('text', (delta) => {
      if (!e.sender.isDestroyed()) e.sender.send('ia:delta', delta);
    });
    const final = await stream.finalMessage();
    if (final.stop_reason === 'refusal') return { error: 'rechazo' };
    const texto = final.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return { texto, cortado: final.stop_reason === 'max_tokens' };
  } catch (err) {
    if (controlador.signal.aborted) return { error: 'cancelado' };
    const estado = err && err.status;
    if (estado === 401) return { error: 'La clave de Anthropic no es válida. Revísala en Ajustes.' };
    if (estado === 429) return { error: 'Demasiadas peticiones o sin saldo en Anthropic. Espera un momento o revisa la cuenta.' };
    if (estado >= 500) return { error: 'Anthropic está teniendo problemas ahora mismo. Inténtalo en un rato.' };
    return { error: 'No pude conectar con la IA: ' + (err && err.message ? err.message : 'error desconocido') };
  } finally {
    controlador = null;
  }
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
    },
  });
  // Enlaces externos, al navegador; nunca dentro de la app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (ev) => ev.preventDefault());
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
  app.whenReady().then(crearVentana);
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    for (const t of temporales) { try { fs.rmSync(t, { recursive: true, force: true }); } catch { /* en uso */ } }
  });
}
