/* Om — pantalla de Cuentas por pagar a la importadora.
 * Cada BL debe CIF × % (6 por defecto). Se sube el comprobante (PDF o foto),
 * se registra el pago y se aplica a los BL, rebajando su saldo.
 */
(function () {
  'use strict';
  const A = window.OmApp;
  const L = window.OmCuentasLogica;
  const { el, $ } = A;

  const ESTADOS = { pendiente: 'Pendiente', parcial: 'Parcial', pagado: 'Pagado', 'sin-cif': 'Sin CIF' };
  const pago = { archivo: null, ruta: '', urlVista: '', leido: null }; // comprobante en curso

  const datos = () => A.estado.datos;
  const deudas = () => (datos().deudas = datos().deudas || []);
  const cuentas = () => L.estadoCuentas(datos().extractos, datos().pagos, A.porcentaje(), deudas());
  const aplicadoA = (p, c) => (p.aplicaciones || []).filter((a) => L.claveDe(a) === c.key);
  const hoy = () => new Date().toISOString().slice(0, 10);
  const fechaCorta = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');

  // ---------- resumen ----------
  function pintarResumen(lista) {
    const t = L.totales(lista, datos().pagos);
    const monedas = Object.keys(t).length ? Object.keys(t) : ['USD'];
    $('#cu-resumen').replaceChildren(...monedas.map((m) => {
      const x = t[m] || { aPagar: 0, pagado: 0, saldo: 0, aFavor: 0, sinCif: 0 };
      return el('div', { class: 'cu-tarjeta' }, [
        el('div', { class: 'cu-moneda', text: m }),
        el('div', { class: 'cu-dato' }, [el('span', { text: 'Total a pagar' }), el('b', { text: A.dinero(x.aPagar, m) })]),
        el('div', { class: 'cu-dato' }, [el('span', { text: 'Pagado' }), el('b', { class: 'ok', text: A.dinero(x.pagado, m) })]),
        el('div', { class: 'cu-dato grande' }, [el('span', { text: 'Saldo pendiente' }), el('b', { class: x.saldo > 0 ? 'mal' : 'ok', text: A.dinero(x.saldo, m) })]),
        x.aFavor ? el('div', { class: 'cu-dato' }, [el('span', { text: 'Saldo a favor' }), el('b', { text: A.dinero(x.aFavor, m) })]) : null,
        x.sinCif ? el('button', { class: 'sec peq alerta', text: '⚠ ' + x.sinCif + ' BL sin CIF', onclick: () => { $('#cu-estado').value = 'sin-cif'; pintarTabla(); } }) : null,
      ]);
    }));
  }

  // ---------- tabla de cuentas por BL ----------
  function guardarCif(id, valor, moneda) {
    const x = datos().extractos.find((y) => y.id === id);
    if (!x) return;
    const pct = x.cif && x.cif.pct != null ? x.cif.pct : A.porcentaje();
    x.cif = { ...(x.cif || {}), valor, moneda, pct, manual: true };
    x.actualizado = Date.now();
    A.guardar({ extractos: datos().extractos });
    pintar();
  }

  function pintarTabla() {
    const lista = cuentas();
    const cliente = $('#cu-cliente').value;
    const est = $('#cu-estado').value;
    const q = $('#cu-buscar').value.trim().toUpperCase();
    const filas = lista.filter((c) =>
      (!cliente || (cliente === '__sin__' ? !c.cliente : c.cliente === cliente)) &&
      (!est || (est === 'debe' ? (c.estado === 'pendiente' || c.estado === 'parcial') : c.estado === est)) &&
      (!q || c.nombre.toUpperCase().includes(q) || (c.acreedor || '').toUpperCase().includes(q) || (c.factura || '').toUpperCase().includes(q)));
    const cuerpo = $('#cu-tabla tbody');
    if (!filas.length) {
      cuerpo.replaceChildren(el('tr', {}, [el('td', { colspan: '9', class: 'vacio', text: lista.length ? 'Nada coincide con el filtro.' : 'Aún no hay BL guardados. Guarda un extracto o un expediente y aparecerá aquí.' })]));
      return;
    }
    cuerpo.replaceChildren(...filas.map((c) => {
      if (c.deudaId) return filaDeuda(c);
      const inp = el('input', { type: 'text', inputmode: 'decimal', class: 'cu-cif' + (c.valor ? '' : ' falta'), value: c.valor ? String(c.valor).replace('.', ',') : '', placeholder: 'Poner CIF', 'aria-label': 'Valor CIF del BL ' + c.bl });
      const mon = el('select', { 'aria-label': 'Moneda del BL ' + c.bl }, window.OmBL.MONEDAS.map((m) => el('option', { value: m, text: m, selected: m === c.moneda })));
      const confirmar = () => {
        const v = window.OmBL.aNumero(inp.value);
        if ((v || null) === (c.valor || null) && mon.value === c.moneda) return;
        if (c.pagado > 0 && v != null && window.OmBL.comision(v, c.pct) < c.pagado - 0.005 &&
          !confirm('Con ese CIF el BL ' + c.bl + ' quedaría pagado de más. ¿Seguro?')) { inp.value = c.valor ? String(c.valor).replace('.', ',') : ''; return; }
        guardarCif(c.id, v && v > 0 ? v : null, mon.value);
      };
      inp.addEventListener('change', confirmar);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
      mon.addEventListener('change', confirmar);
      const pagosBL = datos().pagos.filter((p) => aplicadoA(p, c).length);
      return el('tr', { class: 'cu-' + c.estado }, [
        el('td', {}, [el('b', { text: c.bl }), c.deCarga ? el('div', { class: 'cu-etq-fila' }, [el('span', { class: 'etq', text: 'Carga inicial: sin deuda' })]) : null]),
        el('td', { text: c.cliente || '—', class: c.cliente ? '' : 'tenue' }),
        el('td', { class: 'cu-cif-celda' }, [inp, mon]),
        el('td', { class: 'num', text: c.pct == null ? '—' : c.pct + '%' }),
        el('td', { class: 'num', text: A.dinero(c.aPagar, c.moneda) }),
        el('td', { class: 'num', text: c.pagado ? A.dinero(c.pagado, c.moneda) : '—', title: detallePagos(c, pagosBL) }),
        el('td', { class: 'num', text: c.saldo == null ? '—' : A.dinero(Math.max(c.saldo, 0), c.moneda) }),
        el('td', {}, [el('span', { class: 'cu-estado ' + c.estado, text: ESTADOS[c.estado] })]),
        el('td', {}, [c.saldo > 0.005 ? el('button', { class: 'sec peq', text: 'Pagar', onclick: () => marcarParaPagar(c) }) : null]),
      ]);
    }));
  }

  function detallePagos(c, pagosDe) {
    return pagosDe.map((p) => fechaCorta(p.fecha) + ' · ' + (p.referencia || 's/ref') + ' · ' + A.dinero(aplicadoA(p, c).reduce((t, a) => t + a.importe, 0), p.moneda)).join('\n');
  }

  // Fila de un saldo inicial de BL o de otra cuenta por pagar: el importe se edita directamente.
  function filaDeuda(c) {
    const d = deudas().find((x) => x.id === c.deudaId);
    const imp = el('input', { type: 'text', inputmode: 'decimal', class: 'cu-cif', value: String(c.aPagar).replace('.', ','), 'aria-label': 'Importe adeudado de ' + c.nombre });
    const mon = el('select', { 'aria-label': 'Moneda de ' + c.nombre }, window.OmBL.MONEDAS.map((m) => el('option', { value: m, text: m, selected: m === c.moneda })));
    const confirmar = () => {
      const v = window.OmBL.aNumero(imp.value);
      if (!v || v <= 0) { A.aviso('Importe no válido'); imp.value = String(c.aPagar).replace('.', ','); return; }
      if (v === c.aPagar && mon.value === c.moneda) return;
      if (c.pagado && mon.value !== c.moneda) { A.aviso('Tiene pagos en ' + c.moneda + ': no se puede cambiar la moneda'); mon.value = c.moneda; return; }
      d.importe = v; d.moneda = mon.value; d.actualizado = Date.now(); d.editadoAMano = true;
      A.guardar({ deudas: deudas() });
      pintar();
    };
    imp.addEventListener('change', confirmar);
    imp.addEventListener('keydown', (e) => { if (e.key === 'Enter') imp.blur(); });
    mon.addEventListener('change', confirmar);
    const pagosDe = datos().pagos.filter((p) => aplicadoA(p, c).length);
    const sub = c.tipo === 'otra'
      ? [c.acreedor, c.factura && 'Fac. ' + c.factura, c.fecha && fechaCorta(c.fecha)].filter(Boolean).join(' · ')
      : (c.concepto || 'Saldo inicial');
    return el('tr', { class: 'cu-' + c.estado }, [
      el('td', {}, [el('b', { text: c.nombre }), el('div', { class: 'cu-etq-fila' }, [
        el('span', { class: 'etq', text: c.tipo === 'otra' ? 'Otra cuenta' : 'Saldo inicial' }),
        sub ? el('span', { class: 'tenue', text: ' ' + sub }) : null,
        c.documento ? el('button', { class: 'enlace', text: '📄', title: 'Ver factura', onclick: () => window.om.abrirComprobante(c.documento.ruta) }) : null,
      ])]),
      el('td', { text: c.cliente || '—', class: c.cliente ? '' : 'tenue' }),
      el('td', { class: 'cu-cif-celda tenue', text: c.valor ? 'CIF ' + A.dinero(c.valor, c.moneda) : '—' }),
      el('td', { class: 'num', text: '—' }),
      el('td', { class: 'cu-cif-celda' }, [imp, mon]),
      el('td', { class: 'num', text: c.pagado ? A.dinero(c.pagado, c.moneda) : '—', title: detallePagos(c, pagosDe) }),
      el('td', { class: 'num', text: A.dinero(Math.max(c.saldo, 0), c.moneda) }),
      el('td', {}, [el('span', { class: 'cu-estado ' + c.estado, text: ESTADOS[c.estado] })]),
      el('td', { class: 'ct-acc' }, [
        c.saldo > 0.005 ? el('button', { class: 'sec peq', text: 'Pagar', onclick: () => marcarParaPagar(c) }) : null,
        el('button', { class: 'sec peq icono', text: '✕', title: 'Quitar esta cuenta', 'aria-label': 'Quitar ' + c.nombre, onclick: () => {
          if (c.pagado) { A.aviso('Tiene pagos aplicados: borra antes esos pagos'); return; }
          if (!confirm('¿Quitar la cuenta «' + c.nombre + '» de ' + A.dinero(c.aPagar, c.moneda) + '?')) return;
          datos().deudas = deudas().filter((x) => x.id !== d.id);
          A.guardar({ deudas: datos().deudas });
          pintar();
        } }),
      ]),
    ]);
  }

  // ---------- añadir deuda: saldo inicial de BL u otra cuenta ----------
  const nueva = { documento: null };
  function modoDeuda() {
    const otra = $('#dd-tipo').value === 'otra';
    document.querySelectorAll('.dd-bl').forEach((n) => { n.hidden = otra; });
    document.querySelectorAll('.dd-otra').forEach((n) => { n.hidden = !otra; });
  }
  function calcularDesdeCif() {
    const cif = window.OmBL.aNumero($('#dd-cif').value);
    if (cif) $('#dd-importe').value = String(window.OmBL.comision(cif, A.porcentaje())).replace('.', ',');
    $('#dd-cif-nota').textContent = cif ? A.porcentaje() + '% de ' + A.dinero(cif, $('#dd-moneda').value) : '';
  }
  async function facturaDeuda(files) {
    const f = [...files][0];
    if (!f) return;
    if (!/\.pdf$/i.test(f.name)) { $('#dd-aviso').textContent = 'La factura debe ser PDF.'; return; }
    $('#dd-tipo').value = 'otra'; modoDeuda();
    nueva.documento = { archivo: f, ruta: window.om.rutaDeArchivo(f) };
    const texto = await window.OmPDF.textoDePDF(await f.arrayBuffer());
    const r = L.leerFactura(texto);
    if (r.importe) $('#dd-importe').value = String(r.importe).replace('.', ',');
    if (r.moneda) $('#dd-moneda').value = r.moneda;
    if (r.fecha) $('#dd-fecha').value = r.fecha;
    if (r.factura) $('#dd-factura').value = r.factura;
    if (!$('#dd-concepto').value) $('#dd-concepto').value = r.factura ? 'Factura ' + r.factura : f.name.replace(/\.pdf$/i, '');
    $('#dd-doc').textContent = '📄 ' + f.name;
    const leidos = [r.importe && 'importe', r.fecha && 'fecha', r.factura && 'nº de factura'].filter(Boolean);
    $('#dd-aviso').textContent = leidos.length ? 'Leído de la factura: ' + leidos.join(', ') + '. Revisa el concepto y añade.' : 'No pude leer la factura: completa los datos.';
  }
  async function añadirDeuda() {
    const av = $('#dd-aviso');
    const otra = $('#dd-tipo').value === 'otra';
    const importe = window.OmBL.aNumero($('#dd-importe').value);
    const moneda = $('#dd-moneda').value;
    if (!importe || importe <= 0) { av.textContent = 'Falta el importe adeudado.'; return; }
    const d = { id: 'DEUDA-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), creado: Date.now(), importe, moneda };
    if (otra) {
      const concepto = $('#dd-concepto').value.trim();
      if (!concepto) { av.textContent = 'Escribe el concepto.'; return; }
      Object.assign(d, { tipo: 'otra', concepto, acreedor: $('#dd-acreedor').value.trim(), factura: $('#dd-factura').value.trim(), fecha: $('#dd-fecha').value });
      if (d.fecha) d.creado = new Date(d.fecha + 'T12:00').getTime();
      if (nueva.documento) {
        const g = await window.om.guardarComprobante({
          origen: nueva.documento.ruta, datos: nueva.documento.ruta ? null : new Uint8Array(await nueva.documento.archivo.arrayBuffer()),
          nombre: nueva.documento.archivo.name, id: d.id, fecha: d.fecha, expedientes: [],
        });
        if (g.error) { av.textContent = g.error; return; }
        d.documento = { nombre: nueva.documento.archivo.name, ruta: g.ruta };
      }
    } else {
      const bl = $('#dd-bl').value.trim().toUpperCase();
      if (!bl) { av.textContent = 'Escribe el número de BL.'; return; }
      const previa = deudas().find((x) => x.tipo === 'bl' && x.bl.toUpperCase() === bl);
      if (previa && !confirm('El BL ' + bl + ' ya tiene saldo inicial (' + A.dinero(previa.importe, previa.moneda) + '). ¿Sustituirlo?')) return;
      const reg = datos().extractos.find((x) => x.datos.bl.toUpperCase() === bl);
      if (!previa && reg && reg.cif && reg.cif.valor && !confirm('El BL ' + bl + ' ya debe ' + A.porcentaje() + '% de su CIF. ¿Usar este saldo inicial en su lugar?')) return;
      if (previa) datos().deudas = deudas().filter((x) => x !== previa);
      Object.assign(d, { tipo: 'bl', bl, concepto: $('#dd-concepto-bl').value.trim() || 'Saldo inicial', cliente: $('#dd-cliente').value.trim(), cif: window.OmBL.aNumero($('#dd-cif').value) || null });
      if (previa) d.creado = previa.creado;
    }
    deudas().push(d);
    A.guardar({ deudas: deudas() });
    A.aviso('Cuenta añadida: ' + A.dinero(importe, moneda));
    ['#dd-bl', '#dd-cliente', '#dd-cif', '#dd-importe', '#dd-concepto', '#dd-acreedor', '#dd-factura', '#dd-fecha', '#dd-concepto-bl'].forEach((s) => { $(s).value = ''; });
    $('#dd-cif-nota').textContent = '';
    $('#dd-doc').textContent = '';
    nueva.documento = null;
    av.textContent = '✔ Añadida.';
    pintar();
  }

  function pintarFiltros() {
    const sel = $('#cu-cliente');
    const actual = sel.value;
    sel.replaceChildren(
      el('option', { value: '', text: 'Todos los clientes' }),
      el('option', { value: '__sin__', text: '— Sin cliente —', selected: actual === '__sin__' }),
      ...A.clientesConocidos().map((c) => el('option', { value: c, text: c, selected: c === actual })),
    );
  }

  // ---------- registrar pago ----------
  function limpiarPago() {
    if (pago.urlVista) URL.revokeObjectURL(pago.urlVista);
    Object.assign(pago, { archivo: null, ruta: '', urlVista: '', leido: null });
    $('#pg-vista').replaceChildren(el('p', { class: 'tenue', text: 'Sin comprobante.' }));
    ['#pg-importe', '#pg-referencia'].forEach((s) => { $(s).value = ''; });
    $('#pg-fecha').value = hoy();
    $('#pg-moneda').value = 'USD';
    $('#pg-aviso').textContent = '';
    pintarAplicar([]);
  }

  async function recibir(files) {
    const f = [...files][0];
    if (!f) return;
    if (!/\.(pdf|png|jpe?g|webp)$/i.test(f.name) && !/^image\//.test(f.type)) {
      $('#pg-aviso').textContent = 'El comprobante debe ser PDF o foto (JPG, PNG, WEBP).';
      return;
    }
    limpiarPago();
    pago.archivo = f;
    pago.ruta = window.om.rutaDeArchivo(f);
    const blsConocidos = datos().extractos.map((x) => x.datos.bl);
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
      const texto = await window.OmPDF.textoDePDF(await f.arrayBuffer());
      pago.leido = L.leerComprobante(texto, blsConocidos);
      $('#pg-vista').replaceChildren(el('p', { text: '📄 ' + f.name }), el('pre', { class: 'pg-texto', text: texto.slice(0, 1200) || '(PDF sin texto: parece escaneado)' }));
    } else {
      pago.urlVista = URL.createObjectURL(f);
      pago.leido = null;
      $('#pg-vista').replaceChildren(el('img', { src: pago.urlVista, alt: 'Comprobante ' + f.name }));
    }
    const r = pago.leido || {};
    if (r.importe) $('#pg-importe').value = String(r.importe).replace('.', ',');
    if (r.moneda) $('#pg-moneda').value = r.moneda;
    if (r.fecha) $('#pg-fecha').value = r.fecha;
    if (r.referencia) $('#pg-referencia').value = r.referencia;
    const leidos = [r.importe && 'importe', r.fecha && 'fecha', r.referencia && 'referencia', r.bls && r.bls.length && 'BL ' + r.bls.join(', ')].filter(Boolean);
    $('#pg-aviso').textContent = pago.leido
      ? (leidos.length ? 'Leído del comprobante: ' + leidos.join(', ') + '. Revísalo antes de registrar.' : 'No pude leer datos del PDF: escribe el importe.')
      : 'Foto: escribe el importe, la fecha y la referencia mirando la imagen.';
    pintarAplicar(r.bls || []);
    $('#pg-importe').focus();
  }

  // Lista de BL con saldo en la moneda del pago. Si no se marca ninguno, el pago va a los más antiguos.
  function pintarAplicar(marcados) {
    const moneda = $('#pg-moneda').value;
    const pendientes = cuentas().filter((c) => c.saldo > 0.005 && c.moneda === moneda);
    const marcar = new Set((marcados || []).map((b) => b.toUpperCase()));
    $('#pg-bls').replaceChildren(...(pendientes.length ? pendientes.map((c) => el('label', { class: 'pg-bl' }, [
      el('input', { type: 'checkbox', value: c.key, checked: marcar.has(c.key.toUpperCase()) || (!!c.bl && marcar.has(c.bl.toUpperCase())), onchange: pintarReparto }),
      el('span', { text: c.nombre + (c.tipo === 'otra' ? ' (otra cuenta)' : '') + (c.cliente ? ' · ' + c.cliente : '') }),
      el('span', { class: 'num', text: 'saldo ' + A.dinero(c.saldo, c.moneda) }),
    ])) : [el('p', { class: 'tenue', text: 'No hay BL con saldo en ' + moneda + '.' })]));
    pintarReparto();
  }

  function reparto() {
    const importe = window.OmBL.aNumero($('#pg-importe').value);
    const moneda = $('#pg-moneda').value;
    const marcados = [...document.querySelectorAll('#pg-bls input:checked')].map((i) => i.value);
    const candidatas = cuentas().filter((c) => c.saldo > 0.005 && c.moneda === moneda && (!marcados.length || marcados.includes(c.key)));
    return { importe, moneda, marcados, ...L.repartir(importe || 0, candidatas) };
  }

  function pintarReparto() {
    const r = reparto();
    const caja = $('#pg-reparto');
    if (!r.importe) { caja.textContent = 'Escribe el importe para ver a qué BL se aplica.'; return; }
    const lineas = r.aplicaciones.map((a) => '→ ' + (a.bl || a.nombre) + ': ' + A.dinero(a.importe, r.moneda));
    if (r.sobrante) lineas.push('Saldo a favor: ' + A.dinero(r.sobrante, r.moneda));
    if (!r.aplicaciones.length) lineas.push('No hay BL con saldo en ' + r.moneda + ': todo quedaría como saldo a favor.');
    caja.textContent = (r.marcados.length ? 'Se aplica a los BL marcados:\n' : 'Sin BL marcados: se aplica a los más antiguos.\n') + lineas.join('\n');
  }

  async function registrar() {
    const r = reparto();
    const av = $('#pg-aviso');
    if (!r.importe || r.importe <= 0) { av.textContent = 'Falta el importe del pago.'; return; }
    if (!pago.archivo) { av.textContent = 'Sube el comprobante (PDF o foto).'; return; }
    if (!$('#pg-fecha').value) { av.textContent = 'Falta la fecha del pago.'; return; }
    const ref = $('#pg-referencia').value.trim();
    if (ref && datos().pagos.some((p) => p.referencia && p.referencia.toUpperCase() === ref.toUpperCase()) &&
      !confirm('Ya hay un pago con la referencia ' + ref + '. ¿Registrarlo otra vez?')) return;
    const id = 'PAGO-' + $('#pg-fecha').value + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
    const expedientes = r.aplicaciones.filter((a) => a.bl)
      .map((a) => datos().extractos.find((x) => x.datos.bl.toUpperCase() === a.bl.toUpperCase()))
      .filter((x) => x && x.expediente && x.expediente.ruta)
      .map((x) => x.expediente.ruta);
    const guardado = await window.om.guardarComprobante({
      origen: pago.ruta, datos: pago.ruta ? null : new Uint8Array(await pago.archivo.arrayBuffer()),
      nombre: pago.archivo.name, id, fecha: $('#pg-fecha').value, expedientes,
    });
    if (guardado.error) { av.textContent = guardado.error; return; }
    datos().pagos.push({
      id, creado: Date.now(), fecha: $('#pg-fecha').value, importe: r.importe, moneda: r.moneda, referencia: ref,
      comprobante: { nombre: pago.archivo.name, ruta: guardado.ruta },
      aplicaciones: r.aplicaciones, sobrante: r.sobrante,
    });
    A.guardar({ pagos: datos().pagos });
    A.aviso('Pago registrado: ' + A.dinero(r.importe, r.moneda));
    limpiarPago();
    pintar();
    $('#pg-aviso').textContent = '✔ Registrado. ' + (guardado.copiados.length ? 'Comprobante copiado en ' + guardado.copiados.length + ' expediente(s).' : '');
  }

  function marcarParaPagar(c) {
    $('#pg-moneda').value = c.moneda;
    pintarAplicar([c.key]);
    if (!$('#pg-importe').value) $('#pg-importe').value = String(c.saldo).replace('.', ',');
    pintarReparto();
    $('#pg-panel').scrollIntoView({ behavior: 'smooth' });
    $('#pg-aviso').textContent = 'Sube el comprobante del pago de ' + (c.tipo === 'otra' ? '«' + c.nombre + '»' : 'el BL ' + c.bl) + '.';
  }

  // ---------- pagos registrados ----------
  function pintarPagos() {
    const lista = [...datos().pagos].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || b.creado - a.creado);
    const cont = $('#cu-pagos');
    if (!lista.length) { cont.replaceChildren(el('p', { class: 'tenue', text: 'Aún no hay pagos registrados.' })); return; }
    cont.replaceChildren(...lista.map((p) => el('div', { class: 'h-item' }, [
      el('div', { class: 'info' }, [
        el('b', { text: A.dinero(p.importe, p.moneda) + ' · ' + fechaCorta(p.fecha) }),
        el('div', { text: (p.referencia ? 'Ref. ' + p.referencia + ' · ' : '') + (p.aplicaciones.length ? 'Aplicado a ' + p.aplicaciones.map((a) => (a.bl || a.nombre) + ' (' + A.dinero(a.importe, p.moneda) + ')').join(', ') : 'Sin aplicar') }),
        p.sobrante ? el('div', { text: 'Saldo a favor: ' + A.dinero(p.sobrante, p.moneda) }) : null,
      ]),
      el('button', { class: 'sec peq', text: 'Ver comprobante', onclick: async () => {
        if (!(await window.om.abrirComprobante(p.comprobante && p.comprobante.ruta))) A.aviso('No encuentro el comprobante');
      } }),
      el('button', { class: 'sec peq', text: 'Borrar', onclick: () => {
        if (!confirm('¿Borrar el pago de ' + A.dinero(p.importe, p.moneda) + ' del ' + fechaCorta(p.fecha) + '? Los BL a los que se aplicó vuelven a deber ese importe.')) return;
        datos().pagos = datos().pagos.filter((y) => y.id !== p.id);
        A.guardar({ pagos: datos().pagos });
        A.aviso('Pago borrado');
        pintar();
      } }),
    ])));
  }

  // ---------- Excel ----------
  function csv() {
    const celda = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const num = (v) => (v == null ? '' : String(v).replace('.', ','));
    const cab = ['Tipo', 'BL / Concepto', 'Acreedor', 'Factura', 'Cliente', 'Moneda', 'Valor CIF', '%', 'A pagar', 'Pagado', 'Saldo', 'Estado', 'Pagos'];
    const tipo = (c) => (c.tipo === 'otra' ? 'Otra cuenta' : c.inicial ? 'BL (saldo inicial)' : 'BL');
    const filas = cuentas().map((c) => [tipo(c), c.nombre, c.acreedor || '', c.factura || '', c.cliente, c.moneda, num(c.valor), num(c.pct), num(c.aPagar), num(c.pagado), num(c.saldo == null ? null : Math.max(c.saldo, 0)), ESTADOS[c.estado],
      datos().pagos.filter((p) => aplicadoA(p, c).length)
        .map((p) => fechaCorta(p.fecha) + ' ' + (p.referencia || '') + ' ' + num(aplicadoA(p, c).reduce((t, a) => t + a.importe, 0))).join(' | ')]);
    return '﻿' + [cab, ...filas].map((f) => f.map(celda).join(';')).join('\r\n');
  }

  function pintar() {
    $('#dd-lista-bl').replaceChildren(...datos().extractos.map((x) => el('option', { value: x.datos.bl })));
    const lista = cuentas();
    pintarResumen(lista);
    pintarFiltros();
    pintarTabla();
    pintarPagos();
    const marcados = [...document.querySelectorAll('#pg-bls input:checked')].map((i) => i.value);
    pintarAplicar(marcados);
  }

  // ---------- eventos ----------
  $('#pg-archivo').addEventListener('change', (e) => { const f = [...e.target.files]; e.target.value = ''; recibir(f); });
  const zona = $('#pg-soltar');
  ['dragenter', 'dragover'].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add('encima'); }));
  ['dragleave', 'drop'].forEach((ev) => zona.addEventListener(ev, () => zona.classList.remove('encima')));
  zona.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); recibir(e.dataTransfer.files); });
  $('#pg-importe').addEventListener('input', pintarReparto);
  $('#pg-moneda').addEventListener('change', () => pintarAplicar([]));
  $('#pg-registrar').addEventListener('click', registrar);
  $('#pg-limpiar').addEventListener('click', limpiarPago);
  ['#cu-cliente', '#cu-estado'].forEach((s) => $(s).addEventListener('change', pintarTabla));
  $('#cu-buscar').addEventListener('input', pintarTabla);
  $('#cu-csv').addEventListener('click', async () => {
    if (await window.om.guardarTexto('Om-cuentas-por-pagar-' + hoy() + '.csv', csv(), 'csv')) A.aviso('Exportado');
  });
  $('#pg-fecha').value = hoy();
  $('#dd-tipo').addEventListener('change', modoDeuda);
  $('#dd-cif').addEventListener('input', calcularDesdeCif);
  $('#dd-moneda').addEventListener('change', calcularDesdeCif);
  $('#dd-añadir').addEventListener('click', añadirDeuda);
  $('#dd-archivo').addEventListener('change', (e) => { const f = [...e.target.files]; e.target.value = ''; facturaDeuda(f); });
  const zonaDd = $('#dd-soltar');
  ['dragenter', 'dragover'].forEach((ev) => zonaDd.addEventListener(ev, (e) => { e.preventDefault(); zonaDd.classList.add('encima'); }));
  ['dragleave', 'drop'].forEach((ev) => zonaDd.addEventListener(ev, () => zonaDd.classList.remove('encima')));
  zonaDd.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); facturaDeuda(e.dataTransfer.files); });
  modoDeuda();

  function reporte() {
    const todas = cuentas();
    const cliente = $('#cu-cliente').value;
    const est = $('#cu-estado').value;
    const q = $('#cu-buscar').value.trim().toUpperCase();
    const filas = todas.filter((c) =>
      (!cliente || (cliente === '__sin__' ? !c.cliente : c.cliente === cliente)) &&
      (!est || (est === 'debe' ? (c.estado === 'pendiente' || c.estado === 'parcial') : c.estado === est)) &&
      (!q || c.nombre.toUpperCase().includes(q) || (c.acreedor || '').toUpperCase().includes(q) || (c.factura || '').toUpperCase().includes(q)));
    const nombresEstado = { debe: 'Con saldo', pendiente: 'Pendiente', parcial: 'Parcial', pagado: 'Pagado', 'sin-cif': 'Sin CIF' };
    const filtros = [cliente ? 'Cliente: ' + (cliente === '__sin__' ? 'sin cliente' : cliente) : '', est ? 'Estado: ' + nombresEstado[est] : '', q ? 'Búsqueda: «' + q + '»' : ''].filter(Boolean);
    return { filas, totales: L.totales(filas, filtros.length ? [] : datos().pagos), pagos: datos().pagos, filtros, ESTADOS, fechaCorta };
  }

  window.OmCuentas = { pintar, recibir, reporte };
})();
