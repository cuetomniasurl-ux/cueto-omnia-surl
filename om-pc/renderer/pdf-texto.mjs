// Saca el texto de un PDF respetando las líneas, para que el lector de BL encuentre las etiquetas.
import * as pdfjs from '../node_modules/pdfjs-dist/build/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../node_modules/pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;

async function textoDePDF(buffer) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const paginas = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n);
    const { items } = await pagina.getTextContent();
    // Agrupa por altura (y) con tolerancia; dentro de la línea, ordena por x.
    const filas = [];
    for (const it of items) {
      if (!it.str || !it.str.trim()) continue;
      const x = it.transform[4];
      const y = it.transform[5];
      let fila = filas.find((f) => Math.abs(f.y - y) < 3);
      if (!fila) { fila = { y, partes: [] }; filas.push(fila); }
      fila.partes.push({ x, s: it.str });
    }
    filas.sort((a, b) => b.y - a.y);
    paginas.push(filas.map((f) => {
      const partes = f.partes.sort((a, b) => a.x - b.x);
      // Un hueco grande entre trozos suele ser otra columna del BL: se marca con tres espacios.
      return partes.map((p, i) => (i && p.x - partes[i - 1].x > 180 ? '   ' : (i ? ' ' : '')) + p.s).join('');
    }).join('\n'));
  }
  return paginas.join('\n\f\n');
}

window.OmPDF = { textoDePDF };
