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
    ['pesoNeto', 'Peso neto'],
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
    ['SEABOARD', /SEABOARD/i], ['HAMBURG SÜD', /HAMBURG\s?S[UÜ]D/i], ['PUERTO RIO', /PUERTO RIO MIAMI/i],
  ];

  // Etiquetas habituales (inglés / español). Cada una: campo, regex de etiqueta.
  const ETIQUETAS = [
    ['bl', /(?:B\s*\/\s*L|BILL\s+OF\s+LADING|\bBL\b|CONOCIMIENTO(?:\s+DE\s+EMBARQUE)?)\s*(?:NO\b\.?|NUMBER|N[º°]\.?|#|NUM\b\.?|N[UÚ]MERO)\s*[:.]?/i],
    ['embarcador', /(?:SHIPPER|EXPORTER|EMBARCADOR|EXPORTADOR|REMITENTE)\b[^\n:]*:?/i],
    ['consignatario', /(?:CONSIGNEE|CONSIGNATARIO)\b[^\n:]*:?/i],
    ['notificar', /(?:NOTIFY\s+PARTY|NOTIFY|NOTIFICAR(?:\s+A)?)\b[^\n:]*:?/i],
    ['buque', /(?:OCEAN\s+VESSEL|VESSEL(?:\s+NAME)?|BUQUE|NAVE)\b(?:\s*(?:\/|&|AND)\s*(?:VOY(?:AGE)?|VIAJE)(?:\s*NO\.?)?)?\s*[:.]?/i],
    ['viaje', /(?:VOYAGE\s*(?:NO\.?|NUMBER)?|VOY\.?\s*(?:NO\.?)?|VIAJE)\s*[:.]?/i],
    ['puertoCarga', /(?:PORT\s+OF\s+LOADING|POL|PUERTO\s+DE\s+(?:CARGA|EMBARQUE))\s*[:.]?/i],
    ['puertoDescarga', /(?:PORT\s+OF\s+DISCHARGE|POD|PUERTO\s+DE\s+(?:DESCARGA|DESTINO))\s*[:.]?/i],
    ['lugarEntrega', /(?:PLACE\s+OF\s+DELIVERY|FINAL\s+DESTINATION|LUGAR\s+DE\s+ENTREGA)\s*[:.]?/i],
    ['descripcion', /(?:DESCRIPT?I?ON\s+OF\s+(?:GOODS|PACKAGES\s+AND\s+GOODS|CARGO|COMMODITIES)|DESCRIPCI[OÓ]N(?:\s+DE\s+LA\s+MERCANC[IÍ]A)?|SAID\s+TO\s+CONTAIN|STC)\s*[:.]?/i],
    ['fechaEmbarque', /(?:SHIPPED\s+ON\s+BOARD(?:\s+DATE)?|ON\s+BOARD\s+DATE|LADEN\s+ON\s+BOARD|FECHA\s+DE\s+EMBARQUE)\s*[:.]?/i],
    ['emision', /(?:PLACE\s+AND\s+DATE\s+OF\s+ISSUE|DATE\s+OF\s+ISSUE|LUGAR\s+Y\s+FECHA\s+DE\s+EMISI[OÓ]N|FECHA\s+DE\s+EMISI[OÓ]N)\s*[:.]?/i],
  ];

  // Campos que suelen ocupar varias líneas (dirección de empresa, etc.).
  const MULTILINEA = { embarcador: 4, consignatario: 4, notificar: 4, descripcion: 5 };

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

  // Trozos de una línea separados por 2 o más espacios (columnas del documento), con su posición.
  function segmentos(linea) {
    const out = [];
    const re = /\S+(?: \S+)*/g;
    let m;
    while ((m = re.exec(linea))) out.push({ ini: m.index, fin: m.index + m[0].length, txt: m[0] });
    return out;
  }

  // Traducciones al español que algunos BL bilingües ponen bajo la etiqueta (no son datos).
  const TRADUCCION = /^(?:CONTENIDO SEGUN EMBARCADOR|MARCAS Y NUMEROS|LBS\/LIBRA\/KILOS|MEDIDAS|PESO BRUTO|DESCRIPCION DE LA MERCANCIA|PARTICULARS FURNISHED BY SHIPPER)$/i;
  const RUIDO = /^[*\s=_.\-]+$|^\*.*\*$/;

  // Valor de un campo: lo que sigue a la etiqueta en su mismo trozo o, si no hay, lo que está
  // debajo en SU columna (la del trozo de la etiqueta, hasta la siguiente etiqueta de esa fila).
  function buscarEtiqueta(lineas, campo, re, valido) {
    const max = MULTILINEA[campo] || 1;
    for (let i = 0; i < lineas.length; i++) {
      const linea = lineas[i];
      const m = linea.match(re);
      if (!m) continue;
      const segs = segmentos(linea);
      const seg = segs.find((x) => m.index >= x.ini && m.index < x.fin) || { ini: m.index, fin: linea.length };
      const sig = segs.find((x) => x.ini > seg.ini);
      const hastaCol = sig ? sig.ini : Infinity;
      let resto = linea.slice(Math.min(m.index + m[0].length, seg.fin), seg.fin);
      if (/^\s*\//.test(resto)) resto = ''; // "/ PUERTO DE CARGA": traducción de la etiqueta
      resto = limpiar(resto);
      const partes = [];
      if (resto && (!valido || valido(resto))) partes.push(resto);
      let saltos = 0;
      let huecos = 0;
      for (let j = i + 1; j < lineas.length && partes.length < max; j++) {
        const lj = lineas[j];
        if (!lj.trim()) { if (partes.length) break; if (++saltos > 3) break; continue; }
        // Cada trozo de abajo pertenece a la etiqueta de la fila con la que más se solapa
        // (o, si no se solapa con ninguna, a la más cercana por la izquierda).
        const duenio = (x) => {
          let mejor = null;
          let solape = 0;
          for (const e of segs) {
            const o = Math.min(x.fin, e.fin) - Math.max(x.ini, e.ini);
            if (o > solape) { solape = o; mejor = e; }
          }
          if (mejor) return mejor;
          const izq = segs.filter((e) => e.ini <= x.ini + 2);
          return izq.length ? izq[izq.length - 1] : segs[0];
        };
        const enCol = segmentos(lj).filter((x) => duenio(x) === seg);
        const trozo = enCol.length ? enCol.map((x) => x.txt).join(' ') : '';
        if (!trozo || RUIDO.test(trozo) || TRADUCCION.test(trozo.trim())) {
          // En campos de varias líneas se admiten un par de líneas sin nada en la columna.
          if (partes.length && max > 1 && ++huecos <= 2) continue;
          if (partes.length) break;
          if (++saltos > 3) break;
          continue;
        }
        if (esLineaEtiqueta(trozo)) break;
        if (valido && !valido(limpiar(trozo))) { if (++saltos > 3) break; continue; }
        partes.push(limpiar(trozo));
      }
      if (partes.length) return partes;
    }
    return [];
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

  // Pesos partidos por el PDF con espacios sueltos ("2 9 1 45.76 Kg", "26 .205,000 KGS", "7 8.525 ,000 KGS"):
  // se juntan si el resultado es un número bien formado con decimales o miles.
  // (Las columnas van separadas por 2 o más espacios; dentro de un número solo hay uno.)
  function juntarPesos(texto) {
    return String(texto).replace(/(?<![\w.,])\d[\d.,]*(?: [\d.,]+)+(?=\s*(?:KGS?|KILOS|KILOGRAMS|K|LBS?|L)\b)/gi, (m) => {
      const j = m.replace(/ /g, '');
      if (!/[.,]/.test(j) || m.split(' ').slice(1).some((p) => p.length > 9)) return m;
      return /^\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,3})?$|^\d+[.,]\d{1,3}$/.test(j) ? j : m;
    });
  }

  function numero(texto, unidades) {
    const re = new RegExp('(?<![\\w.,])(\\d{1,3}(?:[., ]\\d{3})*(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?)\\s*(' + unidades + ')\\b', 'i');
    const m = texto.match(re);
    return m ? (m[1].replace(/\s/g, '') + ' ' + m[2].toUpperCase()) : '';
  }

  // Peso neto escrito en el documento ("NET WEIGHT 58000L", "PESO NETO: 26,308.80 KG").
  function pesoNetoDe(t) {
    const m = String(t).match(/(?:N\s?E\s?T\s+W\s?E\s?I\s?G\s?H\s?T|PESO\s+NETO|\bN\.\s?W\.)[^\d\n]{0,15}?(\d[\d.,]*)\s*(KGS?|KILOS|K|LBS?|L)?\b/i);
    if (!m) return '';
    const u = !m[2] ? 'KG' : /^L/i.test(m[2]) ? 'LBS' : 'KG';
    return m[1] + ' ' + u;
  }
  // Peso en kilos (las libras se pasan a kilos) para comparar.
  const enKilos = (txt) => {
    const m = String(txt || '').match(/(\d[\d.,]*)\s*(LBS?|KGS?|K)?/i);
    const v = m ? aNumero(m[1]) : null;
    return v == null ? null : m[2] && /^L/i.test(m[2]) ? v * 0.45359237 : v;
  };

  // ---------- Formularios con casillas numeradas: "(3a) BILL OF LADING", "5a. B/L NUMBER", "12. VESSEL" ----------
  // Cada casilla manda sobre lo que hay debajo en su columna, hasta la siguiente casilla de esa columna.
  const RE_NUM_ETQ = /^\(?\d{1,2}[a-z]?[).]\s*[A-Za-z*]/;
  const SUBETIQUETAS = /^(?:VOYAGE|VOY\.?\s*NO|FLAG|FMC\s+No|CHB\s+No|NUMBER$|OF PACKAGES|GROSS WEIGHT|MEASUREMENT|DESCRIPTION OF|MARKS AND NUMBERS)/i;
  // Traducciones y textos de casilla que no son datos.
  const ETIQUETA_SUELTA = /^(?:Nave|Viaje|Bandera|Conocimiento de Embarque|Reserva No\.?|Fecha|Embarcador|Consignado a:?|Agente Embarcador.*|Dirigir Notificaci[oó]n.*|Tambi[eé]n Notificar.*|Puerto de (?:Carga|Descarga|Descargue)|\* ?Lugar de Entrega.*|Lugar de Entrega.*|Carga Recibida en:?|\* Carga Recibida en:?|Muelle|Tipo de movimiento|Originales para Entregarse en|Punto de Conexi[oó]n|Marcas y|N[uú]meros|Bultos|Libras\/Kilos|Medidas|Contenido Seg[uú]n Embarcador|\/ ?PKGS\.? No de Furgones\/?|\/CONTAINER No'S\.? Marcas y|CONSIGNED 'TO ORDER'|\(Name and address.*\)|\(Vessel (?:and air )?only\)|\(Kilos\) \(\d+\)|\(\d+\)|OF PACKAGES \(\d+\)|GOODS Lugar y Pais de Origen|Referencias de Exportaci[oó]n|PARTICULARS FURNISHED BY SHIPPER|Yes|No|\d{7} - \d{2})$/i;

  function camposNumerados(lineas) {
    const filas = lineas.map(segmentos);
    const etiquetas = [];
    filas.forEach((segs, i) => {
      const num = segs.filter((x) => RE_NUM_ETQ.test(x.txt));
      const sub = segs.filter((x) => SUBETIQUETAS.test(x.txt));
      // Fila de casillas: con alguna numerada, o una cabecera de tabla ("MARKS…  DESCRIPTION OF…  GROSS WEIGHT").
      if (!num.length && sub.length < 2) return;
      const labs = segs.filter((x) => RE_NUM_ETQ.test(x.txt) || SUBETIQUETAS.test(x.txt));
      // Columna de cada casilla: desde donde acaba la anterior hasta donde empieza la siguiente.
      labs.forEach((l, k) => etiquetas.push({ fila: i, ini: l.ini, colIni: k ? labs[k - 1].fin + 1 : l.ini, finCol: k + 1 < labs.length ? labs[k + 1].ini : Infinity, txt: l.txt }));
    });
    if (etiquetas.filter((e) => RE_NUM_ETQ.test(e.txt)).length < 6) return null;
    const esEtiqueta = (i, x) => etiquetas.some((e) => e.fila === i && e.ini === x.ini);
    const valores = (e, max) => {
      const out = [];
      for (let j = e.fila + 1; j < filas.length && out.length < max; j++) {
        // Otra casilla que tapa el comienzo de esta columna: se acabó.
        if (etiquetas.some((o) => o.fila === j && o.ini <= e.ini + 3 && o.finCol > e.ini)) break;
        for (const x of filas[j]) {
          if (x.ini < e.colIni - 6 || x.ini >= e.finCol || esEtiqueta(j, x)) continue;
          const v = limpiar(x.txt);
          if (!v || ETIQUETA_SUELTA.test(v) || RUIDO.test(v)) continue;
          out.push(v);
        }
      }
      return out;
    };
    const MAPA = [
      ['bl', /B\s*\/\s*L\s*(?:NUMBER|NO)|^\(?\d+[a-z]?[).]\s*BILL OF LADING/i, 1],
      ['booking', /BOOKING/i, 1],
      ['embarcador', /SHIPPER|EXPORTER/i, 5],
      ['consignatario', /CONSIGNEE/i, 5],
      ['notificar', /^\(?\d+[a-z]?[).]\s*NOTIFY PARTY/i, 5],
      ['buque', /\bVESSEL\b(?!.*AIR)(?!.*ONLY)/i, 1],
      ['viaje', /^VOYAGE|\bVOYAGE\b/i, 1],
      ['puertoCarga', /PORT OF LOADING/i, 1],
      ['puertoDescarga', /PORT OF DISCHARGE/i, 1],
      ['lugarEntrega', /PLACE OF DELIVERY/i, 1],
      ['descripcion', /DESCRIPT?I?ON OF (?:CARGO|COMMODITIES|GOODS)/i, 30],
      ['peso', /^\(?\d+[a-z]?[).]?\s*(?:GROSS\s+)?WEIGHT|^GROSS WEIGHT/i, 30],
      ['fecha', /^\(?\d+[a-z]?[).]\s*DATE\b/i, 1],
    ];
    const r = {};
    for (const [campo, re, max] of MAPA) {
      const e = etiquetas.find((x) => re.test(x.txt) && !(campo === 'buque' && /FOREIGN|UNLOADING/i.test(x.txt)) &&
        !(['embarcador', 'consignatario', 'booking'].includes(campo) && /\bREF\b/i.test(x.txt)));
      if (e) r[campo] = valores(e, max);
    }
    return r;
  }

  // Números con espacios metidos por el PDF ("2 9 1 45.76", "7 8.525 ,000") se juntan.
  // Une cifras partidas por espacios ("26 808.80" → "26808.80"), sin saltar de línea.
  const juntarCifras = (s) => String(s).replace(/(\d)[ \t]+(?=[\d.,])/g, '$1').replace(/([.,])[ \t]+(?=\d)/g, '$1');
  const UNIDAD_BULTO = 'PACKAGES|PACKAGE|PKGS?|CARTONS?|CTNS?|CASES?(?:\s*\(S\))?|CAS|CS|PALLETS?|PLTS?|BULTOS|BAGS?|SACKS?|SACOS|CAJAS|BOX(?:ES)?|BXS|BALES?|BUNDLES?|ROLLS?|DRUMS?|UNITS?|PCS|PIECES';
  const normalUnidad = (u) => { const x = u.toUpperCase().replace(/\s*\(S\)/, ''); return /^CAS(E)?$|^CASES$/.test(x) ? 'CASES' : x; };
  const kg = (v) => v.toFixed(2) + ' KG';

  // Totales del BL: si trae "TOTAL…", manda; si hay varios contenedores, se suman sus cifras.
  function totales(t, nCont) {
    const tj = juntarCifras(t);
    const r = {};
    const totB = tj.match(new RegExp('TOTAL(?:\\s+NUMBER)?(?:\\s+(?:NO\\.?\\s+)?OF)?[^\\d\\n]{0,20}(\\d[\\d.,]*)\\s*(' + UNIDAD_BULTO + ')\\b', 'i'));
    if (totB) r.bultos = aNumero(totB[1]) + ' ' + normalUnidad(totB[2]);
    else {
      const re = new RegExp('(?<![\\w.,])(\\d[\\d,.]*)\\s*(' + UNIDAD_BULTO + ')\\b', 'gi');
      // Una cifra de bultos por línea (si una línea repite la misma cifra, cuenta una vez).
      const vistas = new Set();
      const todos = [...tj.matchAll(re)].filter((m) => {
        const linea = tj.lastIndexOf('\n', m.index);
        const k = linea + '|' + m[1];
        if (vistas.has(k)) return false;
        vistas.add(k);
        return true;
      });
      if (todos.length > 1 && todos.length === nCont) {
        r.bultos = todos.reduce((a, m) => a + aNumero(m[1]), 0) + ' ' + normalUnidad(todos[0][2]);
      }
    }
    const totP = tj.match(/TOTAL(?:\s+GROSS(?:\s+WEIGHT)?)?\s*:\s*(\d[\d.,]*)\s*(KGS?|KILOS)\b/i);
    if (totP) r.pesoBruto = kg(aNumero(totP[1]));
    else if (nCont > 1) {
      // Peso bruto por contenedor ("26808.80K", "12,500.000 KGS"), sin contar los netos ni la tara.
      const brutos = [...tj.matchAll(/(?<![\w.,])(\d[\d,]*\.\d{1,3})\s*(KGS?|K)(?![A-Z])/gi)]
        .filter((m) => !/(?:NET|NETO|TARE|TARA)\b[^\d\n]{0,12}$/i.test(tj.slice(Math.max(0, m.index - 20), m.index)));
      if (brutos.length === nCont) r.pesoBrutoPorCont = { valores: brutos.map((m) => aNumero(m[1])), total: kg(brutos.reduce((a, m) => a + aNumero(m[1]), 0)) };
    }
    const netos = [...tj.matchAll(/N\s?E\s?T\s+W\s?E\s?I\s?G\s?H\s?T\s*:?\s*(\d[\d.,]*)\s*(KGS?|K\b|LBS?|L\b)/gi)];
    if (netos.length > 1 && netos.length === nCont) {
      const total = netos.reduce((a, m) => a + aNumero(m[1]), 0);
      if (netos.every((m) => /^K/i.test(m[2]))) r.pesoNeto = kg(total);
      else if (netos.every((m) => /^L/i.test(m[2]))) r.pesoNeto = total + ' LBS (' + new Intl.NumberFormat('es-ES', { useGrouping: 'always', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(total * 0.45359237) + ' KG)';
    }
    return r;
  }

  // Limpia la descripción: fuera tipos de contenedor, "Case", STC, pesos, cláusulas; sin repetir.
  function limpiarDescripcion(lineasDesc) {
    const fuera = /^(?:\d+\s*(?:FT\.?|')?\s*(?:FT\.?\s*)?(?:HIGH CUBE|HC|DC|DV|GP|RF|RH|REEFER|STANDARD)\b.*|\d+\s*FT\.?|FT\.? HIGH CUBE|HIGH CUBE|CASE|CASES|CAS|REEFER CONTAINER.*|\d+\s*'?\s*REEFER CONTAINER.*|.*S\.L\.W\.C\.?|TEMP:.*|SN:.*|-|\.|FREIGHT (?:PREPAID|COLLECT)|CLAUSES:?|TOTAL WT:.*|ITN.*|HTS:.*|HS CODE.*)$/i;
    const vistos = new Set();
    const out = [];
    const generico = []; // "STC: FOODSTUFF": categoría general, va detrás del producto concreto
    for (let x of lineasDesc) {
      if (/^CLAUSES:?$|^SHIPPER LOAD|^THESE COMMODITIES|^FOR SHIPMENTS|^READ CLAUSE|^DECLARED VALUE|^CARRIER HAS/i.test(x) || x.length > 80) break;
      const esStc = /^(?:STC|S\.T\.C\.?)\b/i.test(x);
      if (/^\d[\d.,\s]*\s*(?:KGS?|LBS?|K|L)$/i.test(juntarCifras(x))) continue;
      x = x.replace(/(?:^|\s+)\d*\s*N\s?E\s?T\s+W\s?E\s?I\s?G\s?H\s?T?\b.*$/i, '')
        .replace(/\s+\d[\d.,]*\s*(?:KGS?|LBS?)$/i, '')
        .replace(/^(?:STC|S\.T\.C\.?)\s*:?\s*/i, '')
        .replace(new RegExp('^\\d[\\d.,]*\\s*(?:' + UNIDAD_BULTO + ')\\b\\s*(?:OF\\s+)?', 'i'), '')
        .trim();
      if (!x || fuera.test(x) || /^[A-Z]{4}\s?\d{6}-?\d/.test(x)) continue;
      const k = x.toUpperCase();
      if (vistos.has(k)) continue;
      vistos.add(k);
      (esStc ? generico : out).push(x);
    }
    return out.concat(generico);
  }

  // BL "borrador" sin etiquetas (p. ej. exportador turco: "SIDRA AHLAM / HMS2603", "3X20DC SAID TO CONTAIN:").
  function plantillaSinEtiquetas(lineas) {
    const iStc = lineas.findIndex((l) => /^\s*\d+\s*X\s*\d{2}\s*'?(?:DC|HC|GP|DV|RF|ST)\s+SAID TO CONTAIN/i.test(l));
    if (iStc < 0) return null;
    const r = {};
    // Buque / viaje y puertos: las dos líneas de arriba.
    let iBv = -1;
    for (let i = iStc - 1; i >= Math.max(0, iStc - 4); i--) if (/\S\s\/\s\S/.test(lineas[i])) { iBv = i; break; }
    if (iBv >= 0) {
      const segs = segmentos(lineas[iBv]);
      const bv = segs[0].txt.split(/\s\/\s/);
      r.buque = limpiar(bv[0]); r.viaje = limpiar(bv[1] || '');
      if (segs[1]) r.puertoCarga = limpiar(segs[1].txt);
      const sig = segmentos(lineas[iBv + 1] || '').map((x) => limpiar(x.txt.replace(/^FINAL PORT\s*:\s*/i, '')));
      if (sig.length) { r.puertoDescarga = sig[0]; r.lugarEntrega = sig[sig.length - 1]; }
    }
    // Bloques de la columna izquierda de arriba: embarcador, consignatario, notificar.
    const izq = [];
    for (let i = 0; i < (iBv >= 0 ? iBv : iStc); i++) {
      const sg = segmentos(lineas[i]).filter((x) => x.ini < 50);
      izq.push(sg.length ? limpiar(sg[0].txt) : '');
    }
    const bloques = [];
    let act = [];
    for (const v of izq) {
      if (!v || v === '/') { if (act.length) { bloques.push(act); act = []; } continue; }
      act.push(v);
    }
    if (act.length) bloques.push(act);
    if (bloques[0]) r.embarcador = bloques[0].slice(0, 5).join(', ');
    const resto = bloques.slice(1).flat();
    const iSame = resto.findIndex((x) => /^SAME AS CONSIGNEE$/i.test(x));
    if (iSame >= 0) { r.consignatario = resto.slice(0, iSame).slice(0, 6).join(', '); r.notificar = 'SAME AS CONSIGNEE'; }
    else if (bloques[1]) r.consignatario = bloques[1].slice(0, 6).join(', ');
    // Descripción: tras la línea de totales, hasta el HS CODE.
    const iTot = lineas.findIndex((l, i) => i > iStc && /TOTAL NUMBER OF/i.test(l));
    if (iTot >= 0) {
      const d = [];
      for (let i = iTot + 1; i < lineas.length && d.length < 3; i++) {
        const v = limpiar(lineas[i]);
        if (!v) continue;
        if (/HS CODE|FCL|SHIPPED ON BOARD|FREIGHT/i.test(v)) break;
        d.push(v);
      }
      r.descripcion = d.join(', ');
    }
    return r;
  }

  function analizar(texto) {
    // "1450 CASE (S)" (Crowley) = 1450 CASES; mismo largo para no mover las columnas.
    const t = quitarMarcas(String(texto || '').replace(/\r/g, '')).replace(/\bCASE\s?\(S\)/gi, (m) => 'CASES'.padEnd(m.length, ' '));
    const lineas = t.split('\n');
    const r = {};
    CAMPOS.forEach(([k]) => { r[k] = ''; });

    // Un número de BL tiene que tener cifras (no vale "MO DAY YEAR" ni otra cabecera).
    // …y letras, o al menos 9 cifras (un "0108668 - 01" es un código de cliente, no un BL).
    const pareceNumeroBL = (v) => /[A-Z0-9][A-Z0-9\-\/]{5,}/i.test(v) && /\d{4,}/.test(v.replace(/\D/g, '')) &&
      (/[A-Z]/i.test(v.replace(/\s+-\s+\d+$/, '')) || /\d{9,}/.test(v.replace(/\D/g, '')));
    const VALIDOS = { bl: pareceNumeroBL };
    const partesDe = {};
    ETIQUETAS.forEach(([campo, re]) => {
      if (r[campo]) return;
      const p = buscarEtiqueta(lineas, campo, re, VALIDOS[campo]);
      partesDe[campo] = p;
      r[campo] = p.join(', ');
    });

    // BL: quedarse con el primer token alfanumérico largo con cifras.
    if (r.bl) {
      const m = r.bl.match(/[A-Z0-9][A-Z0-9\-\/]{5,}/gi);
      const bueno = (m || []).find((x) => /\d{4,}/.test(x) && (/[A-Z]/i.test(x) || /\d{9,}/.test(x)));
      r.bl = bueno ? bueno.toUpperCase() : '';
    }
    // Si no apareció junto a su etiqueta: un número con forma de BL (4-5 letras + 6 o más cifras),
    // que no sea un contenedor válido.
    if (!r.bl) {
      const reNum = /\b([A-Z]{4,5}\d{6,}[A-Z]?|[A-Z]{2,4}\d{2}[A-Z]{2,5}\d{5,}(?:-\d{1,3})?)\b/g;
      let mb;
      while ((mb = reNum.exec(t.toUpperCase()))) {
        if (!/^[A-Z]{3}[UJZ]\d{7}$/.test(mb[1])) { r.bl = mb[1]; break; }
      }
    }

    // Descripción: fuera líneas de contenedor, temperatura o solo bultos; y sin el "NET WEIGHT…" pegado.
    if (partesDe.descripcion && partesDe.descripcion.length) {
      const limpias = partesDe.descripcion
        .filter((x) => !/CONTAINER|S\.?\s?L\.?\s?W\.?\s?C|^SN:|TEMP:|^\d[\d.,]*\s*(?:CASES?|CARTONS|CTNS?|PKGS?|PACKAGES|BULTOS|BOXES|PALLETS)\s*$/i.test(x))
        .map((x) => x.replace(/(?:^|\s+)\d*\s*N\s?E\s?T\s+W\s?E\s?I\s?G\s?H\s?T?\b.*$/i, '').trim())
        .filter(Boolean);
      r.descripcion = limpias.join(', ');
    }
    // Nombres de empresa: fuera una primera línea que sea solo un número de cliente.
    for (const k of ['embarcador', 'consignatario', 'notificar']) {
      if (partesDe[k] && partesDe[k].length > 1 && /^\d{3,8}$/.test(partesDe[k][0])) r[k] = partesDe[k].slice(1).join(', ');
    }

    // "Buque / Viaje" en la misma línea: "MSC ANNA / 245W".
    if (r.buque && !r.viaje && /\s\/\s|\sV\.?\s?\d/.test(r.buque)) {
      const p = r.buque.split(/\s\/\s|\sV\.?\s?(?=\d)/);
      r.buque = limpiar(p[0]);
      r.viaje = limpiar(p.slice(1).join(' '));
    }
    if (r.viaje) r.viaje = r.viaje.split(/\s{2,}|,/)[0].trim();
    // "SEABOARD LEGEND 10" bajo "VESSEL NAME  VOY NO.": el viaje queda pegado al buque.
    if (r.buque && !r.viaje) {
      const mv = r.buque.match(/^(.*\S)\s+((?:V\.?\s?)?\d{1,4}[A-Z]{0,2}|[0-9][0-9A-Z]{3,9})$/);
      if (mv && /\bVOY|VIAJE/i.test(t)) { r.buque = mv[1]; r.viaje = mv[2].replace(/^V\.?\s?/, ''); }
    }

    const naviera = NAVIERAS.find(([, re]) => re.test(t));
    if (naviera) r.naviera = naviera[0];

    const conts = [];
    let m;
    RE_CONTENEDOR.lastIndex = 0;
    while ((m = RE_CONTENEDOR.exec(t))) conts.push(m[1] + m[2] + m[3]);
    // Segunda pasada, más flexible ("ABCU 123 4567", "ABCU-123456/7", "ABCU1234567SEAL…", varios espacios):
    // solo cuenta si el dígito de control cuadra, para no confundir otras referencias con contenedores.
    for (const x of t.toUpperCase().matchAll(/(?<![A-Z])([A-Z]{3}[UJZ])[ \t]{0,3}[-\/.]?[ \t]{0,3}(\d{3})[ \t]?(\d{3})[ \t]{0,3}[-\/.]?[ \t]{0,3}(\d)(?!\d)/g)) {
      const c = x[1] + x[2] + x[3] + x[4];
      if (contenedorValido(c) && !conts.includes(c)) conts.push(c);
    }
    // Tipos de contenedor: solo de las líneas que llevan un contenedor (no de las tarifas de demora).
    const lineasCont = lineas.filter((l) => new RegExp(RE_CONTENEDOR.source).test(l)).join('\n');
    const tipos = unicos((lineasCont.match(RE_TIPO) || []).map((x) => x.replace(/[\s']/g, '').toUpperCase()));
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

    r.bultos = numero(t, 'PACKAGES|PKGS?|CARTONS|CTNS?|CASES|CASE\\s*\\(S\\)|PALLETS|PLTS?|BULTOS|BAGS|SACOS|CAJAS|BOXES|ROLLS|DRUMS|UNITS');
    const tp = juntarPesos(t);
    r.pesoBruto = numero(tp, 'KGS?|KILOS|KILOGRAMS|K').replace(/ K$/, ' KG') || numero(tp, 'LBS');
    r.pesoNeto = pesoNetoDe(tp);
    // En libras, se añade su equivalente en kilos para cotejar de un vistazo.
    if (/LBS$/.test(r.pesoNeto)) r.pesoNeto += ' (' + new Intl.NumberFormat('es-ES', { useGrouping: 'always', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(enKilos(r.pesoNeto)) + ' KG)';

    // Número de booking (no va en el extracto; sirve para enlazar bookings en seguimiento con su set).
    const pb = buscarEtiqueta(lineas, 'booking', /BOOKING\s*(?:NO\.?|N[ºO°]\.?|NUMBER|REF(?:ERENCE)?\.?|#)?\s*[:.]?/i, (v) => /\d{4,}/.test(v));
    const mb = pb.length ? pb[0].match(/[A-Z]{0,4}\s?\d[\d\s]*[A-Z]?/i) : null;
    r.booking = mb ? mb[0].replace(/\s+/g, '').toUpperCase() : '';

    // Sin etiqueta de descripción: muchas veces la mercancía va tras los bultos ("850 CARTONS HOUSEHOLD GOODS").
    if (!r.descripcion) {
      const md = t.match(/\b\d[\d.,]*\s*(?:PACKAGES|PKGS?|CARTONS|CTNS?|PALLETS|PLTS?|BULTOS|BAGS|SACOS|CAJAS|BOXES|ROLLS|DRUMS)\b\s*(?:OF\s+|DE\s+)?([A-Z][A-Z0-9 ,.&()\/-]{3,60})/i);
      if (md && !/SAID TO CONTAIN|GROSS|WEIGHT|PESO|^STC\b/i.test(md[1])) r.descripcion = limpiar(md[1].split(/ {2,}/)[0]);
    }
    r.volumen = numero(t, 'CBM|M3|M³|CUBIC METERS');

    if (/FREIGHT\s+PREPAID|FLETE\s+PAGADO|\bPREPAID\b|F\s?R\s?E\s?I\s?G\s?H\s?T\s+P\s?R\s?E\s?P\s?A\s?I\s?D/i.test(t)) r.flete = 'PREPAID';
    else if (/FREIGHT\s+COLLECT|FLETE\s+(?:POR\s+COBRAR|A\s+PAGAR)|\bCOLLECT\b/i.test(t)) r.flete = 'COLLECT';

    // Formularios de casillas numeradas (Crowley, Puerto Rio Miami…): mandan sobre la lectura general.
    const num = camposNumerados(lineas);
    if (num) {
      const uno = (k) => (num[k] && num[k][0]) || '';
      if (num.bl && num.bl.length) { const b = num.bl.find(pareceNumeroBL); if (b) r.bl = b.match(/[A-Z0-9][A-Z0-9\-\/]{5,}/i)[0].toUpperCase(); }
      if (uno('booking')) r.booking = uno('booking').replace(/\s+/g, '').toUpperCase();
      for (const k of ['embarcador', 'consignatario', 'notificar']) if (num[k] && num[k].length) r[k] = num[k].join(', ');
      if (uno('buque')) {
        // "QUETZAL  CUB6129  LR" en una línea: el viaje lo da su casilla.
        r.buque = uno('buque').replace(/\.$/, '');
        r.viaje = uno('viaje').replace(/\.$/, '') || r.viaje;
      }
      for (const k of ['puertoCarga', 'puertoDescarga', 'lugarEntrega']) if (uno(k)) r[k] = uno(k);
      if (num.descripcion && num.descripcion.length) {
        const d = limpiarDescripcion(num.descripcion);
        if (d.length) r.descripcion = d.slice(0, 3).join(', ');
      }
      if (num.peso && num.peso.length) {
        const pesos = num.peso.map(juntarCifras).map((x) => x.match(/^(\d[\d.,]*)\s*(KGS?|K|KG|LBS?|L)\b/i)).filter(Boolean);
        if (pesos.length) {
          const enKg = pesos.every((m) => /^K/i.test(m[2]));
          const total = pesos.reduce((a, m) => a + aNumero(m[1]), 0);
          r.pesoBruto = enKg ? kg(total) : total.toFixed(2) + ' LBS (' + new Intl.NumberFormat('es-ES', { useGrouping: 'always', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(total * 0.45359237) + ' KG)';
        }
      }
      if (!r.emision && /\b(?:[A-Z][a-z]{2}\.? \d{1,2},? \d{4}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/.test(uno('fecha'))) r.emision = uno('fecha');
    }
    // BL borrador sin etiquetas.
    if (!num) {
      const pl = plantillaSinEtiquetas(lineas);
      if (pl) for (const [k, v] of Object.entries(pl)) if (v) r[k] = v;
    }
    // Borrador con "SDR26TRCU104928-2" (BL) y "SDR26TRCU104928" suelto (booking).
    if (!r.booking && /-\d{1,3}$/.test(r.bl)) {
      const base = r.bl.replace(/-\d{1,3}$/, '');
      if (new RegExp('(?:^|\\s)' + base + '(?![-\\w])', 'm').test(t.toUpperCase())) r.booking = base;
    }
    // Varios contenedores: totales.
    const nCont = (r.contenedores.match(/[A-Z]{4}\d{7}/g) || []).length;
    const tot = totales(t, nCont);
    // El bruto por contenedor solo sustituye si lo leído era el de un solo contenedor.
    const pc = tot.pesoBrutoPorCont;
    delete tot.pesoBrutoPorCont;
    if (pc && (!r.pesoBruto || pc.valores.some((v) => Math.abs(v - aNumero(r.pesoBruto)) < 0.01))) r.pesoBruto = pc.total;
    for (const [k, v] of Object.entries(tot)) if (v) r[k] = v;
    if (r.bultos) r.bultos = r.bultos.replace(/\s+(CASE|CAS)$/i, ' CASES').replace(/\s*\(S\)$/i, '');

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
    ['oferta', 'Oferta comercial', /\b(?:OFERTA\s+COMERCIAL|QUOTATION|COTIZACI[OÓ]N)\b/i],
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
  // Un trozo de línea es título si empieza por el nombre del documento y no sigue
  // un número de campo ("FACTURA: 100633" o "INVOICE NO 12" son datos, no títulos).
  function esTitulo(txt, re) {
    const m = txt.match(re);
    if (!m || m.index > 2) return false;
    const resto = txt.slice(m.index + m[0].length).trim();
    return resto.length <= 25 && !/^(?:NO\b|N[ºO°]|#|NUMBER|NUM|:)/i.test(resto);
  }

  // Cada archivo del set lleva delante su nombre; los de la proveedora dicen qué son
  // ("100637_SDR26TRCU104928-2_BL.pdf", "…_FACTURA.pdf", "…_PL.pdf", "…_CERTIFICADO_DE_CALIDAD.pdf").
  const RE_MARCA = /^«ARCHIVO: (.+)»$/m;
  const marcaArchivo = (nombre) => '«ARCHIVO: ' + String(nombre).replace(/[«»\n]/g, '') + '»\n';
  const quitarMarcas = (t) => String(t).replace(/^«ARCHIVO: .+»\n?/gm, '');
  function tipoPorNombre(nombre) {
    const n = String(nombre).toUpperCase().replace(/\.[A-Z0-9]+$/, '');
    if (/(?:^|[_\s-])(?:BL|B-L|BILL[_\s-]?OF[_\s-]?LADING|CONOCIMIENTO)$/.test(n)) return 'bl';
    if (/(?:^|[_\s-])(?:FACTURA|INVOICE|FAC)$/.test(n)) return 'factura';
    if (/(?:^|[_\s-])(?:PL|PACKING(?:[_\s-]?LIST)?|LISTA[_\s-]DE[_\s-]EMPAQUE)$/.test(n)) return 'packing';
    if (/CERTIFICADO[_\s-]DE[_\s-]CALIDAD|QUALITY/.test(n)) return 'calidad';
    if (/CERTIFICADO[_\s-]DE[_\s-]ORIGEN|ORIGIN/.test(n)) return 'origen';
    if (/OFERTA/.test(n)) return 'oferta';
    return null;
  }

  function tipoDe(trozo) {
    const marca = trozo.match(RE_MARCA);
    if (marca && tipoPorNombre(marca[1])) return tipoPorNombre(marca[1]);
    trozo = quitarMarcas(trozo);
    const lineasCabeza = trozo.split('\n').filter((l) => l.trim()).slice(0, 10);
    // Primero, un título de verdad (en su propia columna); el BL siempre gana.
    const titulos = [];
    lineasCabeza.forEach((l) => segmentos(l).forEach((sg) => {
      for (const [k, , re] of TIPOS_DOC) if (esTitulo(sg.txt, re)) titulos.push(k);
    }));
    if (titulos.length) return titulos.includes('bl') ? 'bl' : titulos[0];
    const cabeza = lineasCabeza.slice(0, 8).join('\n');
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
      if (i && lt && lt.length < 60 && TIPOS_DOC.some(([, , re]) => esTitulo(lt, re))) cortes.push(i);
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

  // Monedas con las que se trabaja. Cada importe conserva la suya: nunca se suman USD con CUP.
  const MONEDAS = ['USD', 'CUP', 'EUR'];
  const RE_MONEDA = '(?:USD|CUP|EUR|US\\$|\\$|€|M\\.?N\\.?(?![A-Z]))';
  // Moneda de un trozo de texto. "$" solo es ambiguo: se decide por el documento
  // (si habla de CUP/pesos cubanos y no de USD, es CUP; si no, USD).
  function monedaDe(s, contexto) {
    const x = String(s || '').toUpperCase();
    if (/\bCUP\b|PESOS?\s+CUBANOS?|\bM\.?N\.?(?![A-Z])/.test(x)) return 'CUP';
    if (/\bEUR\b|€|\bEUROS?\b/.test(x)) return 'EUR';
    if (/\bUSD\b|US\$|D[OÓ]LAR/.test(x)) return 'USD';
    if (x.includes('$')) {
      const c = String(contexto || '').toUpperCase();
      return /\bCUP\b|PESOS?\s+CUBANOS?/.test(c) && !/\bUSD\b|US\$|D[OÓ]LAR/.test(c) ? 'CUP' : 'USD';
    }
    return '';
  }

  // Valor de una tabla: el número que cae bajo la columna cuyo encabezado casa con re.
  // Si debajo hay una fila de TOTAL, manda esa.
  function columna(texto, re) {
    const lineas = texto.split('\n');
    for (let i = 0; i < lineas.length; i++) {
      const m = lineas[i].match(re);
      if (!m) continue;
      const x0 = m.index;
      const x1 = m.index + m[0].length;
      const bajo = (l) => {
        const sg = segmentos(l).find((g) => g.ini < x1 + 3 && g.fin > x0 - 3 && /^\d[\d.,]*$/.test(juntarCifras(g.txt)));
        return sg ? aNumero(juntarCifras(sg.txt)) : null;
      };
      const siguientes = lineas.slice(i + 1, i + 12);
      const total = siguientes.find((l) => /^\s*TOTAL\b/i.test(l) && bajo(l) != null);
      if (total) return bajo(total);
      for (const l of siguientes) { const v = bajo(l); if (v != null) return v; }
    }
    return null;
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
      peso: aNumero((juntarPesos(texto).match(/(?:GROSS\s+WEIGHT|G\.?\s?W\.?|PESO\s+BRUTO)[^\d\n]{0,25}(\d[\d.,]*)/i) || [])[1]) ??
        (tipo !== 'bl' ? columna(texto, /PESO\s+BRUTO|GROSS\s+WEIGHT/i) : null) ??
        aNumero(numero(juntarPesos(texto), 'KGS?|KILOS|KILOGRAMS')),
      pesoNeto: tipo !== 'bl' ? (columna(texto, /PESO\s+NETO|NET\s+WEIGHT/i) ?? enKilos(pesoNetoDe(juntarPesos(texto)))) : null,
      bultos: aNumero(numero(texto, 'PACKAGES|PKGS?|CARTONS|CTNS?|PALLETS|PLTS?|BULTOS|BAGS|SACOS|CAJAS|BOXES|ROLLS|DRUMS')) ??
        (tipo !== 'bl' ? columna(texto, /\b(?:BULTOS|PACKAGES|PKGS|CAJAS|CARTONS|CTNS|CANTIDAD|QTY)\b/i) : null),
      bl: '',
    };
    const mbl = texto.match(new RegExp(ETIQUETAS[0][1].source + '\\s*([A-Z0-9][A-Z0-9\\-\\/]{5,})', 'i'));
    if (mbl) d.bl = mbl[1].toUpperCase();
    if (tipo === 'factura') {
      const num = texto.match(/(?:INVOICE|FACTURA)\s*(?:NO\.?|N[ºO°]\.?|NUMBER|#)?\s*[:.]?[ \t]*([A-Z0-9\-\/]*\d[A-Z0-9\-\/]*)/i);
      if (num) d.numero = num[1].toUpperCase();
      // Fecha de la factura ("FECHA: 21/11/2026", "DATE: 2026-11-21") en aaaa-mm-dd.
      const mf = texto.match(/(?:FECHA|DATE|INVOICE\s+DATE)\s*:?\s*(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/i);
      const mi = texto.match(/(?:FECHA|DATE)\s*:?\s*(\d{4})-(\d{2})-(\d{2})\b/i);
      if (mi) d.fecha = mi[1] + '-' + mi[2] + '-' + mi[3];
      else if (mf) d.fecha = (mf[3].length === 2 ? '20' + mf[3] : mf[3]) + '-' + mf[2].padStart(2, '0') + '-' + mf[1].padStart(2, '0');
      // Total de la factura: entre las líneas "TOTAL…", la que trae moneda; si ninguna, la última.
      const reTot = new RegExp('(?:TOTAL(?:\\s+(?:AMOUNT|VALUE|INVOICE\\s+VALUE|CFR|CIF|FOB|CPT|CIP))?\\b|IMPORTE\\s+TOTAL|VALOR\\s+TOTAL|GRAND\\s+TOTAL)([^\\d\\n]{0,30}?)(' + RE_MONEDA + ')?\\s*(\\d[\\d.,]*)[ \\t]*(' + RE_MONEDA + '|PESOS?\\s+CUBANOS?)?', 'gi');
      const totales = [];
      let mt;
      while ((mt = reTot.exec(texto))) totales.push(mt);
      const monedaTot = (x) => monedaDe((x[1] || '') + ' ' + (x[2] || '') + ' ' + (x[4] || ''), texto);
      const tot = totales.filter((x) => monedaTot(x)).pop() || totales.pop();
      if (tot) {
        const moneda = monedaTot(tot);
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
      const netoBL = enKilos(bl.pesoNeto);
      if (netoBL && d.pesoNeto && (doc.tipo === 'packing' || doc.tipo === 'factura')) {
        if (Math.abs(d.pesoNeto - netoBL) / netoBL > 0.005) notas.push(['mal', nombre + ': peso neto ' + fmtNum(d.pesoNeto) + ' kg; el ' + ref + ' dice ' + bl.pesoNeto + '.']);
        else notas.push(['ok', nombre + ': peso neto cuadra.']);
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
    const sinMarcas = quitarMarcas(t);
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
      return { documentos: [], bls: analizarVarios(sinMarcas).map((datos) => ({ datos, notas: [] })) };
    }
    docs.forEach((d) => { d.texto = quitarMarcas(d.texto); d.nombre = NOMBRE_DOC[d.tipo] || 'Otro documento'; d.datos = datosDoc(d.tipo, d.texto); });
    const bls = [];
    docs.filter((d) => d.tipo === 'bl').forEach((d) => analizarVarios(d.texto).forEach((datos) => bls.push(datos)));
    return {
      documentos: docs.map(({ texto, ...resto }) => resto),
      bls: bls.map((datos) => {
        // Cada documento se coteja con el BL que cita; si no cita ninguno, con todos.
        const suyos = docs.filter((d) => d.tipo !== 'bl' && (!d.datos.bl || d.datos.bl === datos.bl || bls.length === 1));
        const notas = cotejar(datos, suyos);
        // Peso neto: si el BL no lo trae, se toma de la lista de empaque (o la factura) y se dice de dónde sale.
        if (!datos.pesoNeto) {
          const fuente = suyos.find((d) => d.tipo === 'packing' && d.datos.pesoNeto) || suyos.find((d) => d.tipo === 'factura' && d.datos.pesoNeto);
          if (fuente) datos.pesoNeto = fmtNum(fuente.datos.pesoNeto) + ' KG (según ' + (fuente.tipo === 'packing' ? 'lista de empaque' : 'factura') + ')';
        }
        return { datos, notas };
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

  // Diferencias entre el set guardado y el nuevo: datos del BL y de la factura.
  // Devuelve [{ campo, antes, ahora }] (vacío si no cambia nada que se pueda leer).
  function diferencias(viejo, nuevo) {
    const norm = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toUpperCase();
    const out = [];
    const dv = (viejo && viejo.datos) || {};
    const dn = (nuevo && nuevo.datos) || {};
    for (const [k, etiqueta] of CAMPOS) {
      if (norm(dv[k]) !== norm(dn[k]) && (dv[k] || dn[k])) out.push({ campo: etiqueta, antes: dv[k] || '—', ahora: dn[k] || '—' });
    }
    const fac = (docs) => (docs || []).filter((d) => d.tipo === 'factura').map((d) => [d.datos.numero || 's/n', d.datos.total || ''].filter(Boolean).join(' · ')).join(' + ');
    const fv = fac(viejo && viejo.documentos);
    const fn = fac(nuevo && nuevo.documentos);
    if ((fv || fn) && norm(fv) !== norm(fn) && viejo && viejo.documentos && viejo.documentos.length) out.push({ campo: 'Factura', antes: fv || '—', ahora: fn || '—' });
    const tipos = (docs) => [...new Set((docs || []).map((d) => d.nombre))].sort().join(', ');
    if (viejo && viejo.documentos && viejo.documentos.length && tipos(viejo.documentos) !== tipos(nuevo && nuevo.documentos)) {
      out.push({ campo: 'Documentos del set', antes: tipos(viejo.documentos) || '—', ahora: tipos(nuevo && nuevo.documentos) || '—' });
    }
    return out;
  }

  // Lee un "Extracto BL ….txt" que guardó Om ("Campo: valor" por línea).
  function leerExtractoGuardado(texto) {
    const datos = {};
    const porEtiqueta = Object.fromEntries(CAMPOS.map(([k, e]) => [e.toUpperCase(), k]));
    for (const l of String(texto || '').split('\n')) {
      const m = l.match(/^([^:]{2,30}):\s*(.*)$/);
      if (m && porEtiqueta[m[1].trim().toUpperCase()] && m[2].trim() !== '—') datos[porEtiqueta[m[1].trim().toUpperCase()]] = m[2].trim();
    }
    return datos;
  }

  const api = { datosDocumento: (tipo, texto) => datosDoc(tipo, quitarMarcas(texto)), marcaArchivo, quitarMarcas, diferencias, leerExtractoGuardado, MONEDAS, monedaDe, cifDeFacturas, comision, productoCorto, analizarSet, formatearCotejo, aNumero, contenedorValido, CAMPOS, analizar, analizarVarios, formatear, formatearVarios, pareceBL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OmBL = api;
})(typeof window !== 'undefined' ? window : globalThis);
