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
    header img{width:44px;height:44px;border-radius:50%} header h1{margin:0;font-size:18px;color:#0a2540} header .sub{color:#5f6b7a;font-size:10px}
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
      '<header><img src="{{LOGO}}" alt=""><div><h1>' + esc(titulo) + '</h1><div class="sub">' + (subtitulo ? esc(subtitulo) : 'Om · {{MARCA}}') + '</div></div>' +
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
      const cif = '';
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
      const t = totales[m] || { aPagar: 0, pagado: 0, saldo: 0, aFavor: 0 };
      return '<div class="tarjetas"><div class="tarjeta"><span>Moneda</span><b>' + m + '</b></div>' +
        '<div class="tarjeta"><span>Total a pagar</span><b>' + esc(A.dinero(t.aPagar, m)) + '</b></div>' +
        '<div class="tarjeta"><span>Pagado</span><b class="ok">' + esc(A.dinero(t.pagado, m)) + '</b></div>' +
        '<div class="tarjeta"><span>Saldo pendiente</span><b class="' + (t.saldo > 0 ? 'mal' : 'ok') + '">' + esc(A.dinero(t.saldo, m)) + '</b></div>' +
        (t.aFavor ? '<div class="tarjeta"><span>Saldo a favor</span><b>' + esc(A.dinero(t.aFavor, m)) + '</b></div>' : '') + '</div>';
    }).join('');
    cuerpo += '<h2>Facturas</h2>' + tabla(['BL / Concepto', 'Tipo', 'Factura', 'Cliente', 'Importe', 'Pagado', 'Saldo', 'Estado'], filas.map((c) => [
      c.nombre + (c.tipo === 'otra' && c.acreedor ? ' — ' + c.acreedor : ''),
      c.tipo === 'otra' ? 'Otra cuenta' : 'BL', (c.factura || '—') + (c.fecha ? ' · ' + fechaCorta(c.fecha) : ''), c.cliente || '—',
      A.dinero(c.aPagar, c.moneda), c.pagado ? A.dinero(c.pagado, c.moneda) : '—', A.dinero(Math.max(c.saldo, 0), c.moneda),
      { html: '<span class="etq e-' + c.estado + '">' + esc(ESTADOS[c.estado]) + '</span>' },
    ]), [4, 5, 6]);
    const keys = new Set(filas.map((c) => c.key));
    const pagosVistos = [...pagos].filter((p) => !filtros.length || (p.aplicaciones || []).some((a) => keys.has(window.OmCuentasLogica.claveDe(a))))
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
    cuerpo += '<h2>Pagos registrados</h2>' + tabla(['Fecha', 'Importe', 'Referencia', 'Aplicado a', 'Saldo a favor'], pagosVistos.map((p) => [
      fechaCorta(p.fecha), A.dinero(p.importe, p.moneda), p.referencia || '—',
      (p.aplicaciones || []).map((a) => (a.nombre || a.bl) + ' (' + A.dinero(a.importe, p.moneda) + ')').join(', ') || 'Sin aplicar',
      p.sobrante ? A.dinero(p.sobrante, p.moneda) : '—',
    ]), [1, 4]);
    return { nombre: 'Om-cuentas-por-pagar-' + hoyArchivo() + '.pdf', horizontal: true, html: documento('Cuentas por pagar', 'Facturas por pagar, por moneda', filtros, cuerpo) };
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

  // ---------- Metas de eficiencia ----------
  function metas() {
    if (!window.OmMetas) return null;
    const { lista, limites, observaciones, COLOR_TXT } = window.OmMetas.reporte();
    const MM = window.OmMetasLogica;
    const nom = (v) => (v.buque ? v.buque + (v.viaje ? ' · ' + v.viaje : '') : v.key);
    const fc = (v) => { const d = MM.dia(v); return d ? d.toLocaleDateString('es-ES') : '—'; };
    const COL = { verde: '#166534', ambar: '#b45309', rojo: '#b91c1c', gris: '#9ca3af' };
    const sem = (t, txt) => ({ html: '<span class="etq" style="background:' + COL[t.color] + '">' + esc(txt || COLOR_TXT[t.color]) + '</span>' });
    let cuerpo = '<h2>Las tres metas</h2>' + tabla(['Meta', 'Objetivo'], MM.METAS.map((m) => [m.nombre, m.texto(limites[m.id])]));
    const ref = MM.referencia(lista);
    if (ref) cuerpo += '<p class="tenue">Semáforo de referencia: ' + esc(nom(ref)) + ' (viaje completado más reciente): ' +
      MM.METAS.map((m) => esc(m.nombre) + ' ' + ref.tramos[m.id].diasMax + ' d').join(' · ') + '.</p>';
    const fila = (v) => [nom(v), fc(v.llegada), v.conts.length + ' (' + v.extraidos + ' extr.)', ...MM.METAS.map((m) => {
      const t = v.tramos[m.id];
      return sem(t, t.estado === 'pendiente' ? 'Sin medir' : t.diasMax + ' d' + (t.quedan != null ? ' · quedan ' + t.quedan : '') + ' · ' + t.enMeta + '/' + t.total);
    })];
    const cab = ['Viaje', 'Llegada', 'Contenedores', ...MM.METAS.map((m) => m.nombre)];
    cuerpo += '<h2>Viajes en curso</h2>' + tabla(cab, lista.filter((v) => !v.completo && v.medido).map(fila));
    cuerpo += '<h2>Viajes completados</h2>' + tabla(cab, lista.filter((v) => v.completo).map(fila));
    const prox = lista.filter((v) => !v.completo && !v.medido);
    if (prox.length) cuerpo += '<h2>Próximos (sin medición)</h2><p>' + esc(prox.map((v) => nom(v) + ' (' + v.conts.length + ' cont.)').join(' · ')) + '</p>';
    cuerpo += '<h2>Observaciones</h2>' + tabla(['Fecha', 'Meta', 'Viaje', 'Nivel', 'Motivo', 'Responsable', '¿Depende de Beatriz?', 'Detalle'],
      observaciones.map((o) => [new Date(o.creado).toLocaleDateString('es-ES'), o.meta, o.viaje || '—', o.nivel, o.motivo, o.responsable || '—', o.depende, o.detalle || '—']));
    return { nombre: 'Om-metas-' + hoyArchivo() + '.pdf', horizontal: true, html: documento('Metas de eficiencia de importaciones', 'En días hábiles (sábado y domingo no cuentan)', [], cuerpo) };
  }

  // ---------- Parte de las 4 ----------
  function parte() {
    if (!window.OmParte) return null;
    const { r, fecha, clientes } = window.OmParte.reporte();
    const P = window.OmParteLogica;
    let cuerpo = '<div class="tarjetas">' + P.PUNTOS.map(([n, nom]) => '<div class="tarjeta"><span>' + n + ' · ' + esc(nom) + '</span><b>' + r.porPunto[n] + '</b></div>').join('') +
      '<div class="tarjeta"><span>Total en puerto</span><b class="mal">' + r.enPuerto + '</b></div><div class="tarjeta"><span>Total general</span><b>' + r.total + '</b></div></div>';
    const filasDe = (fs) => fs.map((f) => [f.producto || 'Carga', f.bl, f.cliente || '—', f.buque ? f.buque + (f.viaje ? ' / ' + f.viaje : '') : '—', f.punto === 10 ? P.fechaCorta(f.eta) || '—' : f.manifiesto || '—', f.conts.length + ': ' + f.conts.join(', '), f.nota || '—']);
    for (const [n, nom] of P.PUNTOS) {
      const fs = r.filas.filter((f) => f.punto === n);
      cuerpo += '<h2>' + n + '. ' + esc(nom) + ' — ' + r.porPunto[n] + ' contenedor(es)</h2>';
      const filas = filasDe(fs);
      if (n === 10) r.sinSet.forEach((b) => filas.push([b.producto || 'Carga', b.numero ? 'booking ' + b.numero : b.bl, b.cliente || '—', b.buque ? b.buque + (b.viaje ? ' / ' + b.viaje : '') : '—', P.fechaCorta(b.eta) || '—', 'sin set', b.estado || '—']));
      if (filas.length) cuerpo += tabla(['Carga', 'BL', 'Cliente', 'Buque / viaje', n === 10 ? 'ETA' : 'Manifiesto', 'Contenedores', 'Motivo / nota'], filas);
    }
    if (r.sinClasificar) cuerpo += '<h2 class="alerta">En puerto sin clasificar — ' + r.sinClasificar + ' contenedor(es)</h2>' + tabla(['Carga', 'BL', 'Cliente', 'Buque / viaje', 'Manifiesto', 'Contenedores', 'Nota'], filasDe(r.filas.filter((f) => f.punto === 0)));
    cuerpo += '<p><b>TOTAL DE CONTENEDORES EN PUERTO: ' + r.enPuerto + '. TOTAL GENERAL: ' + r.total + '.</b></p>';
    return { nombre: 'Parte-importaciones-' + hoyArchivo() + '.pdf', horizontal: true, html: documento('Estado de situación de importaciones — 4:00 p.m.', fecha, clientes.length ? ['Clientes: ' + clientes.join(', ')] : [], cuerpo) };
  }

  // ---------- Conciliaciones (para firmar) ----------
  const fcR = (v) => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : '—'; };
  const totalR = (cif) => Object.entries(cif).map(([m, v]) => A.dinero(v, m)).join(' · ') || '—';
  function firmasHTML(c) {
    const st = c.estado === 'cerrada' ? 'Firmado' + (c.fechaFirma ? ' · ' + fcR(c.fechaFirma) : '') : '';
    return '<div class="firmas">' + c.firmantes.map((f) => '<div class="firma"><div class="raya"></div><b>' + esc(f.nombre) + '</b><span>' + esc(f.cargo) + '</span>' + (st ? '<i>' + esc(st) + '</i>' : '') + '</div>').join('') + '</div>' +
      '<style>.firmas{display:flex;gap:40px;margin-top:40px}.firma{flex:1;text-align:center;font-size:10px}.firma .raya{border-top:1px solid #1a1a1a;margin:40px 10px 6px}.firma span{display:block;color:#5f6b7a}.firma i{display:block;color:#14532d;font-style:normal;font-weight:700;margin-top:4px}</style>';
  }
  function concEconomia() {
    if (!window.OmConciliaciones) return null;
    const r = window.OmConciliaciones.reporte('economia');
    const c = r.m.economia;
    const incl = r.eco.filas.filter((f) => !f.excluido);
    let cuerpo = (c.estado !== 'cerrada' ? '<p class="alerta"><b>BORRADOR — pendiente de revisión y firmas</b></p>' : '') +
      '<div class="tarjetas"><div class="tarjeta"><span>Contenedores</span><b>' + r.eco.incluidos + '</b></div><div class="tarjeta"><span>Facturas</span><b>' + r.eco.facturas + '</b></div><div class="tarjeta"><span>CIF total</span><b>' + esc(totalR(r.eco.cif)) + '</b></div></div>' +
      tabla(['No.', 'Factura', 'BL', 'Contenedor', 'Producto', 'Contrato', 'Cantidad', 'F. extracción', 'CIF'], incl.map((f, i) => [i + 1, f.factura || '—', f.bl, f.codigo, f.producto || '—', f.contrato || '—', f.cantidad || '—', fcR(f.extraccion), f.cif == null ? '—' : A.dinero(f.cif, f.moneda)]), [0, 8]) +
      '<p class="tenue">El CIF corresponde a la factura de cada embarque y se repite en sus contenedores; el total cuenta cada factura una sola vez. Extracción certificada por el portal del Mariel.</p>';
    const exc = r.eco.filas.filter((f) => f.excluido);
    if (exc.length) cuerpo += '<h2>Excluidos — ' + exc.length + ' contenedor(es)</h2>' + tabla(['Contenedor', 'BL', 'Factura', 'F. extracción', 'Motivo'], exc.map((f) => [f.codigo, f.bl, f.factura || '—', fcR(f.extraccion), f.excluido]));
    if (c.notas) cuerpo += '<h2>Notas del mes</h2><p>' + esc(c.notas).replace(/\n/g, '<br>') + '</p>';
    cuerpo += firmasHTML(c);
    return { nombre: 'Conciliacion-contenedores-extraidos-' + r.mes + '.pdf', horizontal: true, html: documento('Conciliación de contenedores extraídos', 'Mes de ' + r.nombreMes.toLowerCase(), r.clientes.length ? ['Clientes: ' + r.clientes.join(', ')] : [], cuerpo) };
  }
  function concLiana() {
    if (!window.OmConciliaciones) return null;
    const r = window.OmConciliaciones.reporte('liana');
    const c = r.m.liana;
    const cl = r.clientes.length ? r.clientes.join(', ') : 'todos los clientes';
    let cuerpo = (c.estado !== 'cerrada' ? '<p class="alerta"><b>BORRADOR — pendiente de revisión y firmas</b></p>' : '') +
      tabla(['No.', 'Factura', 'BL', 'Fecha', 'Producto', 'Contrato', 'Cont.', 'CIF'], r.lia.filas.map((f, i) => [i + 1, f.factura || '—', f.bl, fcR(f.fecha || f.fechaSet), f.producto || '—', f.contrato || '—', f.conts == null ? '—' : f.conts, f.cif == null ? '—' : A.dinero(f.cif, f.moneda)]), [0, 6, 7]) +
      '<h2>Resumen</h2><p>Facturas: <b>' + r.lia.facturas + '</b> · Contenedores: <b>' + r.lia.conts + '</b> · Total CIF: <b>' + esc(totalR(r.lia.cif)) + '</b></p>' +
      '<p class="tenue">Sets finales del mes: la fecha es la de la última versión corregida con la que se pudo trabajar. Los montos CIF incluyen flete, THCD y seguro.</p>';
    if (r.cot.conTexto) cuerpo += '<h2>Cotejo con la relación de Unico Freightways</h2><p>' + r.cot.coinciden + ' coinciden · ' + r.cot.difieren + ' con CIF distinto · ' + r.cot.soloOm + ' solo en Om · ' + r.cot.soloLiana.length + ' solo en la de Liana.</p>' +
      (r.cot.difieren || r.cot.soloLiana.length ? tabla(['Factura', 'BL', 'CIF Om', 'CIF Liana', 'Estado'], [
        ...r.cot.om.filter((f) => f.estado !== 'coincide').map((f) => [f.factura, f.bl, f.cif == null ? '—' : A.dinero(f.cif, f.moneda), f.cifLiana == null ? '—' : A.dinero(f.cifLiana, f.moneda), f.estado === 'difiere' ? 'CIF distinto' : f.estado === 'solo-om' ? 'Solo en Om' : 'Sin monto']),
        ...r.cot.soloLiana.map((s) => [s.factura, s.bl || '—', '—', s.cifLiana == null ? '—' : A.dinero(s.cifLiana, 'USD'), 'Solo en la de Liana'])]) : '');
    if (c.notas) cuerpo += '<h2>Observaciones</h2><p>' + esc(c.notas).replace(/\n/g, '<br>') + '</p>';
    cuerpo += firmasHTML(c);
    return { nombre: 'Relacion-importaciones-' + r.mes + '.pdf', horizontal: true, html: documento('Relación de importaciones — ' + r.nombreMes, 'Único Freightways FL, LLC · Cliente final: ' + cl, [], cuerpo) };
  }

  const GENERADORES = { extractos, historial, contenedores, cuentas, calendario, metas, parte, concEconomia, concLiana };

  async function generar(seccion) {
    const r = GENERADORES[seccion] && GENERADORES[seccion]();
    if (!r) { A.aviso('No hay nada que poner en el reporte'); return; }
    if (await window.om.guardarPDF(r)) A.aviso('PDF guardado');
  }

  document.querySelectorAll('[data-pdf]').forEach((b) => b.addEventListener('click', () => generar(b.dataset.pdf)));
  window.OmReportes = { generar, GENERADORES };
})();
