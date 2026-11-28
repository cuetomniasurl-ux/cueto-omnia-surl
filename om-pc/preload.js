'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('om', {
  leer: () => ipcRenderer.invoke('datos:leer'),
  guardar: (parcial) => ipcRenderer.invoke('datos:guardar', parcial),
  guardarClave: (clave) => ipcRenderer.invoke('clave:guardar', clave),
  guardarTexto: (nombre, texto) => ipcRenderer.invoke('archivo:guardarTexto', { nombre, texto }),
  abrirCarpetaDatos: () => ipcRenderer.invoke('carpeta:datos'),
  chat: (mensajes) => ipcRenderer.invoke('ia:chat', mensajes),
  cancelarChat: () => ipcRenderer.invoke('ia:cancelar'),
  alRecibirTexto: (fn) => {
    const h = (_e, d) => fn(d);
    ipcRenderer.on('ia:delta', h);
    return () => ipcRenderer.removeListener('ia:delta', h);
  },
});
