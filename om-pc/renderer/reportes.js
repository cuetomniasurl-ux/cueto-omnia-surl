/* Om — reportes en PDF de cada sección (lo que se ve en pantalla, con sus filtros). */
(function () {
  'use strict';
  const A = window.OmApp;
  const datos = () => A.estado.datos;
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hoyTexto = () => new Date().toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const hoyArchivo = () => new Date().toISOString().slice(0, 10);

  const CSS = `
    *{box-sizing:border-box} body{font-family:"Segoe UI",Roboto,Arial,sans-serif;color:#1a1a1a;font-size:10.5px;margin:0}
    header{display:flex;align-items:center;gap:12px;border-bottom:3px solid #0a2540;padding-bottom:8px;margin-bottom:10px}
    header img{width:42px;height:42px;border-radius:6px} header h1{margin:0;font-size:18px;color:#0a2540} header .sub{color:#5f6b7a;font-size:10px}
    header .der{margin-left:auto;text-align:right;color:#5f6b7a;font-size:10px}
    .filtros{background:#eef3f8;border-radius:6px;padding:5px 8px;margin-bottom:10px;font-size:10px;color:#0a2540}
    h2{font-size:13px;color:#0a2540;margin:14px 0 6px;border-bottom:1px solid #e1e6ee;padding-bottom:3px}
    table{width:100%;border-collapse:collapse;margin-bottom:8px;page-break-inside:auto} tr{page-break-inside:avoid}
    th{background:#0a2540;color:#fff;text-align:left;font-weight:600;padding:4px 5px;font-size:9.5px}
    td{padding:4px 5px;border-bottom:1px solid #e1e6ee;vertical-align:top}
    tr:nth-child(even) td{background:#f7f9fc}
    .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
    .tarjetas{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}
    .tarjeta{border:1px solid #e1e6ee;border-radius:6px;padding:6px 10px;min-width:120px}
    .tarjeta span{display:block;color:#5f6b7a;font-size:9px} .tarjeta b{font-size:13px}
    .ok{color:#14532d} .mal{color:#9b1c1c} .alerta{color:#8a4b00} .tenue{color:#5f6b7a}
    .etq{display:inline-block;border-radius:10px;padding:1px 6px;font-size:8.5px;font-weight:700;color:#fff;white-space:nowrap}
    .e-portal{background:#eab308;color:#241a00} .e-naviera{background:#b91c1c} .e-arribado{background:#166534} .e-fuera{background:#9ca3af}
    .e-pendiente{background:#b91c1c} .e-parcial{background:#d97706} .e-pagado{background:#166534} .e-sin-cif{background:#9ca3af}
    pre{font-family:Consolas,"Courier New",monospace;font-size:9.5px;white-space:pre-wrap;margin:0;background:#fcfdff;border:1px solid #e1e6ee;border-radius:6px;padding:8px}
    .bloque{page-break-inside:avoid;margin-bottom:10px}
    .aviso{background:#fff4e0;border:1px solid #f1d3a5;color:#8a4b00;border-radius:6px;padding:5px 8px;margin-bottom:8px;font-weight:600}
    .vacio{color:#5f6b7a;font-style:italic;padding:8px 0}
  `;

  function documento(titulo, subtitulo, filtros, cuerpo) {
    return '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>' + esc(titulo) + '</title><style>' + CSS + '</style></head><body>' +
      '<header><img src="{{LOGO}}" alt=""><div><h1>' + esc(titulo) + '</h1><div class="sub">' + esc(subtitulo || 'Om · Cueto Omnia SURL') + '</div></div>' +
      '<div class="der">Generado el<br><b>' + esc(hoyTexto()) + '</b></div></header>' +
      (filtros && filtros.length ? '<div class="filtros">Filtros: ' + filtros.map(esc).join(' · ') + '</div>' : '') +
      cuerpo + '</body></html>';
  }

  const tabla = (cabeceras, filas, numericas) => filas.length
    ? '<table><thead><tr>' + cabeceras.map((c, i) => '<th' + ((numericas || []).includes(i) ? ' class="num"' : '') + '>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' +
      filas.map((f) => '<tr>' + f.map((c, i) => '<td' + ((numericas || []).includes(i) ? ' class="num"' : '') + '>' + (c && c.html != null ? c.html : esc(c)) + '</td>').join('') + '</tr>').join('') + '</tbody></table>'
    : '<p class="vacio">Sin datos.</p>';

  // ---------- Extractos ----------
  function extractos() {
    const actuales = A.estado.actuales || [];
    if (!actuales.length) return null;
    const op = { separador: datos().ajustes.separador, ocultarVacios: datos().ajustes.ocultarVacios };
    const resumen = A.resumenSet();
    const cuerpo = (resumen ? '<div class="filtros">' + esc(resumen) + '</div>' : '') + actuales.map((a) => {
      const cotejo = window.OmBL.formatearCotejo(a.notas || []);
      const cif = a.cif && a.cif.valor ? 'Valor CIF: ' + A.dinero(a.cif.valor, a.cif.moneda) + ' · ' + A.porcentaje() + '% importadora: ' + A.dinero(window.OmBL.comision(a.cif.valor, A.porcentaje()), a.cif.moneda) : '';
      return '<div class="bloque"><h2>BL ' + esc(a.datos.bl || 'sin número') + (a.cliente ? ' · ' + esc(a.cliente) : '') + '</h2>' +
        '<pre>' + esc(window.OmBL.formatear(a.datos, op)) + '</pre>' +
        (cotejo ? '<h2>Cotejo con el set</h2><pre>' + esc(cotejo) + '</pre>' : '') +
        (cif ? '<p><b>' + esc(cif) + '</b></p>' : '') +
        (a.exp && (a.exp.factura || a.exp.producto) ? '<p class="tenue">Factura: ' + esc(a.exp.factura || '—') + ' · Producto: ' + esc(a.exp.producto || '—') + '</p>' : '') + '</div>';
    }).join('');
    return { nombre: 'Om-extractos-' + hoyArchivo() + '.pdf', html: documento('Extractos de BL', actuales.length + ' BL', [], cuerpo) };
  }

  // ---------- Historial ----------
  function historial() {
    const { lista, filtros } = A.historialFiltrado();
    const filas = lista.map((x) => [
      x.datos.bl, A.clienteDeRegistro(x) || { html: '<span class="alerta">sin cliente</span>' }, x.datos.naviera || '',
      [x.datos.buque, x.datos.viaje].filter(Boolean).join(' · '), x.datos.contenedores || '', x.datos.consignatario || '',
      x.expediente ? x.expediente.numero : '', (x.notas || []).filter(([k]) => k === 'mal').length || '', A.fecha(x.actualizado || x.creado),
    ]);
    const cuerpo = '<div class="tarjetas"><div class="tarjeta"><span>BL</span><b>' + lista.length + '</b></div>' +
      '<div class="tarjeta"><span>Sin cliente</span><b class="alerta">' + lista.filter((x) => !A.clienteDeRegistro(x)).length + '</b></div>' +
      '<div class="tarjeta"><span>Con discrepancias</span><b class="mal">' + lista.filter((x) => (x.notas || []).some(([k]) => k === 'mal')).length + '</b></div></div>' +
      tabla(['BL', 'Cliente', 'Naviera', 'Buque · viaje', 'Contenedores', 'Consignatario', 'Exp.', 'Discrep.', 'Guardado'], filas, [7]);
    return { nombre: 'Om-historial-' + hoyArchivo() + '.pdf', horizontal: true, html: documento('Historial de BL', 'Extractos guardados', filtros, cuerpo) };
  }

  // ---------- Contenedores ----------
  function contenedores() {
    const K = window.OmContLogica;
    const { visibles, filtros, registroBL, fechaHora } = window.OmContenedores.reporte();
    const cuenta = {};
    visibles.forEach((c) => { const e = K.estadoDe(c.pasos); cuenta[e] = (cuenta[e] || 0) + 1; });
    const porBL = new Map();
    visibles.forEach((c) => { if (!porBL.has(c.bl)) porBL.set(c.bl, []); porBL.get(c.bl).push(c); });
    let cuerpo = '<div class="tarjetas">' + Object.keys(K.ESTADOS).filter((e) => cuenta[e]).map((e) => '<div class="tarjeta"><span>' + esc(K.ESTADOS[e]) + '</span><b>' + cuenta[e] + '</b></div>').join('') + '</div>';
    for (const [bl, cs] of porBL) {
      const reg = registroBL(bl);
      cuerpo += '<div class="bloque"><h2>BL ' + esc(bl) + (reg ? ' · ' + esc([A.clienteDeRegistro(reg), [reg.datos.buque, reg.datos.viaje].filter(Boolean).join(' ')].filter(Boolean).join(' · ')) : '') + '</h2>' +
        tabla(['Contenedor', ...K.PASOS.map(([, n]) => n), 'Tiempos', 'Estado'], cs.map((c) => {
          const t = K.tramos(c.pasos);
          const tiempos = t.tramos.filter((x) => x.texto).map((x) => esc(x.nombre) + ': <b' + (x.enCurso ? ' class="alerta"' : '') + '>' + (x.enCurso ? 'lleva ' : '') + esc(x.texto) + '</b>').join('<br>') +
            (t.total ? '<br>Total: <b' + (t.total.enCurso ? ' class="alerta"' : '') + '>' + (t.total.enCurso ? 'lleva ' : '') + esc(t.total.texto) + '</b>' : '');
          return [c.codigo + (c.tipo ? ' (' + c.tipo + ')' : ''), ...K.PASOS.map(([k]) => fechaHora(c.pasos[k])), { html: tiempos || '—' }, K.ESTADOS[K.estadoDe(c.pasos)]];
        })) + '</div>';
    }
    if (!porBL.size) cuerpo += '<p class="vacio">Sin contenedores.</p>';
    return { nombre: 'Om-contenedores-' + hoyArchivo() + '.pdf', horizontal: true, html: documento('Control de contenedores', visibles.length + ' contenedor(es)', filtros, cuerpo) };
  }

  // ---------- Cuentas por pagar ----------
  function cuentas() {
    const { filas, totales, pagos, filtros, ESTADOS, fechaCorta } = window.OmCuentas.reporte();
    const monedas = Object.keys(totales).length ? Object.keys(totales) : ['USD'];
    let cuerpo = monedas.map((m) => {
      const t = totales[m] || { aPagar: 0, pagado: 0, saldo: 0, aFavor: 0, sinCif: 0 };
      return '<div class="tarjetas"><div class="tarjeta"><span>Moneda</span><b>' + m + '</b></div>' +
        '<div class="tarjeta"><span>Total a pagar</span><b>' + esc(A.dinero(t.aPagar, m)) + '</b></div>' +
        '<div class="tarjeta"><span>Pagado</span><b class="ok">' + esc(A.dinero(t.pagado, m)) + '</b></div>' +
        '<div class="tarjeta"><span>Saldo pendiente</span><b class="' + (t.saldo > 0 ? 'mal' : 'ok') + '">' + esc(A.dinero(t.saldo, m)) + '</b></div>' +
        (t.aFavor ? '<div class="tarjeta"><span>Saldo a favor</span><b>' + esc(A.dinero(t.aFavor, m)) + '</b></div>' : '') +
        (t.sinCif ? '<div class="tarjeta"><span>BL sin CIF</span><b class="alerta">' + t.sinCif + '</b></div>' : '') + '</div>';
    }).join('');
    cuerpo += '<h2>Cuentas</h2>' + tabla(['BL / Concepto', 'Tipo', 'Cliente', 'Valor CIF', '%', 'A pagar', 'Pagado', 'Saldo', 'Estado'], filas.map((c) => [
      c.nombre + (c.tipo === 'otra' && (c.acreedor || c.factura) ? ' — ' + [c.acreedor, c.factura && 'Fac. ' + c.factura].filter(Boolean).join(' · ') : ''),
      c.tipo === 'otra' ? 'Otra cuenta' : c.inicial ? 'Saldo inicial' : 'BL', c.cliente || '—',
      c.valor ? A.dinero(c.valor, c.moneda) : '—', c.pct != null ? c.pct + '%' : '—', c.aPagar == null ? '—' : A.dinero(c.aPagar, c.moneda),
      c.pagado ? A.dinero(c.pagado, c.moneda) : '—', c.saldo == null ? '—' : A.dinero(Math.max(c.saldo, 0), c.moneda),
      { html: '<span class="etq e-' + c.estado + '">' + esc(ESTADOS[c.estado]) + '</span>' },
    ]), [3, 4, 5, 6, 7]);
    const keys = new Set(filas.map((c) => c.key));
    const pagosVistos = [...pagos].filter((p) => !filtros.length || (p.aplicaciones || []).some((a) => keys.has(window.OmCuentasLogica.claveDe(a))))
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
    cuerpo += '<h2>Pagos registrados</h2>' + tabla(['Fecha', 'Importe', 'Referencia', 'Aplicado a', 'Saldo a favor'], pagosVistos.map((p) => [
      fechaCorta(p.fecha), A.dinero(p.importe, p.moneda), p.referencia || '—',
      (p.aplicaciones || []).map((a) => (a.bl || a.nombre) + ' (' + A.dinero(a.importe, p.moneda) + ')').join(', ') || 'Sin aplicar',
      p.sobrante ? A.dinero(p.sobrante, p.moneda) : '—',
    ]), [1, 4]);
    return { nombre: 'Om-cuentas-por-pagar-' + hoyArchivo() + '.pdf', horizontal: true, html: documento('Cuentas por pagar', 'Servicio de la importadora (CIF × %) y otras cuentas', filtros, cuerpo) };
  }

  // ---------- Calendario ----------
  function calendario() {
    const { lista, mes, fh, bookings, ultima } = window.OmCalendario.reporte();
    const etq = (v) => v.cls.enCalendario ? '<span class="etq e-' + v.cls.tipo + '">' + esc(v.cls.etiqueta) + '</span>' : '<span class="etq e-fuera">En seguimiento</span>';
    const carga = (v) => [...(v.bls || []).map((b) => 'BL ' + b.bl + (b.cliente ? ' (' + b.cliente + ')' : '')), ...(v.bookings || []).map((b) => 'Booking ' + b.numero + (b.cliente ? ' (' + b.cliente + ')' : ''))].join(', ');
    const ini = new Date(mes.getFullYear(), mes.getMonth(), 1);
    const fin = new Date(mes.getFullYear(), mes.getMonth() + 1, 1);
    const enMes = (f) => { const d = new Date(f); return d >= ini && d < fin; };
    const movs = [];
    for (const v of lista) {
      if (v.cls.enCalendario && v.cls.llegada && enMes(v.cls.llegada)) movs.push({ f: v.cls.llegada, que: '🛬 Llegada', v });
      if (v.conCarga && v.cls.salida && enMes(v.cls.salida.fecha)) movs.push({ f: v.cls.salida.fecha, que: v.cls.salida.real ? '🛫 Zarpe' : '🛫 Salida est.', v });
    }
    movs.sort((a, b) => new Date(a.f) - new Date(b.f));
    const sinSet = bookings.filter((b) => !b.blSet);
    let cuerpo = (sinSet.length ? '<div class="aviso">⚠ Bookings sin set (' + sinSet.length + '): ' + sinSet.map((b) => esc(b.numero + (b.cliente ? ' · ' + b.cliente : ''))).join(', ') + '</div>' : '') +
      '<p class="tenue">Amarillo: ETA del portal del Mariel · Rojo: ETA de la naviera con zarpe confirmado · Verde: arribado según el portal.' + (ultima ? ' Último parte: ' + esc(new Date(ultima.cuando).toLocaleString('es-ES')) + '.' : '') + '</p>';
    cuerpo += '<h2>Movimientos de ' + esc(mes.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })) + '</h2>' +
      tabla(['Fecha', 'Movimiento', 'Buque · viaje', 'Estado', 'Manifiesto', 'Carga'], movs.map((m) => [fh(m.f), m.que, m.v.buque + (m.v.viaje ? ' · ' + m.v.viaje : ''), { html: etq(m.v) }, m.v.manifiesto || '—', carga(m.v)]));
    const ya = new Date();
    const prox = lista.filter((v) => v.cls.enCalendario && v.cls.llegada && new Date(v.cls.llegada) >= new Date(ya.getTime() - 864e5) && new Date(v.cls.llegada) <= new Date(ya.getTime() + 30 * 864e5))
      .sort((a, b) => new Date(a.cls.llegada) - new Date(b.cls.llegada));
    cuerpo += '<h2>Próximas llegadas (30 días)</h2>' + tabla(['ETA', 'Faltan', 'Buque · viaje', 'Estado', 'Carga'], prox.map((v) => {
      const d = Math.round((new Date(v.cls.llegada) - ya) / 864e5);
      return [fh(v.cls.llegada), d <= 0 ? 'hoy' : d === 1 ? 'mañana' : d + ' d', v.buque + (v.viaje ? ' · ' + v.viaje : ''), { html: etq(v) }, carga(v)];
    }));
    const fuera = lista.filter((v) => v.conCarga && !v.cls.enCalendario);
    cuerpo += '<h2>En seguimiento, fuera del calendario</h2>' + tabla(['Buque · viaje', 'Motivo', 'Carga'], fuera.map((v) => [v.buque + (v.viaje ? ' · ' + v.viaje : ''), v.cls.motivo, carga(v)]));
    cuerpo += '<h2>Bookings en seguimiento</h2>' + tabla(['Booking', 'Naviera', 'Cliente · producto', 'Buque · viaje', 'Último estado', 'Fechas naviera', 'BL / set'], bookings.map((b) => [
      b.numero, b.naviera || '—', [b.cliente, b.producto].filter(Boolean).join(' · ') || '—',
      b.bv.buque ? b.bv.buque + (b.bv.viaje ? ' · ' + b.bv.viaje : '') : 'Sin buque', b.estado || '—',
      [b.etd && 'ETD ' + fh(b.etd), b.etaNaviera && 'ETA ' + fh(b.etaNaviera)].filter(Boolean).join(' · ') || '—',
      b.blSet ? b.blSet : { html: '<span class="alerta">Sin set</span>' },
    ]));
    return { nombre: 'Om-calendario-' + hoyArchivo() + '.pdf', horizontal: true, html: documento('Calendario de buques', 'Salidas y llegadas con carga', [], cuerpo) };
  }

  const GENERADORES = { extractos, historial, contenedores, cuentas, calendario };

  async function generar(seccion) {
    const r = GENERADORES[seccion] && GENERADORES[seccion]();
    if (!r) { A.aviso('No hay nada que poner en el reporte'); return; }
    if (await window.om.guardarPDF(r)) A.aviso('PDF guardado');
  }

  document.querySelectorAll('[data-pdf]').forEach((b) => b.addEventListener('click', () => generar(b.dataset.pdf)));
  window.OmReportes = { generar, GENERADORES };
})();
