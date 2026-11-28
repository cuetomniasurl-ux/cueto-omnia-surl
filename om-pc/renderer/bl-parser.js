/* Om — lector local de BL (sin IA).
 * Recibe texto de un BL (pegado o sacado de un PDF) y devuelve los campos.
 * Funciona en el navegador (window.OmBL) y en Node (module.exports) para pruebas.
 */
(function (root) {
  'use strict';

  // Orden y nombre de los campos en el extracto (uno por línea).
  const CAMPOS = [
    ['bl', 'BL'],
    ['naviera', 'Naviera'],
    ['buque', 'Buque'],
    ['viaje', 'Viaje'],
    ['embarcador', 'Embarcador'],
    ['consignatario', 'Consignatario'],
    ['notificar', 'Notificar a'],
    ['puertoCarga', 'Puerto de carga'],
    ['puertoDescarga', 'Puerto de descarga'],
    ['lugarEntrega', 'Lugar de entrega'],
    ['contenedores', 'Contenedor(es)'],
    ['precintos', 'Precinto(s)'],
    ['bultos', 'Bultos'],
    ['descripcion', 'Descripción'],
    ['pesoBruto', 'Peso bruto'],
    ['volumen', 'Volumen'],
    ['flete', 'Flete'],
    ['fechaEmbarque', 'Fecha de embarque'],
    ['emision', 'Emisión'],
  ];

  const NAVIERAS = [
    ['MAERSK', /\bMAERSK\b/i], ['MSC', /\bMSC\b|MEDITERRANEAN SHIPPING/i],
    ['CMA CGM', /\bCMA[\s-]?CGM\b/i], ['HAPAG-LLOYD', /HAPAG/i],
    ['COSCO', /\bCOSCO\b/i], ['EVERGREEN', /EVERGREEN/i],
    ['ONE', /OCEAN NETWORK EXPRESS/i], ['ZIM', /\bZIM\b/i],
    ['YANG MING', /YANG\s?MING/i], ['HMM', /\bHMM\b|HYUNDAI MERCHANT/i],
    ['OOCL', /\bOOCL\b/i], ['PIL', /PACIFIC INTERNATIONAL LINES/i],
    ['NIRINT', /NIRINT/i], ['MELFI', /MELFI/i], ['CROWLEY', /CROWLEY/i],
    ['SEABOARD', /SEABOARD/i], ['HAMBURG SÜD', /HAMBURG\s?S[UÜ]D/i],
  ];

  // Etiquetas habituales (inglés / español). Cada una: campo, regex de etiqueta.
  const ETIQUETAS = [
    ['bl', /(?:B\s*\/\s*L|BILL\s+OF\s+LADING|\bBL\b|CONOCIMIENTO(?:\s+DE\s+EMBARQUE)?)\s*(?:NO\.?|NUMBER|N[ºO°]\.?|#|NUM\.?|N[UÚ]MERO)\s*[:.]?/i],
    ['embarcador', /(?:SHIPPER|EXPORTER|EMBARCADOR|EXPORTADOR|REMITENTE)\b[^\n:]*:?/i],
    ['consignatario', /(?:CONSIGNEE|CONSIGNATARIO)\b[^\n:]*:?/i],
    ['notificar', /(?:NOTIFY\s+PARTY|NOTIFY|NOTIFICAR(?:\s+A)?)\b[^\n:]*:?/i],
    ['buque', /(?:OCEAN\s+VESSEL|VESSEL(?:\s+NAME)?|BUQUE|NAVE)\b(?:\s*(?:\/|&|AND)\s*(?:VOY(?:AGE)?|VIAJE)(?:\s*NO\.?)?)?\s*[:.]?/i],
    ['viaje', /(?:VOYAGE\s*(?:NO\.?|NUMBER)?|VOY\.?\s*(?:NO\.?)?|VIAJE)\s*[:.]?/i],
    ['puertoCarga', /(?:PORT\s+OF\s+LOADING|POL|PUERTO\s+DE\s+(?:CARGA|EMBARQUE))\s*[:.]?/i],
    ['puertoDescarga', /(?:PORT\s+OF\s+DISCHARGE|POD|PUERTO\s+DE\s+(?:DESCARGA|DESTINO))\s*[:.]?/i],
    ['lugarEntrega', /(?:PLACE\s+OF\s+DELIVERY|FINAL\s+DESTINATION|LUGAR\s+DE\s+ENTREGA)\s*[:.]?/i],
    ['descripcion', /(?:DESCRIPTION\s+OF\s+(?:GOODS|PACKAGES\s+AND\s+GOODS)|DESCRIPCI[OÓ]N(?:\s+DE\s+LA\s+MERCANC[IÍ]A)?|SAID\s+TO\s+CONTAIN|STC)\s*[:.]?/i],
    ['fechaEmbarque', /(?:SHIPPED\s+ON\s+BOARD(?:\s+DATE)?|ON\s+BOARD\s+DATE|LADEN\s+ON\s+BOARD|FECHA\s+DE\s+EMBARQUE)\s*[:.]?/i],
    ['emision', /(?:PLACE\s+AND\s+DATE\s+OF\s+ISSUE|DATE\s+OF\s+ISSUE|LUGAR\s+Y\s+FECHA\s+DE\s+EMISI[OÓ]N|FECHA\s+DE\s+EMISI[OÓ]N)\s*[:.]?/i],
  ];

  // Campos que suelen ocupar varias líneas (dirección de empresa, etc.).
  const MULTILINEA = { embarcador: 4, consignatario: 4, notificar: 4, descripcion: 3 };

  const RE_CONTENEDOR = /\b([A-Z]{3}[UJZ])\s?-?(\d{6})\s?-?(\d)\b/g;
  const RE_TIPO = /\b(20|40|45)\s?'?\s?(GP|DV|DC|HC|HQ|RF|RH|OT|FR|ST)\b/gi;

  function limpiar(s) {
    return String(s || '').replace(/\s+/g, ' ').replace(/^[\s:.\-#]+|[\s:,\-]+$/g, '').trim();
  }

  // Líneas que nunca son continuación de un bloque de texto.
  const RE_CORTE = /^(?:GROSS|NET\s+WEIGHT|WEIGHT|MEASUREMENT|FREIGHT|FLETE|PESO|SHIPPED|TOTAL|CONTAINER|CONTENEDOR|SEAL|PRECINTO|\d[\d.,]*\s*(?:KGS?|CBM|M3)\b)/i;

  function esLineaEtiqueta(linea) {
    if (RE_CORTE.test(linea)) return true;
    return ETIQUETAS.some(([, re]) => {
      const m = linea.match(re);
      return m && m.index < 3;
    });
  }

  // Busca la etiqueta y devuelve su valor: en la misma línea o en las siguientes.
  // Respeta columnas: si la etiqueta está en la 2.ª columna de su fila
  // (separadas por 3+ espacios), toma la 2.ª columna de las filas de abajo.
  function buscarEtiqueta(lineas, campo, re) {
    for (let i = 0; i < lineas.length; i++) {
      const lin = lineas[i].trimStart();
      const m = lin.match(re);
      if (!m) continue;
      const col = (lin.slice(0, m.index).match(/ {3,}/g) || []).length;
      const ncols = lin.split(/ {3,}/).length;
      // La etiqueta termina donde empiece otra columna (3+ espacios), si la hay.
      const hueco = m[0].search(/ {3,}/);
      const fin = m.index + (hueco > 0 ? hueco : m[0].length);
      const resto = limpiar(lin.slice(fin).split(/ {3,}/)[0]);
      const max = MULTILINEA[campo] || 1;
      const partes = [];
      if (resto) partes.push(resto);
      for (let j = i + 1; j < lineas.length && partes.length < max; j++) {
        const sig = lineas[j].trim();
        if (!sig) { if (partes.length) break; continue; }
        const segs = sig.split(/ {3,}/);
        let trozo;
        if (segs.length === ncols || segs.length > col) trozo = segs[col];
        else if (col === 0) trozo = segs[0];
        else break;
        if (!trozo || esLineaEtiqueta(trozo)) break;
        if (max === 1 && partes.length) break;
        partes.push(limpiar(trozo));
      }
      const valor = partes.join(', ');
      if (valor) return valor;
    }
    return '';
  }

  // Dígito de control ISO 6346 de un contenedor (ej. MSKU1234565).
  function digitoControl(cod) {
    const valores = {};
    let v = 10;
    for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      if (v % 11 === 0) v++;
      valores[c] = v++;
    }
    let suma = 0;
    for (let i = 0; i < 10; i++) {
      const c = cod[i];
      const n = /\d/.test(c) ? Number(c) : valores[c];
      suma += n * Math.pow(2, i);
    }
    return (suma % 11) % 10;
  }

  function contenedorValido(cod) {
    return /^[A-Z]{4}\d{7}$/.test(cod) && digitoControl(cod) === Number(cod[10]);
  }

  function unicos(arr) { return [...new Set(arr.filter(Boolean))]; }

  function numero(texto, unidades) {
    const re = new RegExp('(?<![\\w.,])(\\d{1,3}(?:[., ]\\d{3})*(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?)\\s*(' + unidades + ')\\b', 'i');
    const m = texto.match(re);
    return m ? (m[1].replace(/\s/g, '') + ' ' + m[2].toUpperCase()) : '';
  }

  function analizar(texto) {
    const t = String(texto || '').replace(/\r/g, '');
    const lineas = t.split('\n');
    const r = {};
    CAMPOS.forEach(([k]) => { r[k] = ''; });

    ETIQUETAS.forEach(([campo, re]) => {
      if (!r[campo]) r[campo] = buscarEtiqueta(lineas, campo, re);
    });

    // BL: quedarse con el primer token alfanumérico largo.
    if (r.bl) {
      const m = r.bl.match(/[A-Z0-9][A-Z0-9\-\/]{5,}/i);
      r.bl = m ? m[0].toUpperCase() : r.bl;
    }

    // "Buque / Viaje" en la misma línea: "MSC ANNA / 245W".
    if (r.buque && !r.viaje && /\s\/\s|\sV\.?\s?\d/.test(r.buque)) {
      const p = r.buque.split(/\s\/\s|\sV\.?\s?(?=\d)/);
      r.buque = limpiar(p[0]);
      r.viaje = limpiar(p.slice(1).join(' '));
    }
    if (r.viaje) r.viaje = r.viaje.split(/\s{2,}|,/)[0].trim();

    const naviera = NAVIERAS.find(([, re]) => re.test(t));
    if (naviera) r.naviera = naviera[0];

    const conts = [];
    let m;
    RE_CONTENEDOR.lastIndex = 0;
    while ((m = RE_CONTENEDOR.exec(t))) conts.push(m[1] + m[2] + m[3]);
    const tipos = unicos((t.match(RE_TIPO) || []).map((x) => x.replace(/[\s']/g, '').toUpperCase()));
    const contUnicos = unicos(conts)
      .filter((c) => c !== r.bl)
      .map((c) => (contenedorValido(c) ? c : c + ' ⚠ revisar dígito'));
    if (contUnicos.length) {
      r.contenedores = contUnicos.join(', ') + (tipos.length ? ' (' + tipos.join(', ') + ')' : '');
    }

    const precintos = [];
    const reSeal = /(?:SEAL|PRECINTO|SELLO)S?\s*(?:NO\.?|N[ºO°]\.?|#)?\s*[:.]?\s*([A-Z0-9]{5,})/gi;
    while ((m = reSeal.exec(t))) precintos.push(m[1].toUpperCase());
    r.precintos = unicos(precintos).join(', ');

    r.bultos = numero(t, 'PACKAGES|PKGS?|CARTONS|CTNS?|PALLETS|PLTS?|BULTOS|BAGS|SACOS|CAJAS|BOXES|ROLLS|DRUMS|UNITS|PCS');
    r.pesoBruto = numero(t, 'KGS?|KILOS|KILOGRAMS|LBS');
    r.volumen = numero(t, 'CBM|M3|M³|CUBIC METERS');

    if (/FREIGHT\s+PREPAID|FLETE\s+PAGADO|\bPREPAID\b/i.test(t)) r.flete = 'PREPAID';
    else if (/FREIGHT\s+COLLECT|FLETE\s+(?:POR\s+COBRAR|A\s+PAGAR)|\bCOLLECT\b/i.test(t)) r.flete = 'COLLECT';

    return r;
  }

  // Un documento puede traer varios BL: se parte por cada número distinto.
  function analizarVarios(texto) {
    const t = String(texto || '').replace(/\r/g, '');
    const reBL = new RegExp(ETIQUETAS[0][1].source + '\\s*([A-Z0-9][A-Z0-9\\-\\/]{5,})', 'gi');
    const cortes = [];
    const vistos = new Set();
    let m;
    while ((m = reBL.exec(t))) {
      const num = m[1].toUpperCase();
      if (vistos.has(num)) continue;
      vistos.add(num);
      cortes.push(m.index);
    }
    if (cortes.length <= 1) return [analizar(t)];
    // Cada bloque va del principio de su línea hasta el siguiente BL.
    const inicios = cortes.map((c, i) => (i === 0 ? 0 : t.lastIndexOf('\n', c) + 1));
    return inicios.map((ini, i) => analizar(t.slice(ini, inicios[i + 1])));
  }

  function formatear(datos, opciones) {
    const op = Object.assign({ separador: '━━━━━━━━━━━━━━━━━━━━', ocultarVacios: true }, opciones);
    const lineas = [];
    CAMPOS.forEach(([k, etiqueta]) => {
      const v = (datos[k] || '').trim();
      if (!v && op.ocultarVacios) return;
      lineas.push(etiqueta + ': ' + (v || '—'));
    });
    return [op.separador, ...lineas, op.separador].join('\n');
  }

  function formatearVarios(lista, opciones) {
    return lista.map((d) => formatear(d, opciones)).join('\n\n');
  }

  function pareceBL(texto) {
    const t = String(texto || '');
    return ETIQUETAS[0][1].test(t) || (/SHIPPER|CONSIGNEE|EMBARCADOR|CONSIGNATARIO/i.test(t) && new RegExp(RE_CONTENEDOR.source).test(t));
  }

  const api = { contenedorValido, CAMPOS, analizar, analizarVarios, formatear, formatearVarios, pareceBL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OmBL = api;
})(typeof window !== 'undefined' ? window : globalThis);
