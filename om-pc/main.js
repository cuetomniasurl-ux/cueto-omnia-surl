'use strict';
// Om para PC — proceso principal de Electron.
// Guarda todo en el PC de Beatriz (carpeta de datos de la app). Nada sale a internet
// salvo el chat con IA, y solo si se configura una clave de Anthropic.

const { app, BrowserWindow, ipcMain, dialog, safeStorage, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const ARCHIVO = () => path.join(app.getPath('userData'), 'om-datos.json');

const VACIO = {
  ajustes: { separador: '━━━━━━━━━━━━━━━━━━━━', ocultarVacios: true, claveCifrada: '' },
  extractos: [],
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

ipcMain.handle('archivo:guardarTexto', async (e, { nombre, texto }) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showSaveDialog(win, {
    defaultPath: nombre,
    filters: [{ name: 'Texto', extensions: ['txt'] }],
  });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, texto, 'utf8');
  return true;
});

ipcMain.handle('carpeta:datos', () => shell.showItemInFolder(ARCHIVO()));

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

Cada asunto nuevo se clasifica preguntando a qué línea pertenece: Onbazar–Importaciones, Cueto Omnia SURL, Plataforma Gyps Escambray, FARMASI o Escambray - Pixel.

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
}
