/* Om — pantalla del Parte de las 4 p.m. (Estado de situación de importaciones).
 * Todos los contenedores del control en los 10 puntos de siempre, con filtro de uno o
 * varios clientes. Lo que está en puerto se marca por BL (qué está pendiente y por qué).
 */
(function () {
  'use strict';
  const A = window.OmApp;
  const P = window.OmParteLogica;
  const { el, $ } = A;
  const datos = () => A.estado.datos;
  const conts = () => (datos().contenedores = datos().contenedores || []);
  const est = { clientes: [] }; // filtro: vacío = todos

  function cargarFiltro() {
    const g = (datos().ajustes || {}).parteClientes;
    est.clientes = Array.isArray(g) ? g : [];
  }
  function guardarFiltro() {
    datos().ajustes.parteClientes = est.clientes;
    A.guardar({ ajustes: { parteClientes: est.clientes } });
  }

  const armar = () => P.armar({
    extractos: datos().extractos, contenedores: conts(), viajes: datos().viajes, bookings: datos().bookings,
    filtroClientes: est.clientes, productoCorto: window.OmBL.productoCorto,
  });
  const fechaHoy = () => {
    const t = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  };
  const nombresFiltro = () => est.clientes.map((c) => (c === P.SIN_CLIENTE ? 'Sin cliente' : c));

  // Cambia el punto o la nota de los contenedores de un BL que siguen en puerto sin liberar.
  function marcar(fila, cambio) {
    for (const c of conts()) {
      if (String(c.bl).toUpperCase() !== fila.bl || !fila.conts.includes(c.codigo)) continue;
      c.gestion = { ...(c.gestion || {}), ...cambio, actualizado: new Date().toISOString() };
      if (cambio.punto === '') delete c.gestion.punto;
    }
    A.guardar({ contenedores: conts() });
  }

  // ---------- filtro de clientes (varios a la vez) ----------
  function pintarFiltro() {
    const todos = A.clientesConocidos();
    const opciones = [...todos, P.SIN_CLIENTE];
    const marcado = (c) => est.clientes.includes(c);
    $('#pt-clientes').replaceChildren(
      el('button', { class: 'pt-chip' + (est.clientes.length ? '' : ' activo'), type: 'button', text: 'Todos los clientes', onclick: () => { est.clientes = []; guardarFiltro(); pintar(); } }),
      ...opciones.map((c) => el('label', { class: 'pt-chip' + (marcado(c) ? ' activo' : '') }, [
        el('input', { type: 'checkbox', checked: marcado(c), onchange: (e) => {
          est.clientes = e.target.checked ? [...est.clientes, c] : est.clientes.filter((x) => x !== c);
          guardarFiltro(); pintar();
        } }),
        el('span', { text: c === P.SIN_CLIENTE ? 'Sin cliente' : c }),
      ])),
    );
  }

  // ---------- un renglón por BL ----------
  // Corregir la correlación BL ↔ buque / viaje / booking (vale para todos los módulos; el BL guardado no se toca).
  const norm = (s) => String(s || '').toUpperCase().replace(/\s+/g, ' ').trim();
  function corregir(f, buque, viaje, booking) {
    const x = A.estado.datos.extractos.find((y) => norm(y.datos.bl) === f.bl);
    if (!x) return;
    const ahora = new Date().toISOString();
    const K = window.OmCalLogica;
    const delBL = K.claveViaje(x.datos.buque, x.datos.viaje);
    const nueva = K.claveViaje(buque, viaje);
    if (buque) {
      if (nueva === delBL) delete x.seguimiento;
      else x.seguimiento = { buque: norm(buque), viaje: norm(viaje), cuando: ahora, fuente: 'a mano' };
    }
    const bkAntes = x.datos.booking || '';
    if (booking !== undefined && norm(booking) !== norm(bkAntes)) x.datos.booking = norm(booking);
    // El booking en seguimiento (si lo hay) pasa al mismo buque/viaje.
    for (const b of A.estado.datos.bookings || []) {
      const es = (b.bl && norm(b.bl) === f.bl) || (x.datos.booking && b.numero && K.mismoBooking(b.numero, x.datos.booking));
      if (!es || !buque) continue;
      (b.cambios = b.cambios || []).push({ cuando: ahora, campo: 'buque', antes: (b.buque || '') + ' / ' + (b.viaje || ''), despues: norm(buque) + ' / ' + norm(viaje), fuente: 'a mano' });
      b.buque = norm(buque); b.viaje = norm(viaje);
    }
    // Si cambió el buque, los contenedores vuelven a lo automático (el punto lo decide el buque nuevo).
    if (nueva !== K.claveViaje(f.buque, f.viaje)) for (const c of conts()) if (norm(c.bl) === f.bl && c.gestion) delete c.gestion.punto;
    A.guardar({ extractos: A.estado.datos.extractos, bookings: A.estado.datos.bookings, contenedores: conts() });
    A.aviso('BL ' + f.bl + ': ahora va en ' + norm(buque) + (viaje ? ' / ' + norm(viaje) : '') + (booking ? ' · booking ' + norm(booking) : ''));
    pintar();
  }
  function editorCorrelacion(f) {
    const ib = el('input', { type: 'text', value: f.buque, placeholder: 'Buque', 'aria-label': 'Buque' });
    const iv = el('input', { type: 'text', value: f.viaje, placeholder: 'Viaje', 'aria-label': 'Viaje' });
    const ik = el('input', { type: 'text', value: f.booking, placeholder: 'Booking', 'aria-label': 'Booking' });
    const caja = el('div', { class: 'pt-corregir', hidden: true }, [
      el('span', { class: 'tenue', text: 'Buque, viaje y booking en que va de verdad este BL:' }), ib, iv, ik,
      el('button', { class: 'pri peq', text: 'Guardar', onclick: () => { if (!ib.value.trim()) { A.aviso('Pon al menos el buque'); return; } corregir(f, ib.value.trim(), iv.value.trim(), ik.value.trim()); } }),
    ]);
    const boton = el('button', { class: 'sec peq', text: 'Corregir buque / viaje / booking', onclick: () => { caja.hidden = !caja.hidden; } });
    return { boton, caja };
  }

  function fila(f) {
    const enPuertoSinLiberar = f.punto !== 1 && f.punto !== 10;
    const sel = enPuertoSinLiberar ? el('select', { 'aria-label': 'Qué está pendiente del BL ' + f.bl }, [
      el('option', { value: '', text: f.punto === 6 && f.auto ? '6 · En puerto sin manifiesto (automático)' : '— ¿Qué está pendiente? —' }),
      ...P.PUNTOS.filter(([n]) => P.ELEGIBLES.includes(n)).map(([n, nombre]) => el('option', { value: String(n), text: n + ' · ' + nombre, selected: !f.auto && f.punto === n })),
      el('option', { value: '10', text: '10 · En camino (todavía no ha llegado)' }),
    ]) : f.punto === 10 && !f.auto ? el('button', { class: 'sec peq', text: 'Quitar «en camino» puesto a mano', onclick: () => { marcar(f, { punto: '' }); pintar(); } }) : null;
    if (sel && sel.tagName === 'SELECT') sel.addEventListener('change', () => { marcar(f, { punto: sel.value ? Number(sel.value) : '' }); pintar(); });
    const corr = editorCorrelacion(f);
    const nota = el('input', { type: 'text', class: 'pt-nota', value: f.nota, placeholder: enPuertoSinLiberar ? 'Motivo: qué falta, quién lo tiene…' : 'Nota (opcional)', 'aria-label': 'Nota del BL ' + f.bl });
    nota.addEventListener('change', () => { marcar(f, { nota: nota.value.trim() }); pintar(); });
    return el('div', { class: 'pt-fila' }, [
      el('div', { class: 'pt-fila-info' }, [
        el('b', { text: (f.producto || 'Carga') + ' — BL ' + f.bl }),
        el('div', { class: 'tenue', text: [f.cliente || 'sin cliente', f.equipo && 'equipo: ' + f.equipo, f.buque && f.buque + (f.viaje ? ' / ' + f.viaje : ''), f.punto === 10 && f.eta && 'ETA ' + P.fechaCorta(f.eta), f.manifiesto && 'manif. ' + f.manifiesto, f.booking && 'booking ' + f.booking].filter(Boolean).join(' · ') }),
        el('div', { class: 'pt-conts', text: f.conts.length + ' cont.: ' + f.conts.join(', ') }),
      ]),
      el('div', { class: 'pt-fila-ctl' }, [sel, nota, corr.boton]),
      corr.caja,
    ]);
  }

  // ---------- pintar ----------
  function pintar() {
    if (!est.cargado) { cargarFiltro(); est.cargado = true; }
    pintarFiltro();
    const r = armar();
    $('#pt-fecha').textContent = fechaHoy() + ' · ' + (est.clientes.length ? 'Clientes: ' + nombresFiltro().join(', ') : 'Todos los clientes');
    $('#pt-resumen').replaceChildren(
      ...P.PUNTOS.map(([n, nombre]) => el('div', { class: 'pt-punto' + (r.porPunto[n] ? ' hay' : '') + (n === 10 ? ' camino' : '') }, [el('b', { text: String(r.porPunto[n]) }), el('span', { text: n + ' · ' + nombre })])),
      el('div', { class: 'pt-punto total' }, [el('b', { text: String(r.enPuerto) }), el('span', { text: 'Total en puerto' })]),
      el('div', { class: 'pt-punto total' }, [el('b', { text: String(r.total) }), el('span', { text: 'Total general' + (r.sinSet.length ? ' (+' + r.sinSet.length + ' booking sin set)' : '') })]),
    );
    const sinClas = r.filas.filter((f) => f.punto === 0);
    $('#pt-sinclasificar').hidden = !sinClas.length;
    $('#pt-sinclasificar-lista').replaceChildren(...sinClas.map(fila));
    $('#pt-sinclasificar-n').textContent = String(r.sinClasificar);
    $('#pt-puntos').replaceChildren(...P.PUNTOS.map(([n, nombre]) => {
      const fs = r.filas.filter((f) => f.punto === n);
      const extra = n === 10 ? r.sinSet.map((b) => el('div', { class: 'pt-fila' }, [el('div', { class: 'pt-fila-info' }, [
        el('b', { text: (b.producto || 'Carga') + ' — ' + (b.numero ? 'booking ' + b.numero : 'BL ' + b.bl) }),
        el('div', { class: 'tenue', text: [b.cliente || 'sin cliente', b.buque && b.buque + (b.viaje ? ' / ' + b.viaje : ''), b.eta && 'ETA ' + P.fechaCorta(b.eta), b.estado].filter(Boolean).join(' · ') }),
        el('div', { class: 'pt-conts', text: 'Sin set: contenedores sin número todavía.' }),
      ])])) : [];
      return el('section', { class: 'pt-seccion' + (r.porPunto[n] || extra.length ? '' : ' vacia') }, [
        el('h3', {}, [el('span', { class: 'pt-num', text: String(n) }), el('span', { text: nombre }), el('span', { class: 'pt-cuenta', text: r.porPunto[n] + ' cont.' })]),
        ...(fs.length || extra.length ? [...fs.map(fila), ...extra] : [el('p', { class: 'tenue', text: '0 contenedores.' })]),
      ]);
    }));
  }

  function textoParte() { return P.texto(armar(), { fecha: fechaHoy(), clientes: nombresFiltro() }); }
  function reporte() { return { r: armar(), fecha: fechaHoy(), clientes: nombresFiltro() }; }

  $('#pt-copiar').addEventListener('click', () => A.copiar(textoParte()));
  $('#pt-txt').addEventListener('click', async () => {
    if (await window.om.guardarTexto('Parte-importaciones-' + new Date().toISOString().slice(0, 10) + '.txt', textoParte(), 'txt')) A.aviso('Parte guardado');
  });

  window.OmParte = { pintar, reporte, textoParte };
})();
