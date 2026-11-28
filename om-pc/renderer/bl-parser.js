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

    // Número de booking (no va en el extracto; sirve para enlazar bookings en seguimiento con su set).
    const mb = t.match(/BOOKING\s*(?:NO\.?|N[ºO°]\.?|NUMBER|REF(?:ERENCE)?\.?|#)?\s*[:.]?\s*([A-Z0-9][A-Z0-9\-\/]{4,})/i);
    r.booking = mb ? mb[1].toUpperCase() : '';

    // Sin etiqueta de descripción: muchas veces la mercancía va tras los bultos ("850 CARTONS HOUSEHOLD GOODS").
    if (!r.descripcion) {
      const md = t.match(/\b\d[\d.,]*\s*(?:PACKAGES|PKGS?|CARTONS|CTNS?|PALLETS|PLTS?|BULTOS|BAGS|SACOS|CAJAS|BOXES|ROLLS|DRUMS)\b\s*(?:OF\s+|DE\s+)?([A-Z][A-Z0-9 ,.&()\/-]{3,60})/i);
      if (md && !/SAID TO CONTAIN|GROSS|WEIGHT|PESO|^STC\b/i.test(md[1])) r.descripcion = limpiar(md[1].split(/ {2,}/)[0]);
    }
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

  // ================= SET DOCUMENTAL =================
  // Un set trae BL + factura + packing list + certificados… El BL manda:
  // el extracto sale solo del BL y el resto se coteja contra él.

  const TIPOS_DOC = [
    ['bl', 'BL', /\b(?:BILL\s+OF\s+LADING|SEA\s*WAY\s*BILL|CONOCIMIENTO\s+DE\s+EMBARQUE|B\s*\/\s*L\s+(?:ORIGINAL|COPY|COPIA))\b/i],
    ['factura', 'Factura comercial', /\b(?:COMMERCIAL\s+INVOICE|PROFORMA\s+INVOICE|FACTURA(?:\s+COMERCIAL)?|INVOICE)\b/i],
    ['packing', 'Lista de empaque', /\b(?:PACKING\s+LIST|PACKING\s+SLIP|LISTA\s+DE\s+EMPAQUE|LISTA\s+DE\s+BULTOS|WEIGHT\s+LIST)\b/i],
    ['origen', 'Certificado de origen', /\b(?:CERTIFICATE\s+OF\s+ORIGIN|CERTIFICADO\s+DE\s+ORIGEN|FORM\s+A)\b/i],
    ['seguro', 'Póliza de seguro', /\b(?:INSURANCE\s+(?:POLICY|CERTIFICATE)|P[OÓ]LIZA\s+DE\s+SEGURO|CERTIFICADO\s+DE\s+SEGURO)\b/i],
    ['fito', 'Certificado fitosanitario', /\b(?:PHYTOSANITARY|FITOSANITARIO)\b/i],
    ['sanitario', 'Certificado sanitario', /\b(?:HEALTH\s+CERTIFICATE|SANITARY\s+CERTIFICATE|CERTIFICADO\s+SANITARIO)\b/i],
    ['calidad', 'Certificado de calidad', /\b(?:CERTIFICATE\s+OF\s+(?:QUALITY|ANALYSIS)|CERTIFICADO\s+DE\s+(?:CALIDAD|AN[AÁ]LISIS))\b/i],
    ['aviso', 'Aviso de llegada', /\b(?:ARRIVAL\s+NOTICE|AVISO\s+DE\s+LLEGADA)\b/i],
    ['telex', 'Telex release', /\bTELEX\s+RELEASE\b/i],
  ];
  const NOMBRE_DOC = Object.fromEntries(TIPOS_DOC.map(([k, n]) => [k, n]));

  // Tipo de un trozo: se mira el título (primeras líneas). En el BL las
  // palabras "invoice" o "packing" pueden aparecer en el cuerpo, por eso solo arriba.
  function tipoDe(trozo) {
    const cabeza = trozo.split('\n').filter((l) => l.trim()).slice(0, 8).join('\n');
    let mejor = null;
    for (const [k, , re] of TIPOS_DOC) {
      const m = cabeza.match(re);
      if (m && (!mejor || m.index < mejor.i)) mejor = { k, i: m.index };
    }
    return mejor ? mejor.k : null;
  }

  // Parte el texto en páginas (\f, de los PDF) o, si no hay, en líneas que son título de documento.
  function trozos(t) {
    if (t.includes('\f')) return t.split('\f').filter((x) => x.trim());
    const lineas = t.split('\n');
    const cortes = [0];
    lineas.forEach((l, i) => {
      const lt = l.trim();
      if (i && lt && lt.length < 60 && TIPOS_DOC.some(([, , re]) => {
        const m = lt.match(re);
        if (!m || m.index > 2) return false;
        // Es título si no sigue un número de campo ("INVOICE NO: 123" es un dato, no un título).
        const resto = lt.slice(m.index + m[0].length).trim();
        return resto.length <= 25 && !/^(?:NO\b|N[ºO°]|#|NUMBER|NUM|:)/i.test(resto);
      })) cortes.push(i);
    });
    return cortes.map((c, i) => lineas.slice(c, cortes[i + 1]).join('\n')).filter((x) => x.trim());
  }

  function aNumero(s) {
    if (!s) return null;
    let n = String(s).replace(/[^\d.,]/g, '');
    if (!n) return null;
    const ult = Math.max(n.lastIndexOf('.'), n.lastIndexOf(','));
    if (n.includes('.') && n.includes(',')) {
      n = n.slice(0, ult).replace(/[.,]/g, '') + '.' + n.slice(ult + 1);
    } else if (ult >= 0 && n.length - ult - 1 === 3) {
      n = n.replace(/[.,]/g, ''); // 24,500 o 24.500 = miles
    } else {
      n = n.replace(',', '.');
    }
    const v = parseFloat(n);
    return Number.isFinite(v) ? v : null;
  }

  function contenedoresDe(texto) {
    const out = new Set();
    const re = new RegExp(RE_CONTENEDOR.source, 'g');
    let m;
    while ((m = re.exec(texto))) out.add(m[1] + m[2] + m[3]);
    return out;
  }

  function datosDoc(tipo, texto) {
    const d = {
      contenedores: contenedoresDe(texto),
      peso: aNumero((texto.match(/(?:GROSS\s+WEIGHT|G\.?\s?W\.?|PESO\s+BRUTO)[^\d\n]{0,25}(\d[\d.,]*)/i) || [])[1]) ??
        aNumero(numero(texto, 'KGS?|KILOS|KILOGRAMS')),
      bultos: aNumero(numero(texto, 'PACKAGES|PKGS?|CARTONS|CTNS?|PALLETS|PLTS?|BULTOS|BAGS|SACOS|CAJAS|BOXES|ROLLS|DRUMS')),
      bl: '',
    };
    const mbl = texto.match(new RegExp(ETIQUETAS[0][1].source + '\\s*([A-Z0-9][A-Z0-9\\-\\/]{5,})', 'i'));
    if (mbl) d.bl = mbl[1].toUpperCase();
    if (tipo === 'factura') {
      const num = texto.match(/(?:INVOICE|FACTURA)\s*(?:NO\.?|N[ºO°]\.?|NUMBER|#)\s*[:.]?\s*([A-Z0-9][A-Z0-9\-\/]{2,})/i);
      if (num) d.numero = num[1].toUpperCase();
      // Total de la factura: entre las líneas "TOTAL…", la que trae moneda; si ninguna, la última.
      const reTot = /(?:TOTAL\s+(?:AMOUNT|VALUE|INVOICE\s+VALUE|CFR|CIF|FOB|CPT|CIP)?|IMPORTE\s+TOTAL|VALOR\s+TOTAL|GRAND\s+TOTAL)([^\d\n]{0,30}?)(USD|EUR|US\$|\$|€)?\s*(\d[\d.,]*)/gi;
      const totales = [];
      let mt;
      while ((mt = reTot.exec(texto))) totales.push(mt);
      const tot = totales.filter((x) => x[2]).pop() || totales.pop();
      if (tot) {
        const moneda = !tot[2] ? '' : /EUR|€/i.test(tot[2]) ? 'EUR' : 'USD';
        d.total = (moneda ? moneda + ' ' : '') + tot[3];
        d.totalValor = aNumero(tot[3]);
        d.moneda = moneda;
      }
      // Incoterm: el de la línea del total manda; si no, el primero del documento.
      const reInc = /\b(EXW|FCA|FAS|FOB|CFR|CNF|C&F|CIF|CPT|CIP|DAP|DPU|DDP)\b/i;
      const inc = (tot && tot[0].match(reInc)) || (tot && tot[1].match(reInc)) || texto.match(reInc);
      if (inc) d.incoterm = inc[1].toUpperCase().replace(/^(CNF|C&F)$/, 'CFR');
    }
    return d;
  }

  const fmtNum = (n) => new Intl.NumberFormat('es-ES', { useGrouping: 'always', maximumFractionDigits: 3 }).format(n);

  function cotejar(bl, docs) {
    const notas = [];
    const ref = 'BL ' + (bl.bl || 's/n');
    const contBL = contenedoresDe(bl.contenedores || '');
    const pesoBL = aNumero(bl.pesoBruto);
    const bultosBL = aNumero(bl.bultos);
    docs.forEach((doc) => {
      if (doc.tipo === 'bl') return;
      const nombre = doc.nombre + (doc.datos.numero ? ' ' + doc.datos.numero : '');
      const d = doc.datos;
      if (d.bl && bl.bl && d.bl !== bl.bl) notas.push(['mal', nombre + ' cita el BL ' + d.bl + '; el ' + ref + ' manda.']);
      if (contBL.size && d.contenedores.size) {
        const faltan = [...contBL].filter((c) => !d.contenedores.has(c));
        const sobran = [...d.contenedores].filter((c) => !contBL.has(c));
        if (faltan.length) notas.push(['mal', nombre + ': no aparece ' + faltan.join(', ') + ' (sí está en el ' + ref + ').']);
        if (sobran.length) notas.push(['mal', nombre + ': trae ' + sobran.join(', ') + ', que no está en el ' + ref + '.']);
        if (!faltan.length && !sobran.length) notas.push(['ok', nombre + ': contenedores cuadran.']);
      }
      if (pesoBL && d.peso && (doc.tipo === 'packing' || doc.tipo === 'factura')) {
        const dif = Math.abs(d.peso - pesoBL) / pesoBL;
        if (dif > 0.005) notas.push(['mal', nombre + ': peso bruto ' + fmtNum(d.peso) + ' kg; el ' + ref + ' dice ' + bl.pesoBruto + '.']);
        else notas.push(['ok', nombre + ': peso bruto cuadra.']);
      }
      if (bultosBL && d.bultos && (doc.tipo === 'packing' || doc.tipo === 'factura')) {
        if (d.bultos !== bultosBL) notas.push(['mal', nombre + ': ' + fmtNum(d.bultos) + ' bultos; el ' + ref + ' dice ' + bl.bultos + '.']);
        else notas.push(['ok', nombre + ': bultos cuadran.']);
      }
    });
    return notas;
  }

  // Resultado: { documentos: [{tipo, nombre, paginas, datos}], bls: [{datos, notas}] }
  function analizarSet(texto) {
    const t = String(texto || '').replace(/\r/g, '');
    const docs = [];
    trozos(t).forEach((trozo) => {
      const tipo = tipoDe(trozo);
      const prev = docs[docs.length - 1];
      // Página sin título = continuación del documento anterior.
      if (prev && (!tipo || (tipo === prev.tipo && tipo !== 'bl'))) { prev.texto += '\n' + trozo; prev.paginas++; return; }
      if (prev && tipo === 'bl' && prev.tipo === 'bl') {
        // Otra página de BL: mismo BL si no trae número distinto.
        const n = datosDoc('bl', trozo).bl;
        const nPrev = datosDoc('bl', prev.texto).bl;
        if (!n || n === nPrev) { prev.texto += '\n' + trozo; prev.paginas++; return; }
      }
      docs.push({ tipo: tipo || 'otro', texto: trozo, paginas: 1 });
    });
    // Cabecera suelta antes del primer título (logo, naviera…): va con el documento siguiente.
    if (docs.length > 1 && docs[0].tipo === 'otro') {
      docs[1].texto = docs[0].texto + '\n' + docs[1].texto;
      docs.shift();
    }
    const hayBL = docs.some((d) => d.tipo === 'bl');
    if (!hayBL) {
      // Sin título reconocible: se trata todo como BL (comportamiento de siempre).
      return { documentos: [], bls: analizarVarios(t).map((datos) => ({ datos, notas: [] })) };
    }
    docs.forEach((d) => { d.nombre = NOMBRE_DOC[d.tipo] || 'Otro documento'; d.datos = datosDoc(d.tipo, d.texto); });
    const bls = [];
    docs.filter((d) => d.tipo === 'bl').forEach((d) => analizarVarios(d.texto).forEach((datos) => bls.push(datos)));
    return {
      documentos: docs.map(({ texto, ...resto }) => resto),
      bls: bls.map((datos) => {
        // Cada documento se coteja con el BL que cita; si no cita ninguno, con todos.
        const suyos = docs.filter((d) => d.tipo !== 'bl' && (!d.datos.bl || d.datos.bl === datos.bl || bls.length === 1));
        return { datos, notas: cotejar(datos, suyos) };
      }),
    };
  }

  // Valor CIF de un BL a partir de sus facturas. Solo se da por bueno si las facturas
  // son CIF (o CIP); con FOB/CFR el CIF no se inventa: queda vacío y se avisa.
  function cifDeFacturas(facturas) {
    const conTotal = facturas.filter((f) => f.datos && f.datos.totalValor);
    if (!conTotal.length) return { valor: null, moneda: '', aviso: facturas.length ? 'La factura no trae un total legible.' : 'No hay factura en el set.' };
    const noCif = conTotal.filter((f) => !/^(CIF|CIP)$/.test(f.datos.incoterm || ''));
    if (noCif.length) {
      const inc = [...new Set(noCif.map((f) => f.datos.incoterm || 'sin Incoterm'))].join('/');
      return { valor: null, moneda: conTotal[0].datos.moneda || '', aviso: 'La factura es ' + inc + ', no CIF: pon el valor CIF a mano.' };
    }
    const monedas = [...new Set(conTotal.map((f) => f.datos.moneda || ''))];
    if (monedas.length > 1) return { valor: null, moneda: '', aviso: 'Facturas en monedas distintas (' + monedas.join(', ') + '): pon el CIF a mano.' };
    const valor = Math.round(conTotal.reduce((t, f) => t + f.datos.totalValor, 0) * 100) / 100;
    return { valor, moneda: monedas[0] || 'USD', aviso: '', fuente: conTotal.map((f) => f.datos.numero || 'factura').join(' + ') };
  }

  // Lo que hay que pagar a la importadora: CIF × porcentaje, redondeado al céntimo.
  function comision(valorCif, porcentaje) {
    if (!(valorCif > 0) || !(porcentaje >= 0)) return null;
    return Math.round(valorCif * porcentaje) / 100;
  }

  function formatearCotejo(notas) {
    if (!notas.length) return '';
    return ['Cotejo con el set:', ...notas.map(([k, txt]) => (k === 'ok' ? '✔ ' : '✖ ') + txt)].join('\n');
  }

  // Producto para el nombre del expediente: la descripción del BL, corta.
  function productoCorto(descripcion) {
    const d = String(descripcion || '').replace(/\s+/g, ' ').trim()
      .replace(/^(?:SAID TO CONTAIN|STC)\s*:?\s*/i, '')
      .replace(/^\d[\d.,]*\s*(?:PACKAGES|PKGS?|CARTONS|CTNS?|PALLETS|BULTOS|BAGS|BOXES)\s*(?:OF\s+)?/i, '')
      .split(/,|;|\s-\s/)[0]
      .trim();
    return d.length > 40 ? d.slice(0, 40).replace(/\s+\S*$/, '') : d;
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

  const api = { cifDeFacturas, comision, productoCorto, analizarSet, formatearCotejo, aNumero, contenedorValido, CAMPOS, analizar, analizarVarios, formatear, formatearVarios, pareceBL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OmBL = api;
})(typeof window !== 'undefined' ? window : globalThis);
