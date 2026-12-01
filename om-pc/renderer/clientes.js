/* Om — Clientes: una ficha por cliente (nombre, dirección, contacto, contrato…) y su situación:
 * BL, contenedores en camino / en puerto / extraídos y cuentas pendientes por moneda.
 * Las fichas se guardan en datos.fichas, por nombre de cliente.
 */
(function () {
  'use strict';
  const A = window.OmApp;
  const { el, $ } = A;
  const datos = () => A.estado.datos;
  const fichas = () => (datos().fichas = datos().fichas || {});
  const est = { sel: '', q: '' };

  const CAMPOS = [
    ['razonSocial', 'Razón social / nombre legal'],
    ['codigo', 'Código (REEUP / NIT / RUC)'],
    ['direccion', 'Dirección', 'area'],
    ['municipio', 'Municipio / ciudad'],
    ['provincia', 'Provincia / estado'],
    ['pais', 'País'],
    ['contacto', 'Persona de contacto'],
    ['cargo', 'Cargo'],
    ['telefono', 'Teléfono'],
    ['whatsapp', 'WhatsApp'],
    ['correo', 'Correo'],
    ['contrato', 'Contrato(s)'],
    ['banco', 'Banco / cuenta'],
    ['notas', 'Notas', 'area'],
  ];

  const norm = (s) => String(s || '').toUpperCase().trim();
  function situacion(c) {
    const d = datos();
    // Sus contenedores: los de sus BL (cliente de la carga) y aquellos en que es cliente del equipo.
    const conts = (d.contenedores || []).filter((k) => A.clientesDeContenedor(k).includes(c));
    const conCont = new Set(conts.map((k) => norm(k.bl)));
    const bls = d.extractos.filter((x) => A.clienteDeRegistro(x) === c || conCont.has(norm(x.datos.bl)));
    const setBL = new Set(bls.map((x) => norm(x.datos.bl)));
    const cuenta = { camino: 0, puerto: 0, extraidos: 0, devueltos: 0 };
    for (const k of conts) {
      const p = k.pasos || {};
      if (p.devolucion) cuenta.devueltos++;
      else if (p.extraccion) cuenta.extraidos++;
      else if (p.patio || p.liberacion) cuenta.puerto++;
      else cuenta.camino++;
    }
    // Cuentas pendientes del cliente (por la factura o por sus BL), por moneda.
    const pagado = new Map();
    for (const p of d.pagos || []) for (const a of p.aplicaciones || []) if (a.deuda) pagado.set(a.deuda, (pagado.get(a.deuda) || 0) + (Number(a.importe) || 0));
    const pend = {};
    for (const x of d.deudas || []) {
      const suyo = String(x.cliente || '').trim() === c || (x.bl && setBL.has(norm(x.bl)));
      if (!suyo) continue;
      const saldo = (Number(x.importe) || 0) - (pagado.get(x.id) || 0);
      if (saldo > 0.005) pend[x.moneda || 'USD'] = (pend[x.moneda || 'USD'] || 0) + saldo;
    }
    const bookings = (d.bookings || []).filter((b) => String(b.cliente || '').trim() === c && !(b.bl && setBL.has(norm(b.bl))));
    return { bls, conts, cuenta, pend, bookings };
  }

  // Renombrar un cliente en todo Om (BL, bookings, cuentas, lista y su ficha).
  function renombrar(c, nuevo) {
    const d = datos();
    d.extractos.forEach((x) => { if (A.clienteDeRegistro(x) === c) { x.cliente = nuevo; x.actualizado = Date.now(); } });
    (d.bookings || []).forEach((b) => { if (String(b.cliente || '').trim() === c) b.cliente = nuevo; });
    (d.deudas || []).forEach((x) => { if (String(x.cliente || '').trim() === c) x.cliente = nuevo; });
    const f = fichas();
    if (f[c]) { f[nuevo] = { ...(f[nuevo] || {}), ...f[c] }; delete f[c]; }
    d.ajustes.clientes = [...new Set([...(d.ajustes.clientes || []).filter((y) => y !== c), nuevo])].sort((a, b) => a.localeCompare(b, 'es'));
    A.guardar({ extractos: d.extractos, bookings: d.bookings || [], deudas: d.deudas || [], fichas: f, ajustes: { clientes: d.ajustes.clientes } });
  }

  function textoFicha(c) {
    const f = fichas()[c] || {};
    const pleca = (datos().ajustes.separador) || '━━━━━━━━━━━━━━━━━━━━';
    return [pleca, 'Cliente: ' + c, ...CAMPOS.filter(([k]) => String(f[k] || '').trim()).map(([k, n]) => n + ': ' + String(f[k]).trim().replace(/\n+/g, ', ')), pleca].join('\n');
  }

  function pintarLista() {
    const todos = A.clientesConocidos();
    const q = est.q.toUpperCase();
    const lista = todos.filter((c) => !q || c.toUpperCase().includes(q) || Object.values(fichas()[c] || {}).some((v) => String(v).toUpperCase().includes(q)));
    const SIN = '__sin__';
    const todosAsignados = (x) => { const cs = (datos().contenedores || []).filter((k) => norm(k.bl) === norm(x.datos.bl)); return cs.length && cs.every((k) => String(k.clienteCarga || '').trim()); };
    const sinCliente = datos().extractos.filter((x) => !A.clienteDeRegistro(x) && !todosAsignados(x));
    if (!est.sel || (est.sel !== SIN && !todos.includes(est.sel))) est.sel = sinCliente.length ? SIN : lista[0] || '';
    const itemSin = sinCliente.length ? [el('button', { class: 'cl-item cl-item-sin' + (est.sel === SIN ? ' activo' : ''), type: 'button', onclick: () => { est.sel = SIN; pintar(); } }, [
      el('b', { text: '⚠ Sin cliente' }), el('span', { class: 'tenue', text: sinCliente.length + ' BL por asignar' }),
    ])] : [];
    $('#cl-lista').replaceChildren(...itemSin, ...(lista.length ? lista.map((c) => {
      const s = situacion(c);
      return el('button', { class: 'cl-item' + (c === est.sel ? ' activo' : ''), type: 'button', onclick: () => { est.sel = c; pintar(); } }, [
        el('b', { text: c }),
        el('span', { class: 'tenue', text: s.bls.length + ' BL · ' + (s.cuenta.camino + s.cuenta.puerto) + ' cont. activos' + (fichas()[c] ? '' : ' · sin ficha') }),
      ]);
    }) : [el('p', { class: 'tenue', text: todos.length ? 'Nada coincide.' : 'Aún no hay clientes. Añade uno arriba.' })]));
  }

  // BL sin cliente: se les asigna aquí mismo (uno a uno o varios de golpe).
  function pintarSinCliente(caja) {
    const lista = datos().extractos.filter((x) => !A.clienteDeRegistro(x) && !(() => { const cs = (datos().contenedores || []).filter((k) => norm(k.bl) === norm(x.datos.bl)); return cs.length && cs.every((k) => String(k.clienteCarga || '').trim()); })())
      .sort((a, b) => String(b.fechaSet || '').localeCompare(String(a.fechaSet || '')) || (b.creado || 0) - (a.creado || 0));
    const clientes = A.clientesConocidos();
    const dl = el('datalist', { id: 'cl-dl' }, clientes.map((c) => el('option', { value: c })));
    const marcados = new Set();
    const asignar = (xs, cliente) => {
      const c = String(cliente || '').trim();
      if (!c) return;
      xs.forEach((x) => { x.cliente = c; x.actualizado = Date.now(); });
      if (!clientes.includes(c)) datos().ajustes.clientes = [...new Set([...(datos().ajustes.clientes || []), c])].sort((a, b) => a.localeCompare(b, 'es'));
      A.guardar({ extractos: datos().extractos, ajustes: { clientes: datos().ajustes.clientes } });
      A.aviso(xs.length + ' BL → ' + c);
      pintar();
    };
    const varios = el('input', { type: 'text', list: 'cl-dl', placeholder: 'Cliente para los marcados…', 'aria-label': 'Cliente para los BL marcados' });
    caja.replaceChildren(
      dl,
      el('div', { class: 'fila cl-cab' }, [el('b', { class: 'cl-nombre-fijo', text: '⚠ BL sin cliente (' + lista.length + ')' })]),
      el('p', { class: 'tenue', text: 'Escribe o elige el cliente de cada BL (se guarda al salir de la casilla), o marca varios y asígnalos de una vez.' }),
      el('div', { class: 'fila' }, [varios, el('button', { class: 'pri peq', text: 'Asignar a los marcados', onclick: () => asignar(lista.filter((x) => marcados.has(x)), varios.value) })]),
      el('div', { class: 'cu-scroll' }, [el('table', { class: 'cl-tabla' }, [
        el('thead', {}, [el('tr', {}, ['', 'BL', 'Producto', 'Buque / viaje', 'Contenedores', 'Factura', 'Consignatario', 'Cliente'].map((h) => el('th', { text: h })))]),
        el('tbody', {}, lista.map((x) => {
          const bv = x.seguimiento && x.seguimiento.buque ? x.seguimiento : x.datos;
          const inp = el('input', { type: 'text', list: 'cl-dl', placeholder: 'Cliente…', 'aria-label': 'Cliente del BL ' + x.datos.bl });
          inp.addEventListener('change', () => asignar([x], inp.value));
          return el('tr', {}, [
            el('td', {}, [el('input', { type: 'checkbox', 'aria-label': 'Marcar ' + x.datos.bl, onchange: (e) => { if (e.target.checked) marcados.add(x); else marcados.delete(x); } })]),
            el('td', {}, [el('b', { text: x.datos.bl })]), el('td', { text: window.OmBL.productoCorto(x.datos.descripcion) || '—' }),
            el('td', { text: [bv.buque, bv.viaje].filter(Boolean).join(' / ') || '—' }), el('td', { text: String((String(x.datos.contenedores || '').match(/[A-Z]{4}\d{7}/g) || []).length || '—') }),
            el('td', { text: (x.facturas || []).map((f) => f.numero).join(' + ') || (x.cif && x.cif.fuente) || '—' }), el('td', { text: x.datos.consignatario || '—' }),
            el('td', {}, [inp]),
          ]);
        })),
      ])]),
    );
  }

  function pintarFicha() {
    const c = est.sel;
    const caja = $('#cl-ficha');
    if (c === '__sin__') { pintarSinCliente(caja); return; }
    if (!c) { caja.replaceChildren(el('div', { class: 'vacio', text: 'Elige un cliente o añade uno nuevo.' })); return; }
    const f = fichas()[c] || {};
    const s = situacion(c);
    const nombre = el('input', { type: 'text', value: c, 'aria-label': 'Nombre del cliente', class: 'cl-nombre' });
    nombre.addEventListener('change', () => {
      const nuevo = nombre.value.trim();
      if (!nuevo || nuevo === c) { nombre.value = c; return; }
      if (A.clientesConocidos().includes(nuevo) && !confirm('«' + nuevo + '» ya existe. ¿Unir «' + c + '» con él? Sus BL, bookings y cuentas pasarán a «' + nuevo + '».')) { nombre.value = c; return; }
      renombrar(c, nuevo);
      est.sel = nuevo;
      A.aviso('«' + c + '» → «' + nuevo + '»');
      pintar();
    });
    const campos = el('div', { class: 'cl-campos' }, CAMPOS.map(([k, n, tipo]) => {
      const id = 'cl-' + k;
      const inp = tipo === 'area' ? el('textarea', { id, rows: '2' }) : el('input', { type: 'text', id, inputmode: k === 'correo' ? 'email' : 'text' });
      inp.value = f[k] || '';
      inp.addEventListener('change', () => {
        const ff = fichas();
        ff[c] = { ...(ff[c] || {}), [k]: inp.value.trim(), actualizado: new Date().toISOString() };
        A.guardar({ fichas: ff });
        pintarLista();
      });
      return el('label', { class: 'campo' + (tipo === 'area' ? ' ancho' : '') }, [document.createTextNode(n), inp]);
    }));
    const pend = Object.entries(s.pend);
    const resumen = el('div', { class: 'cl-resumen' }, [
      el('div', {}, [el('b', { text: String(s.bls.length) }), el('span', { text: 'BL' })]),
      el('div', {}, [el('b', { text: String(s.bookings.length) }), el('span', { text: 'Bookings sin set' })]),
      el('div', {}, [el('b', { text: String(s.cuenta.camino) }), el('span', { text: 'Cont. en camino' })]),
      el('div', {}, [el('b', { text: String(s.cuenta.puerto) }), el('span', { text: 'Cont. en puerto' })]),
      el('div', {}, [el('b', { text: String(s.cuenta.extraidos) }), el('span', { text: 'Extraídos sin devolver' })]),
      el('div', {}, [el('b', { text: pend.length ? pend.map(([m, v]) => A.dinero(v, m)).join(' · ') : '—' }), el('span', { text: 'Pendiente de pago' })]),
    ]);
    // Todos sus BL, del más reciente al más antiguo, con lo importante de cada uno.
    const todosBL = s.bls.slice().sort((a, b) => (b.fechaSet || '').localeCompare(a.fechaSet || '') || (b.actualizado || b.creado || 0) - (a.actualizado || a.creado || 0));
    const estadoBL = (x) => {
      const cs = s.conts.filter((k) => norm(k.bl) === norm(x.datos.bl));
      if (!cs.length) return '—';
      const n = (f) => cs.filter(f).length;
      const partes = [[n((k) => k.pasos && k.pasos.devolucion), 'devuelto'], [n((k) => k.pasos && k.pasos.extraccion && !k.pasos.devolucion), 'extraído'],
        [n((k) => k.pasos && (k.pasos.patio || k.pasos.liberacion) && !k.pasos.extraccion), 'en puerto'], [n((k) => !k.pasos || (!k.pasos.patio && !k.pasos.liberacion && !k.pasos.extraccion && !k.pasos.devolucion)), 'en camino']];
      return partes.filter(([v]) => v).map(([v, t]) => v + ' ' + t).join(' · ');
    };
    const tablaBL = el('div', { class: 'cu-scroll', id: 'cl-bls' }, [el('table', { class: 'cl-tabla' }, [
      el('thead', {}, [el('tr', {}, ['BL', 'Booking', 'Producto', 'Buque / viaje', 'Cont.', 'Cantidad', 'Peso bruto', 'CIF', 'Situación', ''].map((h) => el('th', { text: h })))]),
      el('tbody', {}, [
        ...todosBL.map((x) => {
          const bv = x.seguimiento && x.seguimiento.buque ? x.seguimiento : x.datos;
          const propios = s.conts.filter((k) => norm(k.bl) === norm(x.datos.bl)).length;
          const total = (String(x.datos.contenedores || '').match(/[A-Z]{4}\d{7}/g) || []).length;
          const nC = propios && total && propios < total ? propios + ' de ' + total : propios || total;
          return el('tr', {}, [
            el('td', {}, [el('b', { text: x.datos.bl })]), el('td', { text: x.datos.booking || '—' }), el('td', { text: window.OmBL.productoCorto(x.datos.descripcion) || '—' }),
            el('td', { text: [bv.buque, bv.viaje].filter(Boolean).join(' / ') || '—' }), el('td', { text: String(nC || '—') }), el('td', { text: x.datos.bultos || '—' }),
            el('td', { text: x.datos.pesoBruto || '—' }), el('td', { text: x.cif && x.cif.valor != null ? A.dinero(x.cif.valor, x.cif.moneda) : '—' }), el('td', { text: estadoBL(x) }),
            el('td', {}, [el('button', { class: 'sec peq', text: 'Abrir extracto', onclick: () => A.abrirExtracto(x) })]),
          ]);
        }),
        ...s.bookings.map((b) => el('tr', { class: 'cl-sinset' }, [
          el('td', { text: b.bl || '—' }), el('td', {}, [el('b', { text: b.numero || '—' })]), el('td', { text: b.producto || '—' }),
          el('td', { text: [b.buque, b.viaje].filter(Boolean).join(' / ') || '—' }), el('td', { text: '—' }), el('td', { text: '—' }), el('td', { text: '—' }), el('td', { text: '—' }),
          el('td', { text: 'Booking sin set' }), el('td', {}),
        ])),
      ]),
    ])]);
    caja.replaceChildren(
      el('div', { class: 'fila cl-cab' }, [
        nombre,
        el('span', { class: 'flex' }),
        el('button', { class: 'sec peq', text: 'Copiar ficha', onclick: () => A.copiar(textoFicha(c)) }),
        el('button', { class: 'sec peq', text: 'Ver sus BL', disabled: !s.bls.length && !s.bookings.length, onclick: () => { const t = $('#cl-bls'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }),
        el('button', { class: 'sec peq', text: 'Quitar cliente', onclick: () => {
          if (!confirm('¿Quitar «' + c + '»?' + (s.bls.length ? ' Sus ' + s.bls.length + ' BL quedarán sin cliente.' : '') + ' Su ficha se borra.')) return;
          datos().extractos.forEach((x) => { if (A.clienteDeRegistro(x) === c) { x.cliente = ''; x.actualizado = Date.now(); } });
          const ff = fichas(); delete ff[c];
          datos().ajustes.clientes = (datos().ajustes.clientes || []).filter((y) => y !== c);
          A.guardar({ extractos: datos().extractos, fichas: ff, ajustes: { clientes: datos().ajustes.clientes } });
          est.sel = '';
          A.aviso('Cliente «' + c + '» quitado');
          pintar();
        } }),
      ]),
      resumen,
      el('h2', { class: 'cu-h2', text: 'Ficha' }),
      campos,
      el('h2', { class: 'cu-h2', text: 'Sus BL (' + s.bls.length + ')' + (s.bookings.length ? ' y bookings sin set (' + s.bookings.length + ')' : '') }),
      todosBL.length || s.bookings.length ? tablaBL : el('p', { class: 'tenue', text: 'Sin BL todavía.' }),
    );
  }

  function pintar() {
    pintarLista();
    pintarFicha();
  }

  $('#cl-buscar').addEventListener('input', (e) => { est.q = e.target.value.trim(); pintarLista(); });
  $('#cl-nuevo-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const nuevo = $('#cl-nuevo').value.trim();
    if (!nuevo) return;
    if (!A.clientesConocidos().includes(nuevo)) {
      datos().ajustes.clientes = [...new Set([...(datos().ajustes.clientes || []), nuevo])].sort((a, b) => a.localeCompare(b, 'es'));
      const ff = fichas(); ff[nuevo] = ff[nuevo] || { creado: new Date().toISOString() };
      A.guardar({ ajustes: { clientes: datos().ajustes.clientes }, fichas: ff });
      A.aviso('Cliente «' + nuevo + '» añadido');
    }
    $('#cl-nuevo').value = '';
    est.sel = nuevo;
    pintar();
    const r = $('#cl-razonSocial'); if (r) r.focus();
  });

  window.OmClientes = { pintar, renombrar, situacion };
})();
