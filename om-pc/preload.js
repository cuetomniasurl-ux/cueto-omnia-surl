'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('om', {
  leer: () => ipcRenderer.invoke('datos:leer'),
  guardar: (parcial) => ipcRenderer.invoke('datos:guardar', parcial),
  guardarClave: (clave) => ipcRenderer.invoke('clave:guardar', clave),
  guardarTexto: (nombre, texto, tipo) => ipcRenderer.invoke('archivo:guardarTexto', { nombre, texto, tipo }),
  exportarRespaldo: () => ipcRenderer.invoke('respaldo:exportar'),
  importarRespaldo: () => ipcRenderer.invoke('respaldo:importar'),
  rutaDeArchivo: (archivo) => { try { return webUtils.getPathForFile(archivo) || ''; } catch { return ''; } },
  descomprimir: (ruta) => ipcRenderer.invoke('archivo:descomprimir', ruta),
  elegirCarpetaExpedientes: () => ipcRenderer.invoke('expedientes:elegirCarpeta'),
  guardarExpediente: (datos) => ipcRenderer.invoke('expedientes:guardar', datos),
  abrirExpediente: (ruta) => ipcRenderer.invoke('expedientes:abrir', ruta),
  guardarComprobante: (datos) => ipcRenderer.invoke('pagos:guardarComprobante', datos),
  abrirComprobante: (ruta) => ipcRenderer.invoke('pagos:abrirComprobante', ruta),
  abrirCarpetaDatos: () => ipcRenderer.invoke('carpeta:datos'),
  chat: (mensajes) => ipcRenderer.invoke('ia:chat', mensajes),
  cancelarChat: () => ipcRenderer.invoke('ia:cancelar'),
  alRecibirTexto: (fn) => {
    const h = (_e, d) => fn(d);
    ipcRenderer.on('ia:delta', h);
    return () => ipcRenderer.removeListener('ia:delta', h);
  },
});
