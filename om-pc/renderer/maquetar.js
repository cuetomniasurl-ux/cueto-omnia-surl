/* Om — convierte el texto de un PDF en líneas "maquetadas": cada trozo va en la columna de caracteres
 * que le corresponde por su posición en la página (como pdftotext -layout). Así el lector de BL sabe
 * qué dato está debajo de qué etiqueta. Columnas separadas por 2 o más espacios.
 * Funciona en el navegador (window.OmMaquetar) y en Node (pruebas).
 */
(function (root) {
  'use strict';

  function maquetar(items) {
    const trozos = (items || []).filter((it) => it && it.str && it.str.trim())
      .map((it) => ({ s: it.str.replace(/\s+$/, ''), x: it.transform[4], y: it.transform[5], w: it.width || 0 }));
    if (!trozos.length) return '';
    // Ancho medio de un carácter en la página (para pasar de puntos a columnas).
    const anchos = trozos.filter((t) => t.w > 0 && t.s.length >= 3).map((t) => t.w / t.s.length).sort((a, b) => a - b);
    // Se usa un ancho pequeño (percentil 10) para que las etiquetas en letra pequeña no se desborden
    // y empujen las columnas de su fila.
    const cw = anchos.length ? Math.max(anchos[Math.floor(anchos.length * 0.1)], 1.5) : 5;
    const x0 = Math.min(...trozos.map((t) => t.x));
    // Filas por altura (tolerancia de 3 puntos), de arriba abajo.
    const filas = [];
    for (const t of trozos) {
      let f = filas.find((r) => Math.abs(r.y - t.y) < 3);
      if (!f) { f = { y: t.y, ts: [] }; filas.push(f); }
      f.ts.push(t);
    }
    filas.sort((a, b) => b.y - a.y);
    return filas.map((f) => {
      let linea = '';
      let fin = null;
      for (const t of f.ts.sort((a, b) => a.x - b.x)) {
        let objetivo = Math.round((t.x - x0) / cw);
        if (linea.length) {
          const hueco = fin == null ? cw : t.x - fin;
          const sep = hueco > cw * 1.5 ? 2 : hueco > cw * 0.2 ? 1 : 0;
          objetivo = Math.max(objetivo, linea.length + sep);
          if (sep < 2 && objetivo - linea.length >= 2 && hueco <= cw * 1.5) objetivo = linea.length + sep; // palabras de la misma frase
        }
        linea = linea.padEnd(objetivo, ' ') + t.s;
        fin = t.x + (t.w || t.s.length * cw);
      }
      return linea.replace(/\s+$/, '');
    }).join('\n');
  }

  const api = { maquetar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OmMaquetar = api;
})(typeof window !== 'undefined' ? window : globalThis);
