/* Om — Conciliaciones de cierre de mes (lógica pura).
 *  - Con Economía (Onbazar): lo EXTRAÍDO en el mes — un renglón por contenedor con su fecha de
 *    extracción (Contenedores); el CIF de cada factura cuenta una sola vez.
 *  - Con Liana (Unico Freightways): la DOCUMENTACIÓN del mes — un renglón por factura de los sets
 *    cuya versión final (el último set corregido con el que se pudo trabajar) cae en el mes.
 *  - Diferencia de alcance entre las dos y cotejo con la relación que manda Liana.
 * Funciona en el navegador (window.OmConcLogica) y en Node (pruebas).
 */
(function (root) {
  'use strict';

  const SIN_CLIENTE = '__sin__';
  const norm = (s) => String(s || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const r2 = (n) => Math.round(n * 100) / 100;
  const mesDe = (f) => { const m = String(f || '').match(/^(\d{4})-(\d{2})/); return m ? m[1] + '-' + m[2] : ''; };
  const fechaLocal = (iso) => {
    if (!iso) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const pasaCliente = (filtro, cliente) => !(filtro || []).length || filtro.includes(cliente || SIN_CLIENTE);

  // Facturas de un BL: las del set (número, fecha, total) o, si no hay, las del CIF guardado.
  function facturasDe(x) {
    if (x.facturas && x.facturas.length) return x.facturas;
    const f = x.cif && x.cif.fuente ? String(x.cif.fuente).split(/\s*\+\s*/).filter(Boolean) : [];
    return f.map((numero, i) => ({ numero, fecha: '', total: i === 0 && f.length === 1 ? (x.cif.valor || null) : null, moneda: x.cif.moneda || 'USD' }));
  }
  // Fecha del set final de un BL: la de la última revisión del set; si no consta, la llegada del BL en Contenedores.
  function fechaSetDe(x, contenedores) {
    if (x.fechaSet) return fechaLocal(x.fechaSet);
    const bl = norm(x.datos.bl);
    const fs = (contenedores || []).filter((c) => norm(c.bl) === bl && c.pasos && c.pasos.bl).map((c) => c.pasos.bl).sort();
    if (fs.length) return fechaLocal(fs[fs.length - 1]);
    return fechaLocal(x.actualizado ? new Date(x.actualizado).toISOString() : x.creado ? new Date(x.creado).toISOString() : '');
  }

  // ---------- Con Economía: lo extraído en el mes ----------
  function economia({ extractos, contenedores, mes, clientes, excluidos, productoCorto }) {
    const porBL = new Map((extractos || []).filter((x) => x && x.datos && x.datos.bl).map((x) => [norm(x.datos.bl), x]));
    const prod = productoCorto || ((d) => String(d || '').split(',')[0].trim());
    const filas = [];
    for (const c of contenedores || []) {
      const ext = c.pasos && c.pasos.extraccion;
      if (!ext || mesDe(ext) !== mes) continue;
      const x = porBL.get(norm(c.bl));
      const cliente = String(c.clienteCarga || '').trim() || (x ? String(x.cliente || '').trim() : ''); // dueño de la carga
      const equipo = String(c.clienteEquipo || '').trim(); // dueño del equipo (vacío)
      if (!pasaCliente(clientes, cliente) && !(equipo && pasaCliente(clientes, equipo))) continue;
      const fac = x ? facturasDe(x) : [];
      filas.push({
        codigo: c.codigo, bl: norm(c.bl), cliente, equipo: equipo !== cliente ? equipo : '', contrato: x ? x.contrato || '' : '', producto: x ? prod(x.datos.descripcion) : '',
        factura: fac.map((f) => f.numero).join(' + '), extraccion: ext, cantidad: x ? x.datos.bultos || '' : '',
        cif: x && x.cif && x.cif.valor != null ? x.cif.valor : null, moneda: (x && x.cif && x.cif.moneda) || 'USD',
        excluido: (excluidos || {})[c.codigo] || '',
      });
    }
    filas.sort((a, b) => String(a.extraccion).localeCompare(String(b.extraccion)) || a.bl.localeCompare(b.bl));
    const incl = filas.filter((f) => !f.excluido);
    // El CIF de cada factura (o BL sin factura) cuenta una sola vez.
    const unicos = new Map();
    for (const f of incl) { const k = f.bl + '|' + f.factura; if (!unicos.has(k)) unicos.set(k, f); }
    const cif = {};
    for (const f of unicos.values()) if (f.cif != null) cif[f.moneda] = r2((cif[f.moneda] || 0) + f.cif);
    const sinCif = [...unicos.values()].filter((f) => f.cif == null).map((f) => f.bl);
    return { filas, incluidos: incl.length, excluidos: filas.length - incl.length, facturas: unicos.size, cif, sinCif };
  }

  // ---------- Con Liana: la documentación (sets finales) del mes ----------
  function liana({ extractos, contenedores, mes, clientes, productoCorto }) {
    const prod = productoCorto || ((d) => String(d || '').split(',')[0].trim());
    const filas = [];
    for (const x of extractos || []) {
      if (!x || !x.datos || !x.datos.bl) continue;
      const fechaSet = fechaSetDe(x, contenedores);
      if (mesDe(fechaSet) !== mes) continue;
      const cliente = String(x.cliente || '').trim();
      const bl = norm(x.datos.bl);
      // Clientes del equipo de sus contenedores: el BL cuenta también para ellos.
      // Los demás clientes de sus contenedores (carga o equipo): el BL cuenta también para ellos.
      const equipos = [...new Set((contenedores || []).filter((c) => norm(c.bl) === bl).flatMap((c) => [c.clienteCarga, c.clienteEquipo]).map((v) => String(v || '').trim()).filter((v) => v && v !== cliente))];
      if (!pasaCliente(clientes, cliente) && !equipos.some((e) => pasaCliente(clientes, e))) continue;
      const nConts = new Set([...(String(x.datos.contenedores || '').match(/[A-Z]{4}\d{7}/g) || []),
        ...(contenedores || []).filter((c) => norm(c.bl) === bl).map((c) => c.codigo)]).size;
      const fac = facturasDe(x);
      const base = { bl, cliente, equipo: equipos.join(', '), contrato: x.contrato || '', producto: prod(x.datos.descripcion), fechaSet, conts: nConts };
      if (!fac.length) filas.push({ ...base, factura: '', fecha: '', cif: x.cif && x.cif.valor != null ? x.cif.valor : null, moneda: (x.cif && x.cif.moneda) || 'USD' });
      else {
        for (const f of fac) {
          const soloUna = fac.length === 1;
          filas.push({ ...base, factura: String(f.numero).toUpperCase(), fecha: f.fecha || '', moneda: f.moneda || (x.cif && x.cif.moneda) || 'USD',
            cif: f.total != null ? f.total : soloUna && x.cif && x.cif.valor != null ? x.cif.valor : null, conts: soloUna ? nConts : null });
        }
      }
    }
    filas.sort((a, b) => String(a.fecha || a.fechaSet).localeCompare(String(b.fecha || b.fechaSet)) || a.factura.localeCompare(b.factura));
    const cif = {};
    for (const f of filas) if (f.cif != null) cif[f.moneda] = r2((cif[f.moneda] || 0) + f.cif);
    const conts = [...new Set(filas.map((f) => f.bl))].reduce((t, bl) => t + (filas.find((f) => f.bl === bl).conts || 0), 0);
    return { filas, facturas: filas.filter((f) => f.factura).length, conts, cif, sinFactura: filas.filter((f) => !f.factura).map((f) => f.bl) };
  }

  // Números de una línea: "83,950.00" o "83.950,00" → 83950.
  const aNum = (s) => {
    let n = String(s).replace(/[^\d.,]/g, '');
    const ult = Math.max(n.lastIndexOf('.'), n.lastIndexOf(','));
    if (ult >= 0 && n.length - ult - 1 === 2) n = n.slice(0, ult).replace(/[.,]/g, '') + '.' + n.slice(ult + 1);
    else n = n.replace(/[.,]/g, '');
    const v = parseFloat(n);
    return Number.isFinite(v) ? v : null;
  };

  // Cotejo con la relación que manda Liana (texto pegado o leído de su PDF/Excel):
  // por cada factura de Om, si aparece y con qué CIF; y las facturas que solo trae Liana.
  function cotejarLiana(filasOm, textoLiana) {
    const lineas = String(textoLiana || '').split(/\r?\n/).filter((l) => l.trim() && !/^\s*TOTAL/i.test(l));
    const enLinea = (num) => lineas.find((l) => new RegExp('(?:^|[^A-Z0-9])' + num.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Z0-9])', 'i').test(l));
    const montoDe = (l) => { const m = l.match(/\d{1,3}(?:[.,]\d{3})*[.,]\d{2}\b|\d+[.,]\d{2}\b/g); return m ? aNum(m[m.length - 1]) : null; };
    const om = filasOm.filter((f) => f.factura).map((f) => {
      const l = enLinea(f.factura);
      if (!l) return { ...f, estado: 'solo-om', cifLiana: null };
      const cl = montoDe(l);
      return { ...f, estado: cl == null || f.cif == null ? 'sin-monto' : Math.abs(cl - f.cif) < 0.01 ? 'coincide' : 'difiere', cifLiana: cl };
    });
    const conocidas = new Set(filasOm.map((f) => f.factura).filter(Boolean));
    const soloLiana = [];
    for (const l of lineas) {
      const m = l.match(/\b(?:INV-?\d{5,}|1\d{5})\b/i);
      if (!m || conocidas.has(m[0].toUpperCase()) || soloLiana.some((s) => s.factura === m[0].toUpperCase())) continue;
      const bl = (l.match(/\b[A-Z]{4,6}\d{5,}[A-Z]?(?:-\d{1,3})?\b/) || [''])[0];
      soloLiana.push({ factura: m[0].toUpperCase(), bl, cifLiana: montoDe(l), linea: l.trim() });
    }
    const cuenta = (e) => om.filter((x) => x.estado === e).length;
    return { om, soloLiana, coinciden: cuenta('coincide'), difieren: cuenta('difiere'), soloOm: cuenta('solo-om'), sinMonto: cuenta('sin-monto'), conTexto: lineas.length > 0 };
  }

  // Diferencia de alcance entre lo extraído (Economía) y la documentación (Liana).
  function alcance(eco, lia) {
    const monedas = [...new Set([...Object.keys(eco.cif), ...Object.keys(lia.cif)])];
    const fe = new Set(eco.filas.filter((f) => !f.excluido && f.factura).flatMap((f) => f.factura.split(' + ')));
    const fl = new Set(lia.filas.map((f) => f.factura).filter(Boolean));
    const compartidas = [...fe].filter((f) => fl.has(f));
    return {
      conts: { economia: eco.incluidos, liana: lia.conts, diferencia: lia.conts - eco.incluidos },
      cif: Object.fromEntries(monedas.map((m) => [m, { economia: eco.cif[m] || 0, liana: lia.cif[m] || 0, diferencia: r2((lia.cif[m] || 0) - (eco.cif[m] || 0)) }])),
      compartidas, soloEconomia: [...fe].filter((f) => !fl.has(f)), soloLiana: [...fl].filter((f) => !fe.has(f)),
    };
  }

  const api = { SIN_CLIENTE, mesDe, fechaSetDe, facturasDe, economia, liana, cotejarLiana, alcance, aNum };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OmConcLogica = api;
})(typeof window !== 'undefined' ? window : globalThis);
