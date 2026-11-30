/* Om — pantalla del Calendario de buques (salidas y llegadas) y bookings en seguimiento.
 * Reglas en calendario-logica.js. Sin APIs: el seguimiento lo hace Claude; la app le prepara
 * el pedido y luego lee el parte que Beatriz pega, aplica las reglas y guarda el historial.
 */
(function () {
  'use strict';
  const A = window.OmApp;
  const K = window.OmCalLogica;
  const { el, $ } = A;
  const datos = () => A.estado.datos;
  const guardados = () => (datos().viajes = datos().viajes || []);
  const bookings = () => (datos().bookings = datos().bookings || []);
  const ahoraLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const fh = (v) => (v ? new Date(v).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
  const diaClave = (v) => String(v || '').slice(0, 10);
  const est = { mes: (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })(), dia: null, abierto: null };

  // Bookings enlazados a un BL guardado: por el número de booking que trae el BL o el BL puesto a mano.
  function blDeBooking(b) {
    if (b.bl) return b.bl;
    const x = K.extractoDeBooking(b, datos().extractos);
    return x ? x.datos.bl : '';
  }

  // Nombre de una entrada del seguimiento: su booking o, si no tiene, su BL.
  const nombreSeg = (b) => (b.numero ? 'Booking ' + b.numero : 'BL ' + b.bl);
  // ¿Tiene ya el set revisado en Om (un BL guardado)?
  function tieneSet(b) {
    const bl = blDeBooking(b);
    return !!bl && datos().extractos.some((e) => String(e.datos.bl || '').toUpperCase() === bl.toUpperCase());
  }
  // Entrada del seguimiento a la que va un bloque del parte: por booking o, si no trae, por BL.
  const entradaDe = (e) => bookings().find((x) => (e.numero && K.mismoBooking(x.numero, e.numero)) || (!e.numero && e.bl && String(x.bl || '').toUpperCase() === e.bl));

  // Buque/viaje del booking: el que dio la naviera o, si no, el de su BL enlazado.
  function buqueDeBooking(b) {
    if (b.buque) return { buque: b.buque, viaje: b.viaje };
    const bl = blDeBooking(b);
    const x = bl && datos().extractos.find((e) => e.datos.bl.toUpperCase() === bl.toUpperCase());
    const bv = K.buqueViajeDe(x);
    return x && bv.buque ? { buque: String(bv.buque).toUpperCase(), viaje: String(bv.viaje || '').toUpperCase(), delBL: true } : { buque: '', viaje: '' };
  }

  function todos() {
    const desdeBL = K.viajesDesdeBL(datos().extractos, datos().contenedores);
    // Los bookings que ya tienen su BL guardado van en el calendario por el BL (no dos veces).
    const conBookings = K.añadirBookings(desdeBL, bookings().filter((b) => !tieneSet(b)));
    return K.aplicarOcultos(K.combinar(conBookings, guardados())).map((v) => ({ ...v, cls: K.clasificar(v) }));
  }

  // ---------- calendario mensual ----------
  function pintarMes(lista) {
    const m = est.mes;
    const mes = m.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
    $('#cal-mes').textContent = mes.charAt(0).toUpperCase() + mes.slice(1);
    const eventos = {};
    const add = (dia, ev) => { (eventos[dia] = eventos[dia] || []).push(ev); };
    for (const v of lista) {
      if (v.cls.enCalendario && v.cls.llegada) add(diaClave(v.cls.llegada), { v, tipo: v.cls.tipo, que: 'llegada' });
      if (v.cls.salida && (v.conCarga)) add(diaClave(v.cls.salida.fecha), { v, tipo: 'salida', que: 'salida', real: v.cls.salida.real });
    }
    const primero = (m.getDay() + 6) % 7; // lunes = 0
    const dias = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    const hoy = diaClave(ahoraLocal());
    const celdas = [];
    for (let i = 0; i < primero; i++) celdas.push(el('div', { class: 'cal-dia fuera' }));
    for (let d = 1; d <= dias; d++) {
      const clave = m.getFullYear() + '-' + String(m.getMonth() + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      const evs = eventos[clave] || [];
      celdas.push(el('button', {
        class: 'cal-dia' + (evs.length ? ' con' : '') + (clave === hoy ? ' hoy' : '') + (est.dia === clave ? ' sel' : ''),
        type: 'button', disabled: !evs.length, 'aria-label': d + (evs.length ? ': ' + evs.length + ' movimiento(s)' : ''),
        onclick: () => { est.dia = est.dia === clave ? null : clave; pintar(); },
      }, [
        el('span', { class: 'cal-num', text: String(d) }),
        ...evs.slice(0, 3).map((e) => el('span', { class: 'cal-ev ' + e.tipo, title: e.v.buque + ' ' + e.v.viaje, text: (e.que === 'salida' ? '🛫 ' : '🛬 ') + e.v.buque.split(' ').slice(-1)[0] })),
        evs.length > 3 ? el('span', { class: 'cal-mas', text: '+' + (evs.length - 3) }) : null,
      ]));
    }
    $('#cal-cuadricula').replaceChildren(...celdas);
    // Detalle del día elegido.
    const det = $('#cal-detalle');
    if (!est.dia || !eventos[est.dia]) { det.replaceChildren(); return; }
    det.replaceChildren(el('h3', { text: ((t) => t.charAt(0).toUpperCase() + t.slice(1))(new Date(est.dia + 'T12:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })) }),
      ...eventos[est.dia].map((e) => tarjetaViaje(e.v, e.que)));
  }

  function etiquetaTipo(v) {
    const c = v.cls;
    if (!c.enCalendario) return el('span', { class: 'cal-badge fuera', text: 'En seguimiento' });
    return el('span', { class: 'cal-badge ' + c.tipo, text: c.etiqueta + (c.vencida ? ' · ETA vencida' : '') });
  }

  function tarjetaViaje(v, que) {
    const c = v.cls;
    const carga = [
      ...(v.bls || []).map((b) => 'BL ' + b.bl + (b.cliente ? ' · ' + b.cliente : '') + (b.contenedores.length ? ' · ' + b.contenedores.length + ' cont.' : '')),
      ...(v.bookings || []).map((b) => (b.numero ? 'Booking ' + b.numero : 'BL ' + b.bl + ' (sin set)') + (b.cliente ? ' · ' + b.cliente : '') + (b.producto ? ' · ' + b.producto : '')),
    ];
    return el('div', { class: 'cal-viaje' }, [
      el('div', { class: 'cal-viaje-cab' }, [
        el('b', { text: v.buque + (v.viaje ? ' · ' + v.viaje : '') }), etiquetaTipo(v),
        el('span', { class: 'flex' }),
        el('button', { class: 'sec peq', text: 'Ya no trae carga', title: 'Quitar este viaje del calendario y de las listas (vuelve solo si aparece carga nueva en él)', onclick: () => ocultarViaje(v) }),
        el('button', { class: 'sec peq', text: est.abierto === v.key ? 'Cerrar' : 'Editar / historial', onclick: () => { est.abierto = est.abierto === v.key ? null : v.key; pintar(); } }),
      ]),
      el('div', { class: 'tenue', text: [
        que === 'salida' ? (c.salida.real ? 'Zarpó ' : 'Salida estimada ') + fh(c.salida.fecha) : null,
        c.llegada ? (c.tipo === 'arribado' ? 'Arribó ' : 'ETA ') + fh(c.llegada) : null,
        v.manifiesto ? 'Manifiesto ' + v.manifiesto : null, v.naviera || null,
      ].filter(Boolean).join(' · ') }),
      el('div', { class: 'cal-motivo', text: c.motivo }),
      carga.length ? el('div', { class: 'cal-carga', text: carga.join(' | ') }) : null,
      v.notaActualizacion ? el('div', { class: 'tenue', text: 'Última búsqueda: ' + v.notaActualizacion }) : null,
      est.abierto === v.key ? editorViaje(v) : null,
    ]);
  }

  // «Ya no trae carga»: el viaje desaparece del calendario y de las listas; vuelve si aparece carga nueva en él.
  function ocultarViaje(v) {
    if (!confirm('¿Quitar ' + v.buque + (v.viaje ? ' · ' + v.viaje : '') + ' del calendario? Ya no trae carga tuya.\n\nSi más adelante entra un BL o booking nuevo en este viaje, vuelve a salir solo.')) return;
    const lista = guardados();
    let g = lista.find((x) => x.key === v.key);
    if (!g) { g = { key: v.key, buque: v.buque, viaje: v.viaje, naviera: v.naviera || '', cambios: [] }; lista.push(g); }
    const cuando = new Date().toISOString();
    g.oculto = { cuando, carga: K.idsCarga(v) };
    (g.cambios = g.cambios || []).push({ cuando, campo: 'oculto', antes: '', despues: 'Ya no trae carga (quitado del calendario)', fuente: 'a mano' });
    datos().viajes = lista;
    A.guardar({ viajes: datos().viajes });
    A.aviso('Quitado del calendario: ' + v.buque + (v.viaje ? ' · ' + v.viaje : ''));
    pintar();
  }
  function mostrarViaje(key) {
    const g = guardados().find((x) => x.key === key);
    if (!g) return;
    delete g.oculto;
    (g.cambios = g.cambios || []).push({ cuando: new Date().toISOString(), campo: 'oculto', antes: 'quitado', despues: 'Vuelve al calendario', fuente: 'a mano' });
    A.guardar({ viajes: datos().viajes });
    pintar();
  }

  // Edición a mano de un viaje (queda en el historial con fuente «a mano»).
  function editorViaje(v) {
    const campos = [
      ['etd', 'ETD (salida estimada)', 'datetime-local'], ['fechaZarpe', 'Zarpe real', 'datetime-local'], ['etaNaviera', 'ETA naviera', 'datetime-local'],
      ['estadoPortal', 'Estado en el portal', 'text'], ['etaPortal', 'ETA portal', 'datetime-local'], ['fechaArribo', 'Arribo (portal)', 'datetime-local'], ['manifiesto', 'Manifiesto', 'text'],
    ];
    const inputs = {};
    const zarpe = el('input', { type: 'checkbox', checked: !!v.zarpeConfirmado });
    const form = el('div', { class: 'cal-editor' }, [
      ...campos.map(([k, n, t]) => el('label', { class: 'campo' }, [document.createTextNode(n), (inputs[k] = el('input', { type: t, value: v[k] || '' }))])),
      el('label', { class: 'check' }, [zarpe, document.createTextNode(' Zarpe confirmado')]),
      el('div', { class: 'fila' }, [el('button', { class: 'pri peq', text: 'Guardar', onclick: () => {
        const cambios = { key: v.key, fuentes: ['a mano'], zarpeConfirmado: zarpe.checked, origenEstado: 'portal' };
        for (const [k] of campos) cambios[k] = inputs[k].value.trim() || null;
        const r = K.aplicar(guardados(), [cambios], new Date().toISOString());
        // Lo vaciado a mano también se borra.
        const g = r.viajes.find((x) => x.key === v.key);
        for (const [k] of campos) if (!inputs[k].value.trim() && g[k]) { g.cambios.push({ cuando: new Date().toISOString(), campo: k, antes: g[k], despues: '', fuente: 'a mano' }); delete g[k]; }
        if (!zarpe.checked && g.zarpeConfirmado) { g.zarpeConfirmado = false; }
        Object.assign(g, { buque: v.buque, viaje: v.viaje, naviera: v.naviera });
        datos().viajes = r.viajes;
        A.guardar({ viajes: datos().viajes });
        A.aviso('Guardado');
        est.abierto = null;
        pintar();
      } })]),
      el('details', {}, [el('summary', { text: 'Historial de cambios (' + (v.cambios || []).length + ')' }),
        ...[...(v.cambios || [])].reverse().map((c) => el('div', { class: 'tenue', text: new Date(c.cuando).toLocaleString('es-ES') + ' · ' +
          ((K.CAMPOS.find(([k]) => k === c.campo) || [, c.campo])[1]) + ': ' + (c.antes === '' || c.antes == null ? '—' : String(c.antes).replace('T', ' ')) + ' → ' + (c.despues === '' ? 'borrado' : String(c.despues).replace('T', ' ')) + ' (' + c.fuente + ')' }))]),
    ]);
    return form;
  }

  // ---------- listas ----------
  function pintarListas(lista) {
    const ya = new Date();
    const en30 = new Date(ya.getTime() + 30 * 864e5);
    const prox = [];
    for (const v of lista) {
      if (v.cls.enCalendario && v.cls.llegada && new Date(v.cls.llegada) >= new Date(ya.getTime() - 864e5) && new Date(v.cls.llegada) <= en30) prox.push({ v, f: v.cls.llegada, que: 'llegada' });
      if (v.conCarga && v.cls.salida && !v.cls.salida.real && new Date(v.cls.salida.fecha) >= ya && new Date(v.cls.salida.fecha) <= en30) prox.push({ v, f: v.cls.salida.fecha, que: 'salida' });
    }
    prox.sort((a, b) => new Date(a.f) - new Date(b.f));
    $('#cal-proximos').replaceChildren(...(prox.length ? prox.map(({ v, f, que }) => {
      const dias = Math.round((new Date(f) - ya) / 864e5);
      return el('div', { class: 'cal-prox' }, [
        el('span', { class: 'cal-prox-dias', text: dias <= 0 ? 'hoy' : dias === 1 ? 'mañana' : 'en ' + dias + ' d' }),
        el('span', { text: (que === 'salida' ? '🛫 Sale ' : '🛬 Llega ') + v.buque + (v.viaje ? ' · ' + v.viaje : '') + ' — ' + fh(f) }),
        que === 'llegada' ? etiquetaTipo(v) : null,
      ]);
    }) : [el('p', { class: 'tenue', text: 'Nada en los próximos 30 días.' })]));
    const fuera = lista.filter((v) => v.conCarga && !v.cls.enCalendario);
    const ocultos = lista.filter((v) => v.estaOculto);
    $('#cal-fuera').replaceChildren(...(fuera.length ? fuera.map((v) => tarjetaViaje(v)) : [el('p', { class: 'tenue', text: 'Ninguno.' })]),
      ...(ocultos.length ? [el('details', { class: 'cal-ocultos' }, [
        el('summary', { text: 'Viajes quitados porque ya no traen carga (' + ocultos.length + ')' }),
        ...ocultos.map((v) => el('div', { class: 'fila' }, [
          el('span', { class: 'flex', text: v.buque + (v.viaje ? ' · ' + v.viaje : '') + ' — quitado el ' + new Date(v.oculto.cuando).toLocaleDateString('es-ES') }),
          el('button', { class: 'sec peq', text: 'Volver a mostrar', onclick: () => mostrarViaje(v.key) }),
        ])),
      ])] : []));
  }

  // ---------- bookings en seguimiento ----------
  function pintarBookings() {
    const sinSet = bookings().filter((b) => !tieneSet(b));
    const alerta = $('#cal-alerta-sinset');
    alerta.hidden = !sinSet.length;
    alerta.textContent = '⚠ Sin set (' + sinSet.length + '): ' + sinSet.map((b) => nombreSeg(b) + (b.cliente ? ' · ' + b.cliente : '')).join(', ');
    const cuerpo = $('#bk-tabla tbody');
    if (!bookings().length) { cuerpo.replaceChildren(el('tr', {}, [el('td', { colspan: '7', class: 'vacio', text: 'Nada en seguimiento. Añade bookings o BL con «+ Booking o BL en seguimiento».' })])); return; }
    cuerpo.replaceChildren(...bookings().map((b) => {
      const bl = blDeBooking(b);
      const inpBl = el('input', { type: 'text', value: b.bl || '', placeholder: bl ? bl + ' (automático)' : 'Enlazar BL…', class: 'cu-cif', list: 'cal-lista-bl' });
      inpBl.addEventListener('change', () => {
        const nuevo = inpBl.value.trim().toUpperCase();
        if (!nuevo && !b.numero) { A.aviso('Sin booking, el BL no se puede quitar: quita la fila con ✕'); inpBl.value = b.bl; return; }
        const otro = nuevo && bookings().find((x) => x !== b && String(x.bl || '').toUpperCase() === nuevo);
        if (otro) { A.aviso('El BL ' + nuevo + ' ya está en seguimiento (' + nombreSeg(otro) + ')'); inpBl.value = b.bl || ''; return; }
        b.bl = nuevo; A.guardar({ bookings: bookings() }); pintar();
      });
      return el('tr', {}, [
        el('td', {}, [el('b', { text: b.numero || 'BL ' + b.bl }), el('div', { class: 'tenue', text: [b.numero ? '' : 'sin booking', b.naviera].filter(Boolean).join(' · ') })]),
        el('td', { text: [b.cliente, b.producto].filter(Boolean).join(' · ') || '—' }),
        (() => { const bv = buqueDeBooking(b); return el('td', { text: bv.buque ? bv.buque + (bv.viaje ? ' · ' + bv.viaje : '') + (bv.delBL ? ' (del BL)' : '') : 'Sin buque asignado' }); })(),
        el('td', { text: b.estado || '—', title: b.nota || '' }),
        el('td', { text: [b.etd && 'ETD ' + fh(b.etd), b.etaNaviera && 'ETA ' + fh(b.etaNaviera)].filter(Boolean).join(' · ') || '—' }),
        el('td', {}, [inpBl, tieneSet(b) ? null : el('div', { class: 'cu-estado parcial', text: 'Sin set' })]),
        el('td', {}, [el('button', { class: 'sec peq icono', text: '✕', title: 'Quitar del seguimiento', onclick: () => {
          if (!confirm('¿Quitar ' + nombreSeg(b) + ' del seguimiento?')) return;
          datos().bookings = bookings().filter((x) => x !== b);
          A.guardar({ bookings: datos().bookings }); pintar();
        } })]),
      ]);
    }));
  }

  function añadirBooking() {
    const numero = $('#bk-numero').value.trim().toUpperCase().replace(/\s+/g, '');
    const bl = $('#bk-bl').value.trim().toUpperCase().replace(/\s+/g, '');
    if (!numero && !bl) { A.aviso('Escribe el booking o el BL'); return; }
    // Solo se comprueba que no esté repetido.
    if (numero && bookings().some((b) => K.mismoBooking(b.numero, numero))) { A.aviso('El booking ' + numero + ' ya está en seguimiento'); return; }
    if (bl && bookings().some((b) => String(b.bl || '').toUpperCase() === bl)) { A.aviso('El BL ' + bl + ' ya está en seguimiento'); return; }
    bookings().push({
      numero, bl, naviera: $('#bk-naviera').value.trim().toUpperCase(),
      cliente: $('#bk-cliente').value.trim(), producto: $('#bk-producto').value.trim(),
      buque: $('#bk-buque').value.trim().toUpperCase(), viaje: $('#bk-viaje').value.trim().toUpperCase(),
      creado: Date.now(), cambios: [],
    });
    A.guardar({ bookings: bookings() });
    ['#bk-numero', '#bk-bl', '#bk-cliente', '#bk-producto', '#bk-buque', '#bk-viaje', '#bk-naviera'].forEach((s) => { $(s).value = ''; });
    $('#bk-panel').open = false;
    A.aviso((numero ? 'Booking ' + numero : 'BL ' + bl) + ' en seguimiento');
    pintar();
  }

  // ---------- Parte de Claude ----------
  // 1) «Pedir parte»: copia el pedido para Claude. 2) «Pegar parte»: la app lo lee y actualiza.
  async function pedirParte() {
    const lista = todos().filter((v) => v.conCarga);
    const texto = K.pedidoParte(lista, bookings().map((b) => ({ ...b, ...buqueDeBooking(b) })), new Date().toLocaleString('es-ES'));
    $('#cal-pedido').textContent = texto;
    $('#cal-pedido-panel').hidden = false;
    $('#cal-pegar-panel').hidden = true;
    await A.copiar(texto);
  }

  // «Actualizar»: lee el archivo del seguimiento que mantiene Claude y aplica su parte.
  async function actualizarDesdeArchivo(auto) {
    const r = await window.om.leerSeguimiento();
    if (r.error) { if (!auto) $('#cal-estado').textContent = r.error; return; }
    const ultima = datos().ultimaLecturaSeguimiento || {};
    const cuando = new Date(r.modificado).toLocaleString('es-ES');
    if (ultima.modificado === r.modificado) {
      if (auto) return;
      $('#cal-estado').textContent = 'Sin novedades: el seguimiento no ha cambiado desde la última vez (modificado ' + cuando + ').';
      return;
    }
    // JSON de seguimiento (paquete de Claude): da de alta/completa BL y bookings y aplica los estados que traiga.
    const pj = window.OmImportar && window.OmImportar.paqueteDeTexto(r.texto);
    if (pj) {
      if (/AAAA-MM-DD/.test(String(pj.generado || ''))) { $('#cal-estado').textContent = 'El archivo del seguimiento contiene la plantilla, no datos reales.'; return; }
      const d = datos();
      const plan = window.OmImportar.planificar({
        extractos: d.extractos, bookings: d.bookings, deudas: d.deudas, pagos: d.pagos, contenedores: d.contenedores, clientes: d.ajustes.clientes || [],
      }, pj);
      Object.assign(d, { extractos: plan.datos.extractos, bookings: plan.datos.bookings, deudas: plan.datos.deudas, pagos: plan.datos.pagos, contenedores: plan.datos.contenedores });
      d.ajustes.clientes = plan.datos.clientes;
      A.guardar({ extractos: d.extractos, bookings: d.bookings, deudas: d.deudas, pagos: d.pagos, contenedores: d.contenedores, ajustes: { clientes: d.ajustes.clientes } });
      const rs = plan.resumen;
      const altas = 'BL ' + rs.bls.nuevos + ' nuevos / ' + rs.bls.completados + ' completados · bookings ' + rs.bookings.nuevos + ' nuevos / ' + rs.bookings.completados + ' completados';
      const parteJ = window.OmImportar.jsonAParte(pj);
      const origenJ = 'JSON «' + r.nombre + '» (modificado ' + cuando + ') · ' + altas;
      if (parteJ.trim()) {
        if (aplicarParte(parteJ, origenJ)) {
          datos().ultimaLecturaSeguimiento = { modificado: r.modificado };
          A.guardar({ ultimaLecturaSeguimiento: datos().ultimaLecturaSeguimiento });
        }
      } else {
        datos().ultimaLecturaSeguimiento = { modificado: r.modificado };
        A.guardar({ ultimaLecturaSeguimiento: datos().ultimaLecturaSeguimiento });
        $('#cal-estado').textContent = '✔ Seguimiento cargado · ' + origenJ + '. No traía estados ni fechas de buques: el calendario se completa con el parte.';
        pintarResultado({ avisos: rs.avisos }, []);
        pintar();
      }
      return;
    }
    const p = K.parteDeArchivo(r.texto);
    if (p.origen === 'sin-bloque') {
      $('#cal-estado').textContent = 'El archivo «' + r.nombre + '» aún no trae el bloque del parte. Pídele a Claude, una vez, que añada al artefacto el bloque <pre id="parte-om" hidden> con el parte (va en el texto de «📋 Pedir parte a Claude»).';
      return;
    }
    if (aplicarParte(p.texto, 'Archivo «' + r.nombre + '» (modificado ' + cuando + ')')) {
      datos().ultimaLecturaSeguimiento = { modificado: r.modificado };
      A.guardar({ ultimaLecturaSeguimiento: datos().ultimaLecturaSeguimiento });
    }
  }

  function aplicarParte(textoArchivo, origen) {
    const texto = typeof textoArchivo === 'string' ? textoArchivo : $('#cal-parte-texto').value;
    const p = K.parsearParte(texto);
    if (!p.viajes.length && !p.bookings.length && !p.contenedores.length) {
      $('#cal-estado').textContent = 'No encontré ningún bloque de buque, booking ni contenedor ' + (origen ? 'en el ' + origen.toLowerCase() : 'en ese texto') + '. Revisa que sea el parte de Claude con «Buque:» / «Booking:».';
      return false;
    }
    const cuando = new Date().toISOString();
    const avisos = [];
    // Solo buques/viajes con carga tuya (de los BL o de bookings); lo demás se ignora y se avisa.
    const conocidos = new Set(todos().filter((v) => v.conCarga).map((v) => v.key));
    const deBookingsParte = p.bookings.filter((b) => b.buque).map((b) => K.claveViaje(b.buque, b.viaje));
    const viajesOk = p.viajes.filter((v) => conocidos.has(v.key) || deBookingsParte.includes(v.key));
    p.viajes.filter((v) => !viajesOk.includes(v)).forEach((v) => avisos.push(v.key + ': no lleva carga tuya registrada, se ignora (si es tuyo, añade su BL o su booking).'));
    // Bookings: solo los que están en seguimiento.
    const cambiosBk = [];
    for (const e of p.bookings) {
      const b = entradaDe(e);
      if (!b) {
        // Un BL con set guardado ya se sigue por su buque: no hace falta avisar.
        if (!e.numero && datos().extractos.some((x) => String(x.datos.bl || '').toUpperCase() === e.bl)) continue;
        avisos.push((e.numero ? 'Booking ' + e.numero : 'BL ' + e.bl) + ': no está en seguimiento, se ignora.'); continue;
      }
      for (const k of ['buque', 'viaje', 'estado', 'etd', 'zarpeConfirmado', 'fechaZarpe', 'etaNaviera']) {
        if (e[k] === null || e[k] === undefined || b[k] === e[k]) continue;
        (b.cambios = b.cambios || []).push({ cuando, campo: k, antes: b[k] == null ? '' : b[k], despues: e[k], fuente: (e.fuentes || []).join(', ') });
        cambiosBk.push({ key: nombreSeg(b), nombre: k, antes: b[k], despues: e[k] });
        b[k] = e[k];
      }
      if (e.nota) b.nota = e.nota;
    }
    // Si el seguimiento pone un BL/booking en otro buque o viaje que el del BL (trasbordo, rolada…),
    // su carga se sigue en el nuevo en todos los módulos; el BL (documento) no se toca.
    const movidos = [];
    for (const e of p.bookings) {
      if (!e.buque || !e.viaje) continue;
      const x = e.bl ? datos().extractos.find((y) => String(y.datos.bl || '').toUpperCase() === e.bl) : K.extractoDeBooking({ numero: e.numero }, datos().extractos);
      if (!x || !x.datos.buque) continue;
      const nueva = K.claveViaje(e.buque, e.viaje);
      const actual = K.claveViaje(K.buqueViajeDe(x).buque, K.buqueViajeDe(x).viaje);
      if (nueva === actual) continue;
      const delBL = K.claveViaje(x.datos.buque, x.datos.viaje);
      if (nueva === delBL) delete x.seguimiento;
      else x.seguimiento = { buque: e.buque, viaje: e.viaje, cuando, fuente: 'seguimiento' };
      movidos.push({ key: 'BL ' + x.datos.bl, nombre: 'Buque / viaje (seguimiento)', antes: actual, despues: nueva });
    }
    if (movidos.length) A.guardar({ extractos: datos().extractos });

    // Fechas de naviera de los bookings con buque: pasan a su viaje.
    // Y lo del portal del Mariel que venga en el bloque del booking (estado, ETA/arribo, manifiesto) también: allí manda.
    // Si el bloque no repite el buque, vale el que ya tiene el booking en seguimiento.
    const deBookings = p.bookings.filter((e) => !e.soloBL && entradaDe(e) && (e.buque || entradaDe(e).buque))
      .map((e) => { const b = entradaDe(e); const buque = e.buque || b.buque; const viaje = e.buque ? e.viaje : b.viaje;
        return { key: K.claveViaje(buque, viaje), etd: e.etd, zarpeConfirmado: e.zarpeConfirmado, fechaZarpe: e.fechaZarpe, etaNaviera: e.etaNaviera, fuentes: e.fuentes, ...(e.portal || {}) }; });
    const rechazados = datos().decisiones || [];
    const ap = K.aplicar(guardados(), [...viajesOk, ...deBookings], cuando, { respetarManual: true, rechazados });
    const lista = todos();
    for (const g of ap.viajes) {
      const v = lista.find((x) => x.key === g.key) || viajesOk.find((x) => x.key === g.key);
      if (v) Object.assign(g, { buque: v.buque, viaje: v.viaje, naviera: v.naviera || g.naviera });
    }
    datos().viajes = ap.viajes;
    // Contenedores: Descarga → patio, Salida → extracción, Entrada → devolución.
    const ct = window.OmContLogica.aplicarParte(datos().contenedores, p.contenedores, cuando, { rechazados });
    datos().contenedores = ct.contenedores;
    avisos.push(...ct.avisos);
    const cambios = [...ap.resumen, ...cambiosBk, ...movidos, ...ct.cambios];
    // Lo que pusiste a mano y el parte trae distinto: no se pisa, queda para que elijas.
    const nuevos = [...ap.conflictos, ...ct.conflictos].map((c) => ({ ...c, cuando }));
    const idC = (c) => [c.tipo, c.key, c.bl || '', c.campo].join('|');
    datos().conflictos = [...(datos().conflictos || []).filter((c) => !nuevos.some((n) => idC(n) === idC(c))), ...nuevos];
    // Acuse de recibo para Claude (va al archivo de estado): qué entró, qué no y qué no se entendió.
    const leg = (v) => (v == null || v === '' ? '—' : String(v).replace('T', ' '));
    datos().ultimaActualizacion = { cuando, origen: origen || '', cambios: cambios.length, avisos, noLeidas: p.noLeidas || [], conflictos: nuevos.length,
      detalle: cambios.slice(0, 80).map((c) => c.key + ' — ' + c.nombre + ': ' + leg(c.antes) + ' → ' + leg(c.despues)) };
    A.guardar({ viajes: datos().viajes, bookings: bookings(), contenedores: datos().contenedores, ultimaActualizacion: datos().ultimaActualizacion, conflictos: datos().conflictos });
    if ((p.noLeidas || []).length) avisos.push('Líneas del parte que no entendí (' + p.noLeidas.length + '): ' + p.noLeidas.slice(0, 5).join(' | ') + (p.noLeidas.length > 5 ? '…' : ''));
    if (nuevos.length) avisos.push(nuevos.length + ' dato(s) que pusiste a mano y el parte trae distinto: no los toqué. Elige arriba, en «Diferencias con Claude».');
    if (window.OmContenedores && document.querySelector('#vista-contenedores.activa')) window.OmContenedores.pintar();
    $('#cal-parte-texto').value = '';
    $('#cal-pegar-panel').hidden = true;
    $('#cal-pedido-panel').hidden = true;
    $('#cal-estado').textContent = '✔ Parte aplicado ' + new Date().toLocaleString('es-ES') + (origen ? ' · ' + origen : '') + ' · ' + p.viajes.length + ' buque(s), ' + p.bookings.length + ' booking(s), ' + p.contenedores.length + ' contenedor(es), ' + cambios.length + ' cambio(s).';
    pintarResultado({ avisos }, cambios);
    pintar();
    ultimo = { cambios, avisos, buques: p.viajes.length, bookings: p.bookings.length, contenedores: p.contenedores.length, conflictos: nuevos.length };
    return true;
  }
  let ultimo = null;

  // ---------- desde el chat de Om ----------
  // Lo que Beatriz pegue en el chat (el parte por plecas, el bloque del artefacto o el JSON del seguimiento)
  // se aplica igual que con «Actualizar»: buques, bookings y contenedores, cada cosa donde corresponde.
  // Devuelve null si el texto no es un parte (para que el chat siga con lo demás: BL, WhatsApp…).
  const conDatos = (p) => p.contenedores.length ||
    p.viajes.some((v) => v.estadoPortal || v.etaPortal || v.fechaArribo || v.manifiesto || v.etd || v.fechaZarpe || v.etaNaviera) ||
    p.bookings.some((b) => b.estado || b.etd || b.fechaZarpe || b.etaNaviera || (b.portal && (b.portal.estadoPortal || b.portal.etaPortal || b.portal.fechaArribo)));
  function desdeChat(textoPegado) {
    let texto = String(textoPegado || '');
    if (/id=["']parte-om["']/i.test(texto)) texto = K.parteDeArchivo(texto).texto;
    let altas = '';
    let avisosAltas = [];
    const pj = window.OmImportar && window.OmImportar.paqueteDeTexto(texto);
    if (pj) {
      if (/AAAA-MM-DD/.test(String(pj.generado || ''))) return { ok: false, texto: 'Eso es la plantilla del paquete, no trae datos reales.' };
      const d = datos();
      const plan = window.OmImportar.planificar({
        extractos: d.extractos, bookings: d.bookings, deudas: d.deudas, pagos: d.pagos, contenedores: d.contenedores, clientes: d.ajustes.clientes || [],
      }, pj);
      Object.assign(d, { extractos: plan.datos.extractos, bookings: plan.datos.bookings, deudas: plan.datos.deudas, pagos: plan.datos.pagos, contenedores: plan.datos.contenedores });
      d.ajustes.clientes = plan.datos.clientes;
      A.guardar({ extractos: d.extractos, bookings: d.bookings, deudas: d.deudas, pagos: d.pagos, contenedores: d.contenedores, ajustes: { clientes: d.ajustes.clientes } });
      const rs = plan.resumen;
      if (rs.bls.nuevos + rs.bls.completados + rs.bookings.nuevos + rs.bookings.completados + rs.contenedores.nuevos + rs.contenedores.completados) altas = 'BL ' + rs.bls.nuevos + ' nuevos / ' + rs.bls.completados + ' completados · bookings ' + rs.bookings.nuevos + ' nuevos / ' + rs.bookings.completados + ' completados · contenedores ' + rs.contenedores.nuevos + ' nuevos / ' + rs.contenedores.completados + ' completados';
      avisosAltas = rs.avisos || [];
      texto = window.OmImportar.jsonAParte(pj);
      if (!texto.trim()) { pintar(); return { ok: true, altas, cambios: [], avisos: avisosAltas }; }
    } else if (!conDatos(K.parsearParte(texto))) return null;
    ultimo = null;
    if (!aplicarParte(texto, 'Chat de Om') || !ultimo) return { ok: false, texto: $('#cal-estado').textContent || 'No pude aplicar ese parte.' };
    return { ok: true, altas, ...ultimo, avisos: [...avisosAltas, ...ultimo.avisos] };
  }

  const legible = (v) => (v == null || v === '' ? '—' : v === true ? 'Sí' : v === false ? 'No' : /^\d{4}-\d{2}-\d{2}T/.test(String(v)) ? fh(v) : String(v));

  function pintarResultado(r, cambios) {
    const caja = $('#cal-resultado');
    caja.replaceChildren(
      ...(r.avisos || []).map((a) => el('p', { class: 'aviso', text: '⚠ ' + a })),
      cambios.length ? el('ul', {}, cambios.map((c) => el('li', { text: c.key + ' — ' + c.nombre + ': ' + legible(c.antes) + ' → ' + legible(c.despues) }))) : el('p', { class: 'tenue', text: 'Sin cambios.' }),
    );
    caja.hidden = false;
  }

  // ---------- Diferencias con Claude (lo tuyo a mano frente al parte) ----------
  function resolver(c, usarClaude) {
    const idC = (x) => [x.tipo, x.key, x.bl || '', x.campo].join('|');
    const ahora = new Date().toISOString();
    if (usarClaude) {
      if (c.tipo === 'viaje') {
        const g = guardados().find((x) => x.key === c.key);
        if (g) { (g.cambios = g.cambios || []).push({ cuando: ahora, campo: c.campo, antes: g[c.campo] == null ? '' : g[c.campo], despues: c.claude, fuente: 'parte de Claude (elegido por Beatriz)' }); g[c.campo] = c.claude; }
      } else {
        const x = (datos().contenedores || []).find((y) => y.codigo === c.key && y.bl === c.bl);
        if (x) { x.cambios.push({ cuando: ahora, paso: c.campo, antes: x.pasos[c.campo] || '', despues: c.claude, nota: 'parte de Claude (elegido por Beatriz)' }); x.pasos[c.campo] = c.claude; x.actualizado = Date.now(); }
      }
    } else {
      datos().decisiones = [...(datos().decisiones || []), { tipo: c.tipo, key: c.key, bl: c.bl || '', campo: c.campo, claude: c.claude, cuando: ahora }].slice(-500);
    }
    datos().conflictos = (datos().conflictos || []).filter((x) => idC(x) !== idC(c));
    A.guardar({ viajes: datos().viajes, contenedores: datos().contenedores, conflictos: datos().conflictos, decisiones: datos().decisiones || [] });
    pintar();
  }
  function pintarConflictos() {
    const caja = $('#cal-conflictos');
    const cs = datos().conflictos || [];
    caja.hidden = !cs.length;
    if (!cs.length) { caja.replaceChildren(); return; }
    caja.replaceChildren(
      el('h2', { class: 'cu-h2', text: 'Diferencias con Claude (' + cs.length + ')' }),
      el('p', { class: 'tenue', text: 'Esto lo pusiste tú a mano y el parte de Claude trae otra cosa. No lo he tocado: elige cuál vale.' }),
      ...cs.map((c) => el('div', { class: 'cal-conflicto' }, [
        el('span', { class: 'flex', text: (c.tipo === 'contenedor' ? 'Contenedor ' + c.key + ' (BL ' + c.bl + ')' : c.key) + ' — ' + c.nombre + ': tú ' + legible(c.tuyo) + ' · Claude ' + legible(c.claude) }),
        el('button', { class: 'sec peq', text: 'Dejar el mío', onclick: () => resolver(c, false) }),
        el('button', { class: 'pri peq', text: 'Usar el de Claude', onclick: () => resolver(c, true) }),
      ])),
    );
  }

  function pintar() {
    pintarConflictos();
    const lista = todos();
    pintarMes(lista);
    pintarListas(lista);
    pintarBookings();
    const u = datos().ultimaActualizacion;
    if (u && !$('#cal-estado').textContent) $('#cal-estado').textContent = 'Último parte aplicado: ' + new Date(u.cuando).toLocaleString('es-ES') + ' · ' + u.cambios + ' cambio(s).';
    const navs = [...new Set([...datos().extractos.map((x) => x.datos.naviera), ...bookings().map((b) => b.naviera)].filter(Boolean))].sort();
    $('#bk-lista-navieras').replaceChildren(...navs.map((n) => el('option', { value: n })));
    $('#cal-lista-bl').replaceChildren(...datos().extractos.map((x) => el('option', { value: x.datos.bl })));
  }

  // ---------- eventos ----------
  $('#cal-ant').addEventListener('click', () => { est.mes = new Date(est.mes.getFullYear(), est.mes.getMonth() - 1, 1); est.dia = null; pintar(); });
  $('#cal-sig').addEventListener('click', () => { est.mes = new Date(est.mes.getFullYear(), est.mes.getMonth() + 1, 1); est.dia = null; pintar(); });
  $('#cal-hoy').addEventListener('click', () => { const d = new Date(); est.mes = new Date(d.getFullYear(), d.getMonth(), 1); est.dia = null; pintar(); });
  $('#cal-pedir').addEventListener('click', pedirParte);
  $('#cal-pegar').addEventListener('click', () => { $('#cal-pegar-panel').hidden = false; $('#cal-parte-texto').focus(); });
  $('#cal-pegar-cerrar').addEventListener('click', () => { $('#cal-pegar-panel').hidden = true; });
  $('#cal-pedido-cerrar').addEventListener('click', () => { $('#cal-pedido-panel').hidden = true; });
  $('#cal-aplicar').addEventListener('click', () => aplicarParte());
  $('#cal-actualizar').addEventListener('click', () => actualizarDesdeArchivo(false));
  // Lectura automática: al abrir Om y cada vez que Claude cambia el archivo del seguimiento.
  let leyendo = false;
  async function lecturaAuto() {
    if (leyendo) return;
    leyendo = true;
    try {
      const antes = (datos().ultimaActualizacion || {}).cuando;
      await actualizarDesdeArchivo(true);
      const u = datos().ultimaActualizacion || {};
      if (u.cuando && u.cuando !== antes) A.aviso('Om leyó el parte nuevo de Claude: ' + u.cambios + ' cambio(s)' + (u.conflictos ? ' · ' + u.conflictos + ' diferencia(s) para que elijas en el Calendario' : '') + '.');
    } finally { leyendo = false; }
  }
  if (window.om.onSeguimientoCambiado) window.om.onSeguimientoCambiado(lecturaAuto);
  setTimeout(lecturaAuto, 2500);
  $('#bk-añadir').addEventListener('click', añadirBooking);
  $('#cal-nuevo-booking').addEventListener('click', () => { $('#bk-panel').open = true; $('#bk-panel').scrollIntoView({ behavior: 'smooth' }); $('#bk-numero').focus(); });

  function reporte() {
    return {
      lista: todos(), mes: est.mes, fh,
      bookings: bookings().map((b) => ({ ...b, blSet: blDeBooking(b), bv: buqueDeBooking(b) })),
      ultima: datos().ultimaActualizacion,
    };
  }

  window.OmCalendario = { pintar, reporte, desdeChat, legible };
})();
