/* Om — pantalla de Conciliaciones de cierre de mes.
 * Con Economía (lo extraído, por fecha de extracción) y con Liana de Unico Freightways
 * (la documentación, por la fecha del set final). Filtro de uno o varios clientes.
 */
(function () {
  'use strict';
  const A = window.OmApp;
  const C = window.OmConcLogica;
  const { el, $ } = A;
  const datos = () => A.estado.datos;
  const hoyMes = () => { const d = new Date(); d.setMonth(d.getMonth() - (d.getDate() < 10 ? 1 : 0)); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const est = { mes: hoyMes(), tab: 'economia' };
  const FIRMAS = {
    economia: [['Arq. Beatriz Aguila Cueto', 'Dtra de Importaciones MPM ONBAZAR'], ['Lic. Dariel Rojas Ledesma', 'Contabilidad y Finanzas — Económico']],
    liana: [['Liana Simón', 'Especialista, Único Freightways FL, LLC'], ['Arq. Beatriz Aguila Cueto', 'Dtra de Importaciones MPM ONBAZAR']],
  };
  const conc = () => {
    const d = datos();
    d.conciliaciones = d.conciliaciones || {};
    const m = (d.conciliaciones[est.mes] = d.conciliaciones[est.mes] || {});
    m.clientes = m.clientes || [];
    for (const k of ['economia', 'liana']) {
      m[k] = m[k] || {};
      m[k].firmantes = m[k].firmantes || FIRMAS[k].map(([nombre, cargo]) => ({ nombre, cargo }));
      m[k].estado = m[k].estado || 'borrador';
    }
    m.economia.excluidos = m.economia.excluidos || {};
    m.liana.texto = m.liana.texto || '';
    return m;
  };
  const guardar = () => A.guardar({ conciliaciones: datos().conciliaciones });
  const nombreMes = (m) => { const [a, mm] = m.split('-'); const t = new Date(+a, +mm - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); };
  const fc = (v) => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : '—'; };
  const dinero = (v, m) => (v == null ? '—' : A.dinero(v, m));
  const totalTxt = (cif) => Object.keys(cif).length ? Object.entries(cif).map(([m, v]) => A.dinero(v, m)).join(' · ') : '—';

  const calcular = () => {
    const m = conc();
    const base = { extractos: datos().extractos, contenedores: datos().contenedores, mes: est.mes, clientes: m.clientes, productoCorto: window.OmBL.productoCorto };
    const eco = C.economia({ ...base, excluidos: m.economia.excluidos });
    const lia = C.liana(base);
    return { m, eco, lia, cot: C.cotejarLiana(lia.filas, m.liana.texto), al: C.alcance(eco, lia) };
  };

  // ---------- filtro de clientes (varios) ----------
  function pintarClientes(m) {
    const opciones = [...A.clientesConocidos(), C.SIN_CLIENTE];
    $('#cc-clientes').replaceChildren(
      el('button', { class: 'pt-chip' + (m.clientes.length ? '' : ' activo'), type: 'button', text: 'Todos los clientes', onclick: () => { m.clientes = []; guardar(); pintar(); } }),
      ...opciones.map((c) => el('label', { class: 'pt-chip' + (m.clientes.includes(c) ? ' activo' : '') }, [
        el('input', { type: 'checkbox', checked: m.clientes.includes(c), onchange: (e) => { m.clientes = e.target.checked ? [...m.clientes, c] : m.clientes.filter((x) => x !== c); guardar(); pintar(); } }),
        el('span', { text: c === C.SIN_CLIENTE ? 'Sin cliente' : c }),
      ])),
    );
  }

  // Contrato del BL (se guarda en el BL y vale para todos los meses).
  function inputContrato(bl, valor) {
    const inp = el('input', { type: 'text', class: 'cc-contrato', value: valor || '', placeholder: 'Contrato', 'aria-label': 'Contrato del BL ' + bl });
    inp.addEventListener('change', () => {
      const x = datos().extractos.find((e) => String(e.datos.bl).toUpperCase() === bl);
      if (x) { x.contrato = inp.value.trim(); A.guardar({ extractos: datos().extractos }); pintar(); }
    });
    return inp;
  }

  // Estado, firmas y notas de una conciliación.
  function bloqueCierre(k) {
    const c = conc()[k];
    const sel = el('select', { 'aria-label': 'Estado' }, [['borrador', 'Borrador — pendiente de revisión y firmas'], ['enviada', 'Enviada, pendiente de firma'], ['cerrada', 'Cerrada y firmada']]
      .map(([v, t]) => el('option', { value: v, text: t, selected: c.estado === v })));
    sel.addEventListener('change', () => { c.estado = sel.value; if (sel.value === 'cerrada' && !c.fechaFirma) c.fechaFirma = new Date().toISOString().slice(0, 10); guardar(); pintar(); });
    const fecha = el('input', { type: 'date', value: c.fechaFirma || '', 'aria-label': 'Fecha de firma' });
    fecha.addEventListener('change', () => { c.fechaFirma = fecha.value; guardar(); });
    const notas = el('textarea', { rows: '2', placeholder: 'Notas del mes (confirmaciones, documentación faltante, aclaraciones…)', 'aria-label': 'Notas del mes' });
    notas.value = c.notas || '';
    notas.addEventListener('change', () => { c.notas = notas.value; guardar(); });
    const firmas = c.firmantes.map((f, i) => {
      const n = el('input', { type: 'text', value: f.nombre, 'aria-label': 'Firmante ' + (i + 1) });
      const cg = el('input', { type: 'text', value: f.cargo, 'aria-label': 'Cargo del firmante ' + (i + 1) });
      n.addEventListener('change', () => { f.nombre = n.value; guardar(); });
      cg.addEventListener('change', () => { f.cargo = cg.value; guardar(); });
      return el('div', { class: 'cc-firma' }, [n, cg]);
    });
    return el('div', { class: 'cc-cierre' }, [
      el('label', { class: 'campo' }, [el('span', { text: 'Estado' }), sel]),
      el('label', { class: 'campo' }, [el('span', { text: 'Fecha de firma' }), fecha]),
      el('div', { class: 'cc-firmas' }, firmas),
      el('label', { class: 'campo cc-notas' }, [el('span', { text: 'Notas del mes' }), notas]),
    ]);
  }

  // ---------- Con Economía ----------
  function pintarEconomia(r) {
    const { m, eco } = r;
    const filas = eco.filas.map((f, i) => {
      const incl = el('input', { type: 'checkbox', checked: !f.excluido, 'aria-label': 'Incluir ' + f.codigo });
      const motivo = el('input', { type: 'text', class: 'cc-motivo', value: f.excluido, placeholder: 'Motivo de la exclusión', hidden: !f.excluido, 'aria-label': 'Motivo de excluir ' + f.codigo });
      incl.addEventListener('change', () => {
        if (incl.checked) delete m.economia.excluidos[f.codigo];
        else m.economia.excluidos[f.codigo] = 'No es destino del cliente';
        guardar(); pintar();
      });
      motivo.addEventListener('change', () => { m.economia.excluidos[f.codigo] = motivo.value.trim() || 'Excluido'; guardar(); });
      return el('tr', { class: f.excluido ? 'cc-excluido' : '' }, [
        el('td', { class: 'num', text: String(i + 1) }), el('td', {}, [incl]), el('td', { text: f.factura || '—' }), el('td', { text: f.bl }),
        el('td', { class: 'mono', text: f.codigo }), el('td', { text: f.producto || '—' }), el('td', { text: (f.cliente || '—') + (f.equipo ? ' · equipo: ' + f.equipo : '') }),
        el('td', {}, [inputContrato(f.bl, f.contrato)]), el('td', { text: f.cantidad || '—' }), el('td', { text: fc(f.extraccion) }),
        el('td', { class: 'num', text: dinero(f.cif, f.moneda) }), el('td', {}, [motivo]),
      ]);
    });
    $('#cc-eco').replaceChildren(...[
      el('div', { class: 'cc-stats' }, [
        el('div', {}, [el('b', { text: String(eco.incluidos) }), el('span', { text: 'contenedores incluidos' + (eco.excluidos ? ' · ' + eco.excluidos + ' excluido(s)' : '') })]),
        el('div', {}, [el('b', { text: String(eco.facturas) }), el('span', { text: 'facturas (cada una cuenta una vez)' })]),
        el('div', {}, [el('b', { text: totalTxt(eco.cif) }), el('span', { text: 'CIF total' })]),
      ]),
      eco.sinCif.length ? el('p', { class: 'aviso', text: '⚠ Sin CIF registrado: BL ' + [...new Set(eco.sinCif)].join(', ') + '. Ponlo en el historial o revisa su set.' }) : null,
      eco.filas.length ? el('div', { class: 'cu-scroll' }, [el('table', { class: 'ct-tabla cc-tabla' }, [
        el('thead', {}, [el('tr', {}, ['No.', 'Incluir', 'Factura', 'BL', 'Contenedor', 'Producto', 'Cliente', 'Contrato', 'Cantidad', 'F. extracción', 'CIF', 'Exclusión'].map((h) => el('th', { text: h })))]),
        el('tbody', {}, filas),
      ])]) : el('p', { class: 'tenue', text: 'Ningún contenedor extraído en ' + nombreMes(est.mes).toLowerCase() + ' (con el filtro de clientes). Las fechas de extracción salen de Contenedores.' }),
      bloqueCierre('economia'),
    ].filter(Boolean));
  }

  // ---------- Con Liana ----------
  const ESTADO_COT = { coincide: ['ok', '✔ coincide'], difiere: ['mal', '✖ CIF distinto'], 'solo-om': ['alerta', 'no está en la de Liana'], 'sin-monto': ['tenue', 'sin monto que comparar'] };
  function pintarLiana(r) {
    const { m, lia, cot } = r;
    const porFactura = new Map(cot.om.map((f) => [f.factura + '|' + f.bl, f]));
    const filas = lia.filas.map((f, i) => {
      const c = porFactura.get(f.factura + '|' + f.bl);
      const e = cot.conTexto && c ? ESTADO_COT[c.estado] : null;
      return el('tr', {}, [
        el('td', { class: 'num', text: String(i + 1) }), el('td', { text: f.factura || '— sin factura en el set' }), el('td', { text: f.bl }), el('td', { text: fc(f.fecha || f.fechaSet) }),
        el('td', { text: f.producto || '—' }), el('td', { text: (f.cliente || '—') + (f.equipo ? ' · equipo: ' + f.equipo : '') }), el('td', {}, [inputContrato(f.bl, f.contrato)]), el('td', { class: 'num', text: f.conts == null ? '—' : String(f.conts) }),
        el('td', { class: 'num', text: dinero(f.cif, f.moneda) }), el('td', { text: fc(f.fechaSet) }),
        el('td', {}, e ? [el('span', { class: 'nota ' + e[0], text: e[1] + (c.estado === 'difiere' ? ' (Liana ' + A.dinero(c.cifLiana, f.moneda) + ')' : '') })] : [el('span', { class: 'tenue', text: cot.conTexto ? '—' : 'pega la de Liana' })]),
      ]);
    });
    const texto = el('textarea', { rows: '5', class: 'cc-texto', placeholder: 'Pega aquí la relación que manda Liana (o suelta su PDF): una línea por factura con su número y su CIF.' });
    texto.value = m.liana.texto;
    texto.addEventListener('change', () => { m.liana.texto = texto.value; guardar(); pintar(); });
    const archivo = el('input', { type: 'file', accept: '.pdf,.txt,.csv', hidden: true });
    archivo.addEventListener('change', async () => {
      const f = archivo.files[0]; archivo.value = '';
      if (!f) return;
      const t = /\.pdf$/i.test(f.name) ? await window.OmPDF.textoDePDF(await f.arrayBuffer()) : await f.text();
      m.liana.texto = t; guardar(); pintar(); A.aviso('Relación de Liana leída: ' + f.name);
    });
    $('#cc-lia').replaceChildren(...[
      el('div', { class: 'cc-stats' }, [
        el('div', {}, [el('b', { text: String(lia.facturas) }), el('span', { text: 'facturas de los sets finales del mes' })]),
        el('div', {}, [el('b', { text: String(lia.conts) }), el('span', { text: 'contenedores' })]),
        el('div', {}, [el('b', { text: totalTxt(lia.cif) }), el('span', { text: 'CIF total' })]),
      ]),
      lia.filas.length ? el('div', { class: 'cu-scroll' }, [el('table', { class: 'ct-tabla cc-tabla' }, [
        el('thead', {}, [el('tr', {}, ['No.', 'Factura', 'BL', 'Fecha', 'Producto', 'Cliente', 'Contrato', 'Cont.', 'CIF', 'Set final', 'Relación de Liana'].map((h) => el('th', { text: h })))]),
        el('tbody', {}, filas),
      ])]) : el('p', { class: 'tenue', text: 'Ningún set con su versión final en ' + nombreMes(est.mes).toLowerCase() + ' (con el filtro de clientes).' }),
      el('h3', { class: 'cu-h2', text: 'Cotejo con la relación de Liana' }),
      el('div', { class: 'fila' }, [el('label', { class: 'sec peq' }, ['📎 Cargar su PDF o archivo', archivo])]),
      texto,
      cot.conTexto ? el('p', { class: 'cc-resumen-cot', text: cot.coinciden + ' coinciden · ' + cot.difieren + ' con CIF distinto · ' + cot.soloOm + ' solo en Om · ' + cot.soloLiana.length + ' solo en la de Liana' + (cot.sinMonto ? ' · ' + cot.sinMonto + ' sin monto' : '') }) : null,
      cot.soloLiana.length ? el('div', { class: 'aviso' }, [el('b', { text: 'Solo en la relación de Liana: ' }), document.createTextNode(cot.soloLiana.map((s) => s.factura + (s.bl ? ' (BL ' + s.bl + ')' : '') + (s.cifLiana != null ? ' ' + A.dinero(s.cifLiana, 'USD') : '')).join(' · '))]) : null,
      bloqueCierre('liana'),
    ].filter(Boolean));
  }

  // ---------- diferencia de alcance ----------
  function pintarAlcance(r) {
    const { al } = r;
    $('#cc-alcance').replaceChildren(
      el('div', { class: 'cc-stats' }, [
        el('div', {}, [el('b', { text: al.conts.economia + ' / ' + al.conts.liana }), el('span', { text: 'contenedores: extraídos (Economía) / documentación (Liana)' })]),
        ...Object.entries(al.cif).map(([mon, v]) => el('div', {}, [el('b', { text: A.dinero(v.diferencia, mon) }), el('span', { text: 'diferencia de CIF: ' + A.dinero(v.economia, mon) + ' extraído frente a ' + A.dinero(v.liana, mon) + ' documentado' })])),
        el('div', {}, [el('b', { text: String(al.compartidas.length) }), el('span', { text: 'facturas en las dos' })]),
      ]),
      el('p', { class: 'tenue', text: (al.soloEconomia.length ? 'Extraídas este mes con el set de otro mes: ' + al.soloEconomia.join(', ') + '. ' : '') + (al.soloLiana.length ? 'Documentadas este mes, aún sin extraer en el mes: ' + al.soloLiana.join(', ') + '.' : '') }),
    );
  }

  function pintar() {
    const r = calcular();
    $('#cc-mes').value = est.mes;
    pintarClientes(r.m);
    document.querySelectorAll('.cc-tab').forEach((b) => b.classList.toggle('activo', b.dataset.tab === est.tab));
    $('#cc-panel-eco').hidden = est.tab !== 'economia';
    $('#cc-panel-lia').hidden = est.tab !== 'liana';
    pintarEconomia(r);
    pintarLiana(r);
    pintarAlcance(r);
  }

  function reporte(tipo) {
    const r = calcular();
    return { ...r, tipo, mes: est.mes, nombreMes: nombreMes(est.mes), clientes: r.m.clientes.map((c) => (c === C.SIN_CLIENTE ? 'Sin cliente' : c)) };
  }

  $('#cc-mes').addEventListener('change', (e) => { if (e.target.value) { est.mes = e.target.value; pintar(); } });
  document.querySelectorAll('.cc-tab').forEach((b) => b.addEventListener('click', () => { est.tab = b.dataset.tab; pintar(); }));

  window.OmConciliaciones = { pintar, reporte };
})();
