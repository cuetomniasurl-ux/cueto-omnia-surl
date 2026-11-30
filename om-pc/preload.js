'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('om', {
  leer: () => ipcRenderer.invoke('datos:leer'),
  guardar: (parcial) => ipcRenderer.invoke('datos:guardar', parcial),
  guardarTexto: (nombre, texto, tipo) => ipcRenderer.invoke('archivo:guardarTexto', { nombre, texto, tipo }),
  exportarRespaldo: () => ipcRenderer.invoke('respaldo:exportar'),
  importarRespaldo: () => ipcRenderer.invoke('respaldo:importar'),
  respaldoAutomatico: (motivo) => ipcRenderer.invoke('respaldo:automatico', motivo),
  rutaDeArchivo: (archivo) => { try { return webUtils.getPathForFile(archivo) || ''; } catch { return ''; } },
  descomprimir: (ruta) => ipcRenderer.invoke('archivo:descomprimir', ruta),
  elegirCarpetaExpedientes: () => ipcRenderer.invoke('expedientes:elegirCarpeta'),
  guardarExpediente: (datos) => ipcRenderer.invoke('expedientes:guardar', datos),
  compararExpediente: (datos) => ipcRenderer.invoke('expedientes:comparar', datos),
  abrirDocumento: (ruta) => ipcRenderer.invoke('archivo:abrirDocumento', ruta),
  abrirExpediente: (ruta) => ipcRenderer.invoke('expedientes:abrir', ruta),
  guardarComprobante: (datos) => ipcRenderer.invoke('pagos:guardarComprobante', datos),
  abrirComprobante: (ruta) => ipcRenderer.invoke('pagos:abrirComprobante', ruta),
  elegirSeguimiento: () => ipcRenderer.invoke('seguimiento:elegir'),
  leerSeguimiento: () => ipcRenderer.invoke('seguimiento:leer'),
  onSeguimientoCambiado: (cb) => ipcRenderer.on('seguimiento:cambiado', () => cb()),
  exportarEstado: () => ipcRenderer.invoke('estado:exportar'),
  infoEstado: () => ipcRenderer.invoke('estado:info'),
  elegirCarpetaClaude: () => ipcRenderer.invoke('estado:elegirCarpeta'),
  guardarPDF: (datos) => ipcRenderer.invoke('pdf:guardar', datos),
  abrirCarpetaDatos: () => ipcRenderer.invoke('carpeta:datos'),
});
