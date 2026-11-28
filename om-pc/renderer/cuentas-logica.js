/* Om — cuentas por pagar a la importadora (lógica pura, sin pantalla).
 * Cada BL guardado debe CIF × porcentaje (6% por defecto). Los pagos se registran
 * con su comprobante y se aplican a los BL, rebajando su saldo.
 * Funciona en el navegador (window.OmCuentasLogica) y en Node (pruebas).
 */
(function (root) {
  'use strict';

  const BL = typeof module !== 'undefined' && module.exports ? require('./bl-parser.js') : root.OmBL;
  const r2 = (n) => Math.round(n * 100) / 100;
  const CERO = 0.005; // medio céntimo: por debajo, se considera saldado

  // Clave de cada cuenta: los BL por número ("BL:MAEU1"), las demás deudas por id ("D:…").
  const claveBL = (bl) => 'BL:' + String(bl).toUpperCase();
  const claveDe = (a) => (a.deuda ? 'D:' + a.deuda : claveBL(a.bl));

  function estadoDe(aPagar, pagado) {
    if (aPagar == null) return 'sin-cif';
    const saldo = r2(aPagar - pagado);
    if (saldo <= CERO) return 'pagado';
    return pagado > 0 ? 'parcial' : 'pendiente';
  }

  // Estado de todas las cuentas.
  //  - extractos: BL guardados; deben CIF × %.
  //  - deudas: { tipo: 'bl', bl, importe } = saldo inicial de un BL (manda sobre el CIF × %),
  //            { tipo: 'otra', concepto, importe } = cuenta por pagar que no es de un BL.
  //  - pagos: con sus aplicaciones ({ bl } o { deuda }).
  function estadoCuentas(extractos, pagos, pctDefecto, deudas) {
    const pagadoPor = {};
    for (const p of pagos || []) {
      for (const a of p.aplicaciones || []) {
        const k = claveDe(a);
        pagadoPor[k] = r2((pagadoPor[k] || 0) + Number(a.importe || 0));
      }
    }
    const iniciales = new Map((deudas || []).filter((d) => d.tipo === 'bl' && d.bl).map((d) => [claveBL(d.bl), d]));
    const filas = [];
    const vistos = new Set();
    for (const x of extractos || []) {
      if (!x || !x.datos || !x.datos.bl) continue;
      const key = claveBL(x.datos.bl);
      vistos.add(key);
      const c = x.cif || {};
      const ini = iniciales.get(key);
      // BL de la carga inicial de Claude: lo que debe es su saldo inicial (el % ya está calculado).
      // Nunca se le aplica el % sobre el CIF; sin saldo inicial, no debe nada.
      const deCarga = !!x.importado && !ini;
      const pct = c.pct != null ? Number(c.pct) : pctDefecto;
      const aPagar = ini ? r2(Number(ini.importe)) : deCarga ? 0 : BL.comision(c.valor, pct);
      const pagado = pagadoPor[key] || 0;
      filas.push({
        key, tipo: 'bl', id: x.id, deudaId: ini ? ini.id : null, inicial: !!ini,
        bl: x.datos.bl, nombre: x.datos.bl, concepto: ini ? (ini.concepto || 'Saldo inicial') : deCarga ? 'Carga inicial: sin deuda' : '', deCarga,
        cliente: String(x.cliente || '').trim(),
        moneda: ini ? ini.moneda || 'USD' : c.moneda || 'USD', valor: c.valor || null, pct: ini || deCarga ? null : pct,
        aPagar, pagado, saldo: aPagar == null ? null : r2(aPagar - pagado), estado: estadoDe(aPagar, pagado),
        creado: ini && ini.creado != null ? ini.creado : x.creado || 0,
      });
    }
    // Saldos iniciales de BL que no están en el historial, y cuentas que no son de BL.
    for (const d of deudas || []) {
      const key = d.tipo === 'bl' ? claveBL(d.bl) : 'D:' + d.id;
      if (d.tipo === 'bl' && vistos.has(key)) continue;
      const aPagar = r2(Number(d.importe) || 0);
      const pagado = pagadoPor[key] || 0;
      filas.push({
        key, tipo: d.tipo, id: null, deudaId: d.id, inicial: d.tipo === 'bl',
        bl: d.tipo === 'bl' ? d.bl : '', nombre: d.tipo === 'bl' ? d.bl : (d.concepto || 'Cuenta por pagar'),
        concepto: d.concepto || '', acreedor: d.acreedor || '', factura: d.factura || '', fecha: d.fecha || '',
        documento: d.documento || null, cliente: String(d.cliente || '').trim(),
        moneda: d.moneda || 'USD', valor: d.cif || null, pct: null,
        aPagar, pagado, saldo: r2(aPagar - pagado), estado: estadoDe(aPagar, pagado), creado: d.creado || 0,
      });
    }
    return filas.sort((a, b) => a.creado - b.creado);
  }

  // Reparte un pago entre las cuentas elegidas, de la más antigua a la más nueva.
  // Lo que sobra queda como saldo a favor.
  function repartir(importe, cuentas) {
    let resto = r2(Number(importe) || 0);
    const aplicaciones = [];
    for (const c of [...cuentas].sort((a, b) => a.creado - b.creado)) {
      if (resto <= CERO) break;
      if (!(c.saldo > CERO)) continue;
      const parte = r2(Math.min(resto, c.saldo));
      aplicaciones.push(c.tipo === 'otra' ? { deuda: c.deudaId, nombre: c.nombre, importe: parte } : { bl: c.bl, importe: parte });
      resto = r2(resto - parte);
    }
    return { aplicaciones, sobrante: resto > CERO ? resto : 0 };
  }

  // Datos de una factura por pagar (PDF): número, fecha, importe y moneda.
  function leerFactura(texto) {
    const t = String(texto || '');
    const r = leerComprobante(t, []);
    const tot = BL.analizarSet('COMMERCIAL INVOICE\n' + t).documentos;
    const fac = tot.find((d) => d.tipo === 'factura');
    if (fac && fac.datos.totalValor) { r.importe = fac.datos.totalValor; r.moneda = fac.datos.moneda || r.moneda; }
    const num = t.match(/(?:INVOICE|FACTURA)\s*(?:NO\.?|N[ºO°]\.?|NUMBER|#)?\s*[:.]?\s*([A-Z0-9][A-Z0-9\-\/]*\d[A-Z0-9\-\/]*)/i);
    return { importe: r.importe, moneda: r.moneda, fecha: r.fecha, factura: num && num[1].length >= 3 ? num[1].toUpperCase() : '' };
  }

  // Totales por moneda: lo que se debe, lo pagado, el saldo pendiente y el saldo a favor.
  function totales(cuentas, pagos) {
    const t = {};
    const de = (m) => (t[m] = t[m] || { aPagar: 0, pagado: 0, saldo: 0, aFavor: 0, sinCif: 0 });
    for (const c of cuentas) {
      const x = de(c.moneda);
      if (c.aPagar == null) { x.sinCif++; continue; }
      x.aPagar = r2(x.aPagar + c.aPagar);
      x.pagado = r2(x.pagado + Math.min(c.pagado, c.aPagar));
      x.saldo = r2(x.saldo + Math.max(c.saldo, 0));
    }
    for (const p of pagos || []) {
      if (p.sobrante > CERO) { const x = de(p.moneda || 'USD'); x.aFavor = r2(x.aFavor + p.sobrante); }
    }
    return t;
  }

  const MESES = { ENE: 1, JAN: 1, ENERO: 1, JANUARY: 1, FEB: 2, FEBRERO: 2, FEBRUARY: 2, MAR: 3, MARZO: 3, MARCH: 3,
    ABR: 4, APR: 4, ABRIL: 4, APRIL: 4, MAY: 5, MAYO: 5, JUN: 6, JUNIO: 6, JUNE: 6, JUL: 7, JULIO: 7, JULY: 7,
    AGO: 8, AUG: 8, AGOSTO: 8, AUGUST: 8, SEP: 9, SEPT: 9, SET: 9, SEPTIEMBRE: 9, SETIEMBRE: 9, SEPTEMBER: 9,
    OCT: 10, OCTUBRE: 10, OCTOBER: 10, NOV: 11, NOVIEMBRE: 11, NOVEMBER: 11, DIC: 12, DEC: 12, DICIEMBRE: 12, DECEMBER: 12 };
  const iso = (a, m, d) => (a > 1900 && m >= 1 && m <= 12 && d >= 1 && d <= 31)
    ? a + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0') : '';

  function fechaDe(texto) {
    let m = texto.match(/\b(20\d\d)[-/.](\d{1,2})[-/.](\d{1,2})\b/);
    if (m) return iso(+m[1], +m[2], +m[3]);
    m = texto.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d\d)\b/); // dd/mm/aaaa (formato de aquí)
    if (m) return iso(+m[3], +m[2], +m[1]);
    m = texto.match(/\b(\d{1,2})(?:\s+DE)?[\s-]+([A-ZÁÉÍÓÚ]{3,10})\.?(?:\s+DE)?[\s-]+(20\d\d)\b/i);
    if (m && MESES[m[2].toUpperCase()]) return iso(+m[3], MESES[m[2].toUpperCase()], +m[1]);
    return '';
  }

  // Lee un comprobante de pago (texto de un PDF): importe, moneda, fecha, referencia y BL citados.
  function leerComprobante(texto, blsConocidos) {
    const t = String(texto || '');
    const r = { importe: null, moneda: '', fecha: fechaDe(t), referencia: '', bls: [] };
    const monedaDe = (x) => BL.monedaDe(x, t);
    const conEtiqueta = t.match(/(?:IMPORTE|MONTO|AMOUNT|TOTAL|VALOR|CANTIDAD|SUMA)(?:\s+(?:PAGADO|TRANSFERIDO|DEBITADO|PAID|TRANSFERRED))?[^\d\n]{0,25}?(USD|CUP|EUR|US\$|\$|€)?\s*(\d[\d.,]*\d|\d)[ \t]*(USD|CUP|EUR|M\.?N\.?(?![A-Z])|PESOS?\s+CUBANOS?)?/i);
    if (conEtiqueta) {
      r.importe = BL.aNumero(conEtiqueta[2]);
      r.moneda = monedaDe(conEtiqueta[1] || conEtiqueta[3]);
    } else {
      // Sin etiqueta: el mayor importe que lleve moneda.
      const re = /(USD|CUP|EUR|US\$|\$|€)\s*(\d[\d.,]*\d)|(\d[\d.,]*\d)\s*(USD|CUP|EUR)\b/gi;
      let m;
      let mejor = null;
      while ((m = re.exec(t))) {
        const v = BL.aNumero(m[2] || m[3]);
        if (v && (!mejor || v > mejor.v)) mejor = { v, mon: monedaDe(m[1] || m[4]) };
      }
      if (mejor) { r.importe = mejor.v; r.moneda = mejor.mon; }
    }
    const ref = t.match(/(?:REFERENCIA|REF\.?|N[ºO°]\.?\s*(?:DE\s+)?OPERACI[OÓ]N|OPERACI[OÓ]N|TRANSACCI[OÓ]N|TRANSACTION(?:\s+(?:ID|NO\.?|NUMBER))?|COMPROBANTE(?:\s+N[ºO°]\.?)?)\s*[:#.]?\s*([A-Z0-9][A-Z0-9\-\/]{3,})/i);
    if (ref) r.referencia = ref[1].toUpperCase();
    const mayus = t.toUpperCase();
    r.bls = (blsConocidos || []).filter((b) => b && mayus.includes(String(b).toUpperCase()));
    return r;
  }

  const api = { estadoCuentas, repartir, totales, leerComprobante, leerFactura, fechaDe, claveDe };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OmCuentasLogica = api;
})(typeof window !== 'undefined' ? window : globalThis);
