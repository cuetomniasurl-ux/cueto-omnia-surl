// Saca el texto de un PDF respetando las líneas, para que el lector de BL encuentre las etiquetas.
import * as pdfjs from '../node_modules/pdfjs-dist/build/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../node_modules/pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;

async function textoDePDF(buffer) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const paginas = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n);
    const { items } = await pagina.getTextContent();
    // Texto maquetado: cada trozo en su columna, para que el lector sepa qué dato va bajo qué etiqueta.
    paginas.push(window.OmMaquetar.maquetar(items));
  }
  return paginas.join('\n\f\n');
}

window.OmPDF = { textoDePDF };
