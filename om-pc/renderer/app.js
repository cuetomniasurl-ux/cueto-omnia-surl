/* Om para PC — interfaz. */
(function () {
  'use strict';

  // Cliente: lo asigna Beatriz a mano. Nunca se rellena solo; vacío = sin cliente.
  const clienteDeRegistro = (x) => String(x.cliente || '').trim();
  const SIN_CLIENTE = '__sin__';

  const $ = (s) => document.querySelector(s);
  const estado = {
    datos: { ajustes: {}, extractos: [], chat: [] },
    actuales: [], // [{ datos, cliente, notas, exp }]
    ocupado: false,
  };

  // ---------- utilidades ----------
  function el(tag, props, hijos) {
    const n = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
        else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
      }
    }
    (hijos || []).forEach((h) => h && n.append(h));
    return n;
  }

  let tToast;
  function aviso(texto) {
    const t = $('#toast');
    t.textContent = texto;
    t.classList.add('ver');
    clearTimeout(tToast);
    tToast = setTimeout(() => t.classList.remove('ver'), 1800);
  }

  async function copiar(texto) {
    try {
      await navigator.clipboard.writeText(texto);
      aviso('Copiado');
    } catch {
      aviso('No se pudo copiar');
    }
  }

  function opcionesFormato() {
    return { separador: estado.datos.ajustes.separador, ocultarVacios: estado.datos.ajustes.ocultarVacios };
  }

  function saludo(nombre) {
    const h = new Date().getHours();
    return (h < 12 ? 'Buenos días' : 'Buenas tardes') + (nombre ? ' ' + nombre : '');
  }

  function fecha(ts) {
    return new Date(ts).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  const guardar = (parcial) => window.om.guardar(parcial);

  // ---------- navegación ----------
  function irA(vista) {
    document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('activo', b.dataset.vista === vista));
    document.querySelectorAll('.vista').forEach((v) => v.classList.toggle('activa', v.id === 'vista-' + vista));
    if (vista === 'historial') { pintarListaClientes(); pintarHistorial(); }
    if (vista === 'ajustes') pintarClientes();
    if (vista === 'cuentas' && window.OmCuentas) window.OmCuentas.pintar();
    if (vista === 'contenedores' && window.OmContenedores) window.OmContenedores.pintar();
    if (vista === 'calendario' && window.OmCalendario) window.OmCalendario.pintar();
    if (vista === 'metas' && window.OmMetas) window.OmMetas.pintar();
    if (vista === 'parte' && window.OmParte) window.OmParte.pintar();
    if (vista === 'conciliaciones' && window.OmConciliaciones) window.OmConciliaciones.pintar();
    if (vista === 'clientes' && window.OmClientes) window.OmClientes.pintar();
    if (vista === 'chat') $('#chat-texto').focus();
  }
  document.querySelectorAll('.nav').forEach((b) => b.addEventListener('click', () => irA(b.dataset.vista)));

  function pintarModo() {
    const m = $('#modo');
    m.replaceChildren(
      el('b', { text: '● Om local' }),
      document.createTextNode('Todo en este PC, sin APIs de pago. El seguimiento de buques llega con el parte de Claude.'),
    );
    $('#chat-sub').textContent = 'Adjunta el set con 📎 (o arrástralo), pega un BL o el parte de Claude, o escribe "ayuda".';
  }

  // ---------- extractos ----------
  // Clientes ya usados, para autocompletar y para el filtro del historial.
  function clientesConocidos() {
    const set = new Set([...(estado.datos.ajustes.clientes || []), ...estado.datos.extractos.map(clienteDeRegistro), ...(estado.datos.contenedores || []).flatMap((c) => [c.clienteCarga, c.clienteEquipo].map((v) => String(v || '').trim()))].filter(Boolean));
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }
  function pintarListaClientes() {
    $('#lista-clientes').replaceChildren(...clientesConocidos().map((c) => el('option', { value: c })));
    const sel = $('#h-cliente');
    const actual = sel.value;
    const cuenta = (c) => estado.datos.extractos.filter((x) => clienteDeRegistro(x) === c).length;
    const sin = cuenta('');
    sel.replaceChildren(
      el('option', { value: '', text: 'Todos los clientes (' + estado.datos.extractos.length + ')' }),
      el('option', { value: SIN_CLIENTE, text: '— Sin cliente (' + sin + ') —', selected: actual === SIN_CLIENTE }),
      ...clientesConocidos().map((c) => el('option', { value: c, text: c + ' (' + cuenta(c) + ')', selected: c === actual })),
    );
    const btn = $('#h-sin-cliente');
    btn.hidden = !sin;
    btn.textContent = '⚠ ' + sin + ' sin cliente';
  }

  function textoActual() {
    return estado.actuales.map((a) => window.OmBL.formatear(a.datos, opcionesFormato())).join('\n\n');
  }

  function pintarExtractos() {
    const cont = $('#bl-bloques');
    const n = estado.actuales.length;
    $('#bl-cuenta').textContent = n ? n + (n === 1 ? ' BL' : ' BL distintos') : 'Sin extractos todavía';
    ['#bl-copiar-todo', '#bl-exportar', '#bl-guardar', '#bl-expediente'].forEach((s) => { $(s).disabled = !n; });
    if (!n) {
      cont.replaceChildren(el('div', { class: 'vacio', text: 'Aquí saldrá un bloque por cada BL, listo para copiar.' }));
      return;
    }
    const resumen = resumenSet();
    cont.replaceChildren(...(resumen ? [el('div', { class: 'set-resumen', text: resumen })] : []), ...estado.actuales.map((a, i) => {
      const previa = el('pre', { class: 'vista-previa' });
      const refrescar = () => { previa.textContent = window.OmBL.formatear(a.datos, opcionesFormato()); };
      const campos = el('div', { class: 'campos' });
      // Contenedores y precintos: uno debajo del otro (en los datos se guardan separados por coma).
      const enLista = (k) => k === 'contenedores' || k === 'precintos';
      const aLineas = (v) => String(v || '').split(/\s*,\s*/).filter(Boolean).join('\n');
      const deLineas = (v) => String(v || '').split(/\n+/).map((x) => x.trim()).filter(Boolean).join(', ');
      window.OmBL.CAMPOS.forEach(([k, etiqueta]) => {
        const id = 'c' + i + '-' + k;
        const lista = enLista(k);
        const inp = lista
          ? el('textarea', { id, class: 'campo-lista' + (a.datos[k] ? '' : ' vacio-campo'), rows: String(Math.max(1, aLineas(a.datos[k]).split('\n').length)) })
          : el('input', { type: 'text', id, value: a.datos[k] || '', class: a.datos[k] ? '' : 'vacio-campo' });
        if (lista) inp.value = aLineas(a.datos[k]);
        inp.addEventListener('input', () => {
          a.datos[k] = lista ? deLineas(inp.value) : inp.value;
          if (lista) inp.rows = Math.max(1, inp.value.split('\n').length);
          inp.classList.toggle('vacio-campo', !inp.value.trim());
          refrescar();
          if (k === 'bl') cab.querySelector('b').textContent = 'BL ' + (inp.value || 'sin número');
        });
        campos.append(el('label', { for: id, text: etiqueta }), inp);
      });
      if (a.cliente === undefined) a.cliente = '';
      const sel = el('input', { type: 'text', class: 'cliente' + (a.cliente ? '' : ' falta'), list: 'lista-clientes', value: a.cliente, placeholder: 'Asignar cliente…', 'aria-label': 'Cliente', title: 'Cliente al que pertenece este BL' });
      sel.addEventListener('input', () => { a.cliente = sel.value; sel.classList.toggle('falta', !sel.value.trim()); if (a.repintarCarpeta) a.repintarCarpeta(); });
      const cab = el('div', { class: 'bloque-cab' }, [
        el('b', { text: 'BL ' + (a.datos.bl || 'sin número') }),
        el('span', { class: 'flex' }),
        sel,
        el('button', { class: 'sec peq', text: 'Copiar', onclick: () => copiar(previa.textContent) }),
        el('button', { class: 'sec peq', text: 'Quitar', onclick: () => { estado.actuales.splice(i, 1); pintarExtractos(); } }),
      ]);
      refrescar();
      const notas = a.notas || [];
      const cotejo = notas.length ? el('div', { class: 'cotejo' }, [
        el('div', { class: 'cotejo-cab' }, [
          el('b', { text: 'Cotejo con el set' }),
          el('span', { class: 'tenue', text: notas.filter(([k]) => k === 'mal').length ? ' · ' + notas.filter(([k]) => k === 'mal').length + ' discrepancia(s)' : ' · todo cuadra' }),
          el('span', { class: 'flex' }),
          el('button', { class: 'sec peq', text: 'Copiar cotejo', onclick: () => copiar(window.OmBL.formatearCotejo(notas)) }),
        ]),
        ...notas.map(([k, t]) => el('div', { class: 'nota ' + k, text: (k === 'ok' ? '✔ ' : '✖ ') + t })),
      ]) : null;
      a.exp = a.exp || { factura: '', producto: window.OmBL.productoCorto(a.datos.descripcion) };
      const carpeta = el('div', { class: 'carpeta' });
      const pintarCarpeta = () => {
        const nav = String(a.datos.naviera || '').trim().toUpperCase().split(' ')[0];
        let buque = String(a.datos.buque || '').trim().toUpperCase();
        if (nav && buque.startsWith(nav + ' ')) buque = buque.slice(nav.length + 1);
        carpeta.textContent = '📁 #### ' + ['BL ' + (a.datos.bl || '?'), a.exp.producto, a.cliente, a.exp.factura, buque, a.datos.viaje]
          .map((x) => String(x || '').trim().toUpperCase()).filter(Boolean).join(' ') + '  (si ya hay carpeta de este BL, se usa esa)';
      };
      const campoExp = (k, etiqueta) => {
        const id = 'e' + i + '-' + k;
        const inp = el('input', { type: 'text', id, value: a.exp[k] || '' });
        inp.addEventListener('input', () => { a.exp[k] = inp.value; pintarCarpeta(); });
        return [el('label', { for: id, text: etiqueta }), inp];
      };
      pintarCarpeta();
      a.repintarCarpeta = pintarCarpeta;
      const exp = el('div', { class: 'expediente' }, [...campoExp('factura', 'Factura'), ...campoExp('producto', 'Producto'), carpeta]);
      // El nombre de carpeta se actualiza también al corregir BL, buque o viaje.
      campos.addEventListener('input', pintarCarpeta);
      // Al lado de los campos: los datos importantes (no el BL repetido en texto; ese se copia con «Copiar»).
      const clave = datosImportantes(a, i);
      campos.addEventListener('input', clave.refrescar);
      return el('div', { class: 'bloque' }, [cab, cotejo, exp, el('div', { class: 'bloque-cuerpo' }, [campos, clave.caja])]);
    }));
  }

  // Analiza un BL suelto o un set completo. Devuelve los BL (con su cotejo)
  // y deja en estado.documentos qué documentos trae el set.
  // Valor CIF del BL y lo que toca pagar a la importadora (CIF × %).
  function porcentaje() {
    const p = Number(estado.datos.ajustes.porcentajeImportadora);
    return Number.isFinite(p) && p >= 0 ? p : 6;
  }
  function dinero(v, moneda) {
    if (v == null || !Number.isFinite(v)) return '—';
    return (moneda || 'USD') + ' ' + new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' }).format(v);
  }
  // ---------- Datos importantes del BL ----------
  // Salida, llegada y manifiesto (del seguimiento: Calendario), booking, CIF y su %, cantidad y pesos.
  const fhCorta = (v) => {
    if (!v) return '';
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  function seguimientoDe(d) {
    const K = window.OmCalLogica;
    if (!K) return null;
    // El buque/viaje que manda es el del seguimiento si cambió (trasbordo, rolada…).
    const guardado = d.bl ? (estado.datos.extractos || []).find((x) => String(x.datos.bl || '').toUpperCase() === String(d.bl).toUpperCase()) : null;
    const bv = guardado && guardado.seguimiento && guardado.seguimiento.buque ? guardado.seguimiento : d;
    const key = K.claveViaje(bv.buque, bv.viaje);
    const v = bv.buque ? (estado.datos.viajes || []).find((x) => x.key === key) : null;
    const normBk = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const bk = (estado.datos.bookings || []).find((b) => (d.bl && b.bl && normBk(b.bl) === normBk(d.bl)) ||
      (d.booking && b.numero && K.mismoBooking(b.numero, d.booking)) || (b.numero && d.bl && K.bookingEnBL(b.numero, d.bl)));
    if (!v && !bk) return null;
    const x = { ...(bk || {}), ...(v || {}) };
    const salida = x.fechaZarpe ? fhCorta(x.fechaZarpe) + ' (zarpó)' : x.etd ? fhCorta(x.etd) + ' (ETD)' : '';
    const llegada = x.estadoPortal && /ARRIB|ATRAC|OPERANDO|DESCARG|EN PUERTO|BERTH|ARRIVED/i.test(x.estadoPortal)
      ? fhCorta(x.fechaArribo || x.etaPortal) + ' (arribado)'
      : x.etaPortal ? fhCorta(x.etaPortal) + ' (ETA Mariel)' : x.etaNaviera ? fhCorta(x.etaNaviera) + ' (ETA naviera)' : '';
    return { salida, llegada, manifiesto: x.manifiesto || '', booking: bk && bk.numero ? bk.numero : '' };
  }
  function datosImportantes(a, i) {
    const caja = el('div', { class: 'clave' });
    const filas = el('dl', { class: 'clave-lista' });
    a.cif = a.cif || { valor: null, moneda: 'USD', aviso: '' };
    const idCif = 'k-cif' + i;
    const inp = el('input', { type: 'text', id: idCif, inputmode: 'decimal', value: a.cif.valor != null ? String(a.cif.valor).replace('.', ',') : '', placeholder: 'Valor CIF', class: a.cif.valor != null ? '' : 'vacio-campo' });
    const mon = el('select', { 'aria-label': 'Moneda del CIF' }, window.OmBL.MONEDAS.map((m) => el('option', { value: m, text: m, selected: m === a.cif.moneda })));
    // Las filas se crean una vez; al refrescar solo cambia el texto (así el CIF no pierde el cursor).
    const dd = {};
    const fila = (k, etq) => { dd[k] = el('dd'); return [el('dt', { text: etq }), dd[k]]; };
    const ptc = el('dt');
    dd.pct = el('dd');
    filas.append(...fila('salida', 'Salida'), ...fila('llegada', 'Llegada'), ...fila('manifiesto', 'Manifiesto'), ...fila('booking', 'Booking'),
      el('dt', {}, [el('label', { for: idCif, text: 'CIF' })]), el('dd', { class: 'clave-cif' }, [inp, mon]), ptc, dd.pct,
      ...fila('conts', 'Contenedores'), ...fila('cantidad', 'Cantidad'), ...fila('neto', 'Peso neto'), ...fila('bruto', 'Peso bruto'));
    dd.conts.classList.add('clave-conts');
    const poner = (k, val, falta) => { dd[k].textContent = val || falta || '—'; dd[k].classList.toggle('falta', !val); };
    const refrescar = () => {
      const d = a.datos;
      const s = seguimientoDe(d);
      const sinSeg = 'No está en el seguimiento';
      const pct = porcentaje();
      const c = window.OmBL.comision(a.cif.valor, pct);
      poner('salida', s && s.salida, s ? 'Sin fecha' : sinSeg);
      poner('llegada', s && s.llegada, s ? 'Sin fecha' : sinSeg);
      poner('manifiesto', s && s.manifiesto, s ? 'Sin manifiesto' : sinSeg);
      poner('booking', d.booking || (s && s.booking), 'Sin booking');
      ptc.textContent = pct + '% del CIF';
      poner('pct', c == null ? '' : dinero(c, a.cif.moneda), 'Sin CIF');
      const cs = String(d.contenedores || '').split(/\s*,\s*/).filter(Boolean);
      poner('conts', cs.length ? cs.length + ':\n' + cs.join('\n') : '', 'Sin contenedores');
      poner('cantidad', d.bultos);
      poner('neto', d.pesoNeto);
      poner('bruto', d.pesoBruto);
    };
    inp.addEventListener('input', () => {
      const v = window.OmBL.aNumero(inp.value);
      a.cif.valor = v && v > 0 ? v : null;
      a.cif.aviso = '';
      inp.classList.toggle('vacio-campo', a.cif.valor == null);
      refrescar();
    });
    mon.addEventListener('change', () => { a.cif.moneda = mon.value; refrescar(); });
    refrescar();
    caja.append(el('div', { class: 'clave-tit', text: 'Datos importantes' }), filas);
    return { caja, refrescar };
  }

  function filaCif(a, i) {
    a.cif = a.cif || { valor: null, moneda: 'USD', aviso: '' };
    const id = 'cif' + i;
    const inp = el('input', { type: 'text', id, inputmode: 'decimal', value: a.cif.valor != null ? String(a.cif.valor).replace('.', ',') : '', placeholder: 'Valor CIF', class: a.cif.valor != null ? '' : 'vacio-campo' });
    const mon = el('select', { 'aria-label': 'Moneda' }, window.OmBL.MONEDAS.map((m) => el('option', { value: m, text: m, selected: m === a.cif.moneda })));
    const res = el('span', { class: 'cif-res' });
    const pintar = () => {
      const pct = porcentaje();
      const c = window.OmBL.comision(a.cif.valor, pct);
      res.textContent = c == null ? (a.cif.aviso || 'Sin CIF: no genera cuenta por pagar.') : pct + '% a la importadora: ' + dinero(c, a.cif.moneda);
      res.classList.toggle('falta', c == null);
    };
    inp.addEventListener('input', () => {
      const v = window.OmBL.aNumero(inp.value);
      a.cif.valor = v && v > 0 ? v : null;
      a.cif.aviso = '';
      inp.classList.toggle('vacio-campo', a.cif.valor == null);
      pintar();
    });
    mon.addEventListener('change', () => { a.cif.moneda = mon.value; pintar(); });
    pintar();
    return el('div', { class: 'cif-fila' }, [el('label', { for: id, text: 'CIF' }), inp, mon, res]);
  }

  function analizarTexto(texto) {
    const r = window.OmBL.analizarSet(texto);
    estado.documentos = r.documentos;
    return r.bls
      .filter((b) => Object.values(b.datos).some((v) => v))
      .map((b) => {
        // Factura(s) del set que corresponden a este BL.
        const docsFactura = (r.documentos || [])
          .filter((d) => d.tipo === 'factura' && (!d.datos.bl || d.datos.bl === b.datos.bl));
        const facturas = docsFactura.filter((d) => d.datos.numero).map((d) => d.datos.numero);
        const previo = estado.datos.extractos.find((x) => b.datos.bl && x.datos.bl.toUpperCase() === b.datos.bl.toUpperCase());
        const calc = window.OmBL.cifDeFacturas(docsFactura);
        // CIF: el de las facturas del set si es CIF; si no, el que ya tuviera registrado este BL.
        const cif = calc.valor != null
          ? { valor: calc.valor, moneda: calc.moneda, fuente: calc.fuente, aviso: '' }
          : (previo && previo.cif && previo.cif.valor != null
            ? { ...previo.cif, aviso: '' }
            : { valor: null, moneda: calc.moneda || 'USD', fuente: '', aviso: calc.aviso });
        return {
          nuevoSet: true, // viene de revisar un set: al guardarlo se anota la llegada del BL
          cif,
          datos: b.datos, notas: b.notas,
          // Solo el cliente que Beatriz ya asignó a este mismo BL; si no, vacío.
          cliente: clienteDeRegistro(estado.datos.extractos.find((x) => b.datos.bl && x.datos.bl.toUpperCase() === b.datos.bl.toUpperCase()) || {}),
          exp: { factura: [...new Set(facturas)].join('+'), producto: window.OmBL.productoCorto(b.datos.descripcion) },
          // Facturas del set (número, fecha, total) para las conciliaciones.
          facturasSet: docsFactura.filter((d) => d.datos.numero).map((d) => ({ numero: d.datos.numero, fecha: d.datos.fecha || '', total: d.datos.totalValor || null, moneda: d.datos.moneda || '', incoterm: d.datos.incoterm || '' })),
        };
      });
  }

  // ---------- Visor del set: el PDF tal cual (visor de Chromium) junto al extracto ----------
  // lista: [{ nombre, datos (ArrayBuffer o Uint8Array), ruta }]. El Blob copia los bytes al momento.
  function mostrarDocumentos(lista) {
    (estado.pdfs || []).forEach((p) => URL.revokeObjectURL(p.url));
    estado.pdfs = (lista || []).map((p) => ({ nombre: p.nombre, ruta: p.ruta || '', url: URL.createObjectURL(new Blob([p.datos], { type: 'application/pdf' })) }));
    estado.docActivo = estado.pdfs.length ? 0 : -1;
    pintarDocs();
  }
  const nombreCorto = (n) => { const b = String(n).replace(/\.pdf$/i, ''); const m = b.match(/^\d+_[^_]+_(.+)$/); return (m ? m[1] : b).replace(/_/g, ' '); };
  function pintarDocs() {
    const docs = estado.pdfs || [];
    const hay = docs.length > 0;
    const verTexto = !hay || estado.docActivo < 0;
    $('#bl-docs').hidden = !hay;
    $('#bl-docs').classList.toggle('solo-tabs', verTexto);
    document.querySelector('.panel.entrada').classList.toggle('con-docs', hay);
    $('#bl-texto').hidden = !verTexto;
    $('#bl-doc').hidden = verTexto;
    if (!hay) { $('#bl-doc').removeAttribute('src'); return; }
    const actual = docs[estado.docActivo];
    $('#bl-doc-tabs').replaceChildren(
      ...docs.map((p, i) => el('button', { class: 'doc-tab' + (i === estado.docActivo ? ' activo' : ''), type: 'button', text: '📄 ' + nombreCorto(p.nombre), title: p.nombre,
        onclick: () => { estado.docActivo = i; pintarDocs(); } })),
      el('button', { class: 'doc-tab' + (verTexto ? ' activo' : ''), type: 'button', text: 'Texto leído', title: 'El texto que Om saca del PDF para hacer el extracto',
        onclick: () => { estado.docActivo = -1; pintarDocs(); } }),
      ...(actual && actual.ruta ? [el('button', { class: 'doc-tab externo', type: 'button', text: '↗ Abrir en mi lector', title: 'Abrir ' + actual.nombre + ' en el lector de PDF del PC',
        onclick: async () => { if (!(await window.om.abrirDocumento(actual.ruta))) aviso('No pude abrir ese PDF (¿lo moviste o borraste?)'); } })] : []),
    );
    if (actual && $('#bl-doc').getAttribute('src') !== actual.url) $('#bl-doc').setAttribute('src', actual.url);
  }

  function resumenSet() {
    const docs = estado.documentos || [];
    if (docs.length < 2) return '';
    return 'Set: ' + docs.map((d) => d.nombre + (d.datos.numero ? ' ' + d.datos.numero : '') + (d.paginas > 1 ? ' (' + d.paginas + ' págs.)' : '')).join(' · ');
  }

  function sacarExtracto() {
    const texto = $('#bl-texto').value;
    const av = $('#bl-aviso');
    av.textContent = '';
    if (!texto.trim()) { av.textContent = 'Pega el texto del BL o suelta un archivo.'; return; }
    const nuevos = analizarTexto(texto);
    if (!nuevos.length) { av.textContent = 'No encontré datos de BL en ese texto. Revisa que sea el BL y no otro documento.'; return; }
    estado.actuales = nuevos;
    const sinNumero = nuevos.filter((n) => !n.datos.bl).length;
    if (sinNumero) av.textContent = 'Ojo: ' + (sinNumero === 1 ? 'un bloque no tiene' : sinNumero + ' bloques no tienen') + ' número de BL. Complétalo antes de guardar.';
    pintarExtractos();
  }

  // .rar / .zip: se descomprime, se leen todos los PDF/TXT como un solo set
  // y el expediente guardará todos los archivos de dentro.
  async function leerComprimido(archivo) {
    const av = $('#bl-aviso');
    const ruta = window.om.rutaDeArchivo(archivo);
    if (!ruta) { av.textContent = 'No pude acceder a ' + archivo.name + '.'; return; }
    av.textContent = 'Descomprimiendo ' + archivo.name + '…';
    const r = await window.om.descomprimir(ruta);
    if (r.error) {
      av.textContent = r.codigo === 'contraseña'
        ? 'El RAR tiene contraseña. Ábrelo con WinRAR y suelta aquí los PDF.'
        : r.error;
      return;
    }
    const partes = [];
    const sinTexto = [];
    const otros = [];
    const vista = [];
    for (const a of r.archivos) {
      if (/\.pdf$/i.test(a.nombre) && a.datos) {
        vista.push({ nombre: a.nombre, datos: a.datos.slice(), ruta: a.ruta });
        const t = await window.OmPDF.textoDePDF(a.datos);
        if (t.replace(/\s/g, '').length < 40) sinTexto.push(a.nombre); else partes.push(window.OmBL.marcaArchivo(a.nombre) + t);
      } else if (/\.txt$/i.test(a.nombre) && a.datos) {
        partes.push(window.OmBL.marcaArchivo(a.nombre) + new TextDecoder().decode(a.datos));
      } else {
        otros.push(a.nombre);
      }
    }
    estado.archivoSet = r.archivos.map((a) => a.ruta);
    mostrarDocumentos(vista);
    // Cada archivo empieza como página nueva para que el set reconozca cada documento.
    $('#bl-texto').value = partes.join('\n\f\n');
    const notas = [archivo.name + ': ' + r.archivos.length + ' archivo(s), ' + partes.length + ' leído(s)'];
    if (sinTexto.length) notas.push('escaneados sin texto: ' + sinTexto.join(', '));
    if (otros.length) notas.push('se guardan sin leer: ' + otros.join(', '));
    if (!partes.length) { av.textContent = notas.join(' · ') + '. No hay ningún PDF con texto para sacar el extracto.'; return; }
    sacarExtracto();
    const previo = $('#bl-aviso').textContent;
    $('#bl-aviso').textContent = notas.join(' · ') + '.' + (previo ? ' ' + previo : '');
  }

  async function leerArchivo(archivo) {
    const av = $('#bl-aviso');
    if (/\.(rar|zip)$/i.test(archivo.name)) {
      try { await leerComprimido(archivo); } catch (err) { av.textContent = 'No pude abrir ' + archivo.name + ': ' + err.message; }
      return;
    }
    av.textContent = 'Leyendo ' + archivo.name + '…';
    try {
      let texto;
      if (/\.pdf$/i.test(archivo.name) || archivo.type === 'application/pdf') {
        if (!window.OmPDF) throw new Error('el lector de PDF no cargó');
        const buf = await archivo.arrayBuffer();
        mostrarDocumentos([{ nombre: archivo.name, datos: buf.slice(0), ruta: window.om.rutaDeArchivo(archivo) }]);
        texto = await window.OmPDF.textoDePDF(buf);
        estado.archivoSet = window.om.rutaDeArchivo(archivo);
        if (texto.replace(/\s/g, '').length < 40) {
          av.textContent = 'Ese PDF parece escaneado (es una imagen y no tiene texto): Om no puede leerlo. Pega el texto a mano o pídeselo a Claude.';
          return;
        }
      } else {
        texto = await archivo.text();
        estado.archivoSet = window.om.rutaDeArchivo(archivo);
      }
      $('#bl-texto').value = window.OmBL.marcaArchivo(archivo.name) + texto;
      av.textContent = '';
      sacarExtracto();
    } catch (err) {
      av.textContent = 'No pude leer el archivo: ' + err.message;
    }
  }

  // Varios archivos a la vez (BL.pdf + Factura.pdf + Packing.pdf…), o uno solo.
  // Un .rar/.zip suelto va por leerComprimido. Devuelve true si salió extracto.
  async function leerArchivos(lista) {
    const archivos = [...lista].filter(Boolean);
    if (!archivos.length) return false;
    const av = $('#bl-aviso');
    // Empieza limpio: si este archivo falla, no debe quedar el extracto del anterior.
    estado.actuales = [];
    estado.documentos = [];
    pintarExtractos();
    if (archivos.length === 1) {
      await leerArchivo(archivos[0]);
      return estado.actuales.length > 0;
    }
    const comprimidos = archivos.filter((a) => /\.(rar|zip)$/i.test(a.name));
    if (comprimidos.length) {
      av.textContent = 'Suelta el .rar/.zip solo, o los PDF sueltos, pero no mezclados.';
      return false;
    }
    av.textContent = 'Leyendo ' + archivos.length + ' archivos…';
    const partes = [];
    const sinTexto = [];
    const otros = [];
    archivos.sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
    const vista = [];
    for (const a of archivos) {
      try {
        if (/\.pdf$/i.test(a.name)) {
          const buf = await a.arrayBuffer();
          vista.push({ nombre: a.name, datos: buf.slice(0), ruta: window.om.rutaDeArchivo(a) });
          const t = await window.OmPDF.textoDePDF(buf);
          if (t.replace(/\s/g, '').length < 40) sinTexto.push(a.name); else partes.push(window.OmBL.marcaArchivo(a.name) + t);
        } else if (/\.txt$/i.test(a.name)) {
          partes.push(window.OmBL.marcaArchivo(a.name) + (await a.text()));
        } else {
          otros.push(a.name);
        }
      } catch {
        sinTexto.push(a.name);
      }
    }
    estado.archivoSet = archivos.map((a) => window.om.rutaDeArchivo(a)).filter(Boolean);
    mostrarDocumentos(vista);
    $('#bl-texto').value = partes.join('\n\f\n');
    const notas = [archivos.length + ' archivo(s), ' + partes.length + ' leído(s)'];
    if (sinTexto.length) notas.push('escaneados sin texto: ' + sinTexto.join(', '));
    if (otros.length) notas.push('se guardan sin leer: ' + otros.join(', '));
    if (!partes.length) { av.textContent = notas.join(' · ') + '. No hay ningún PDF con texto.'; return false; }
    sacarExtracto();
    const previo = av.textContent;
    av.textContent = notas.join(' · ') + '.' + (previo ? ' ' + previo : '');
    return estado.actuales.length > 0;
  }

  function guardarActuales(expedientes) {
    const faltan = estado.actuales.filter((a) => !String(a.datos.bl || '').trim());
    if (faltan.length) { aviso('Falta el número de BL en algún bloque'); return false; }
    const lista = estado.datos.extractos;
    let nuevos = 0, actualizados = 0;
    estado.actuales.forEach((a) => {
      const bl = a.datos.bl.trim().toUpperCase();
      const existente = lista.find((x) => x.datos.bl.toUpperCase() === bl);
      // Llegada del BL automática en Contenedores: solo con un set recién revisado (una vez por revisión).
      // Fecha del set con el que se trabaja (la última corrección manda): cierre de mes con Liana.
      const fechaSet = a.nuevoSet ? new Date().toISOString() : '';
      if (a.nuevoSet && window.OmContenedores) {
        window.OmContenedores.registrarLlegadaBL(bl, a.datos.contenedores, !!existente);
        a.nuevoSet = false;
      }
      if (existente) {
        existente.datos = { ...a.datos };
        existente.notas = a.notas || existente.notas || [];
        // El % se fija la primera vez que el BL tiene CIF; cambiar el % en Ajustes no altera deudas ya creadas.
        if (a.cif) existente.cif = { valor: a.cif.valor, moneda: a.cif.moneda || 'USD', fuente: a.cif.fuente || '', pct: (existente.cif && existente.cif.pct != null) ? existente.cif.pct : porcentaje(), manual: true };
        existente.conSet = true; // revisado en la app: una carga nueva de Claude ya no lo sustituye
        if (a.facturasSet && a.facturasSet.length) existente.facturas = a.facturasSet;
        if (fechaSet) existente.fechaSet = fechaSet;
        // La casilla ya viene con el cliente asignado; si Beatriz la vacía, el BL queda sin cliente.
        existente.cliente = String(a.cliente || '').trim();
        existente.actualizado = Date.now();
        if (expedientes && expedientes[bl]) existente.expediente = expedientes[bl];
        actualizados++;
      } else {
        lista.unshift({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), creado: Date.now(), cliente: String(a.cliente || '').trim(), datos: { ...a.datos }, notas: a.notas || [], cif: { valor: a.cif ? a.cif.valor : null, moneda: (a.cif && a.cif.moneda) || 'USD', fuente: (a.cif && a.cif.fuente) || '', pct: porcentaje() }, expediente: expedientes ? expedientes[bl] : undefined, facturas: a.facturasSet || [], fechaSet: fechaSet || undefined });
        nuevos++;
      }
    });
    guardar({ extractos: lista });
    const usados = estado.actuales.map((a) => String(a.cliente || '').trim()).filter(Boolean);
    if (usados.some((c) => !(estado.datos.ajustes.clientes || []).includes(c))) guardarListaClientes([...(estado.datos.ajustes.clientes || []), ...usados]);
    pintarListaClientes();
    if (!expedientes) aviso([nuevos && nuevos + ' guardado(s)', actualizados && actualizados + ' actualizado(s)'].filter(Boolean).join(', '));
    return true;
  }

  // ---------- expedientes ----------
  async function asegurarCarpeta() {
    if (estado.datos.ajustes.carpetaExpedientes) return true;
    if (!confirm('Aún no has elegido la carpeta donde se crean los expedientes. ¿La eliges ahora?')) return false;
    const ruta = await window.om.elegirCarpetaExpedientes();
    if (!ruta) return false;
    estado.datos.ajustes.carpetaExpedientes = ruta;
    pintarAjustes();
    return true;
  }

  // Datos del set guardado en la carpeta: sus PDF (o el extracto que dejó Om, o el historial).
  async function setGuardado(c) {
    const textos = [];
    let extracto = null;
    for (const p of c.pdfs || []) {
      if (p.texto != null) { extracto = p.texto; continue; }
      try { textos.push(await window.OmPDF.textoDePDF(p.datos)); } catch { /* PDF ilegible: se ignora */ }
    }
    if (textos.length) {
      const r = window.OmBL.analizarSet(textos.join('\n\f\n'));
      const b = r.bls.find((x) => String(x.datos.bl).toUpperCase() === c.bl) || r.bls[0];
      if (b) return { datos: b.datos, documentos: r.documentos, fuente: 'los PDF de la carpeta' };
    }
    if (extracto) return { datos: window.OmBL.leerExtractoGuardado(extracto), documentos: [], fuente: 'el extracto guardado' };
    const h = estado.datos.extractos.find((x) => String(x.datos.bl).toUpperCase() === c.bl);
    if (h) return { datos: h.datos, documentos: [], fuente: 'el historial' };
    return null;
  }

  // Ventana de comparación: diferencias de datos y archivos, con casillas para elegir qué va a la Papelera.
  async function compararConGuardado(lista) {
    const secciones = [];
    const casillas = [];
    for (const c of lista) {
      const a = estado.actuales.find((x) => String(x.datos.bl).trim().toUpperCase() === c.bl);
      const viejo = await setGuardado(c);
      const difs = viejo ? window.OmBL.diferencias(viejo, { datos: a ? a.datos : {}, documentos: estado.documentos || [] }) : null;
      const nuevosPorNombre = new Map((c.nuevos || []).map((n) => [n.nombre.toUpperCase(), n]));
      const hashesNuevos = new Set((c.nuevos || []).map((n) => n.hash));
      const filas = (c.existentes || []).map((f) => {
        const mismoNombre = nuevosPorNombre.get(f.nombre.toUpperCase());
        const identico = hashesNuevos.has(f.hash);
        const esExtracto = /^Extracto BL .*\.txt$/i.test(f.nombre);
        let estadoTxt; let marcar = false; let editable = true;
        if (identico) { estadoTxt = 'igual que en el set nuevo: se deja'; editable = false; }
        else if (esExtracto) { estadoTxt = 'se actualiza con el extracto nuevo'; editable = false; }
        else if (mismoNombre) { estadoTxt = 'el set nuevo trae otra versión'; marcar = true; }
        else if (f.deOm) { estadoTxt = 'lo puso Om con el set anterior'; marcar = true; }
        else { estadoTxt = 'solo está en la carpeta'; }
        const chk = el('input', { type: 'checkbox', checked: marcar, disabled: !editable });
        if (editable) casillas.push({ bl: c.bl, nombre: f.nombre, chk });
        return el('label', { class: 'cmp-fila' + (editable ? '' : ' tenue') }, [chk, el('span', { text: f.nombre }), el('span', { class: 'cmp-estado', text: estadoTxt })]);
      });
      const nuevos = (c.nuevos || []).map((n) => {
        const igual = (c.existentes || []).find((f) => f.hash === n.hash);
        const pisa = (c.existentes || []).find((f) => f.nombre.toUpperCase() === n.nombre.toUpperCase());
        return el('div', { class: 'cmp-fila' }, [el('span', { text: '➕' }), el('span', { text: n.nombre }),
          el('span', { class: 'cmp-estado', text: igual ? 'ya está igual en la carpeta' : pisa ? 'versión nueva de ' + pisa.nombre : 'archivo nuevo' })]);
      });
      secciones.push(el('div', { class: 'cmp-bl' }, [
        el('h3', { text: 'BL ' + c.bl + ' · ' + c.carpeta.nombre }),
        el('h4', { text: 'Qué cambia respecto a lo guardado' + (viejo ? ' (según ' + viejo.fuente + ')' : '') }),
        !viejo ? el('p', { class: 'tenue', text: 'No pude leer el set guardado (sin PDF con texto): compara los archivos abajo.' })
          : difs.length ? el('table', { class: 'ct-tabla cmp-difs' }, [
            el('thead', {}, [el('tr', {}, [el('th', { text: 'Dato' }), el('th', { text: 'Guardado' }), el('th', { text: 'Set nuevo' })])]),
            el('tbody', {}, difs.map((d) => el('tr', {}, [el('td', { text: d.campo }), el('td', { class: 'cmp-antes', text: d.antes }), el('td', { class: 'cmp-ahora', text: d.ahora })]))),
          ]) : el('p', { class: 'nota ok', text: '✔ Los datos del BL y de la factura son iguales a los guardados.' }),
        el('h4', { text: 'Archivos en la carpeta (marca los que van a la Papelera)' }),
        ...(filas.length ? filas : [el('p', { class: 'tenue', text: 'La carpeta está vacía.' })]),
        nuevos.length ? el('h4', { text: 'Archivos del set nuevo' }) : null,
        ...nuevos,
      ]));
    }
    return new Promise((resolver) => {
      const cerrar = (valor) => { fondo.remove(); resolver(valor); };
      const fondo = el('div', { class: 'modal-fondo' }, [el('div', { class: 'modal panel' }, [
        el('h2', { class: 'cu-h2', text: 'Este BL ya tiene carpeta: compara antes de sustituir' }),
        el('p', { class: 'tenue', text: 'Lo que no marques se queda. Si el set nuevo trae un archivo con el mismo nombre y no marcas el viejo, el nuevo se guarda como «(nuevo)». Lo que va a la Papelera se puede restaurar.' }),
        ...secciones,
        el('div', { class: 'fila modal-botones' }, [
          el('button', { class: 'pri', text: 'Sustituir en esa carpeta', onclick: () => {
            const dec = {};
            lista.forEach((c) => { dec[c.bl] = { quitar: casillas.filter((x) => x.bl === c.bl && x.chk.checked).map((x) => x.nombre) }; });
            cerrar(dec);
          } }),
          el('button', { class: 'sec', text: 'Cancelar', onclick: () => cerrar(null) }),
        ]),
      ])]);
      document.body.appendChild(fondo);
    });
  }

  async function guardarExpediente() {
    const av = $('#bl-aviso');
    if (estado.actuales.some((a) => !String(a.datos.bl || '').trim())) { aviso('Falta el número de BL en algún bloque'); return; }
    if (!(await asegurarCarpeta())) return;
    const items = estado.actuales.map((a) => ({
      bl: a.datos.bl.trim().toUpperCase(),
      factura: (a.exp && a.exp.factura || '').trim(),
      producto: (a.exp && a.exp.producto || '').trim(),
      cliente: String(a.cliente || '').trim(),
      buque: a.datos.buque, naviera: a.datos.naviera, viaje: a.datos.viaje,
      extracto: window.OmBL.formatear(a.datos, opcionesFormato()),
      cotejo: window.OmBL.formatearCotejo(a.notas || []),
    }));
    const pedido = { items, archivoRuta: estado.archivoSet || '', textoSet: $('#bl-texto').value };
    // ¿Ya hay carpeta de alguno de estos BL? Se compara con lo guardado y decide Beatriz.
    const cmp = await window.om.compararExpediente({ items, archivoRuta: pedido.archivoRuta });
    if (cmp.error) { av.textContent = cmp.error; return; }
    let r;
    const conCarpeta = cmp.items.filter((x) => x.carpeta);
    if (conCarpeta.length) {
      av.textContent = 'Comparando con lo que ya está guardado…';
      const decisiones = await compararConGuardado(conCarpeta);
      av.textContent = '';
      if (!decisiones) { aviso('No se ha guardado nada'); return; }
      r = await window.om.guardarExpediente({ ...pedido, sustituir: true, decisiones });
    } else {
      r = await window.om.guardarExpediente(pedido);
    }
    if (r.error) { av.textContent = r.error; return; }
    const porBL = {};
    r.resultados.forEach((x) => { porBL[x.bl] = { ruta: x.ruta, nombre: x.nombre, numero: x.numero }; });
    guardarActuales(porBL);
    av.replaceChildren(...r.resultados.map((x) => el('p', { class: 'resultado-exp' }, [
      document.createTextNode((x.sustituido ? '✔ Sustituido en ' : '✔ Creado ') + x.nombre +
        (x.eliminados && x.eliminados.length ? ' · ' + x.eliminados.length + ' archivo(s) viejo(s) a la Papelera' : '')),
      el('button', { class: 'sec peq', text: 'Abrir carpeta', onclick: () => window.om.abrirExpediente(x.ruta) }),
    ])));
    aviso(r.resultados.some((x) => x.sustituido) ? 'Set corregido sustituido' : 'Expediente creado');
  }
  $('#bl-expediente').addEventListener('click', guardarExpediente);

  $('#bl-analizar').addEventListener('click', sacarExtracto);
  // Al pegar con el cuadro vacío, saca el extracto sin tener que pulsar el botón.
  $('#bl-texto').addEventListener('paste', () => {
    estado.archivoSet = ''; // texto pegado: el expediente guarda el texto
    if ($('#bl-texto').value.trim()) return;
    setTimeout(sacarExtracto, 0);
  });
  $('#bl-copiar-todo').addEventListener('click', () => copiar(textoActual()));
  $('#bl-guardar').addEventListener('click', () => guardarActuales());
  $('#bl-exportar').addEventListener('click', async () => {
    const nombre = 'Extracto ' + estado.actuales.map((a) => a.datos.bl || 'BL').join(' ').slice(0, 80) + '.txt';
    if (await window.om.guardarTexto(nombre, textoActual())) aviso('Exportado');
  });
  $('#archivo').addEventListener('change', async (e) => { const f = [...e.target.files]; e.target.value = ''; await leerArchivos(f); });
  const zona = $('#soltar');
  ['dragenter', 'dragover'].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add('encima'); }));
  ['dragleave', 'drop'].forEach((ev) => zona.addEventListener(ev, () => zona.classList.remove('encima')));
  zona.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); leerArchivos(e.dataTransfer.files); });
  // Evita que soltar un archivo fuera de la zona abra el PDF dentro de la app.
  window.addEventListener('dragover', (e) => e.preventDefault());
  // Soltar en cualquier parte de la ventana: en el chat, lo recibe Om; en otra pantalla, va a Extractos.
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    if (!e.dataTransfer || !e.dataTransfer.files.length) return;
    recibirArchivos(e.dataTransfer.files);
  });
  // Ctrl+V de archivos copiados en el Explorador de Windows.
  document.addEventListener('paste', (e) => {
    const files = e.clipboardData && e.clipboardData.files;
    if (!files || !files.length) return;
    e.preventDefault();
    recibirArchivos(files);
  });

  function vistaActual() {
    const v = document.querySelector('.vista.activa');
    return v ? v.id.replace('vista-', '') : '';
  }

  async function recibirArchivos(files) {
    const lista = [...files];
    if (vistaActual() === 'chat') return adjuntarEnChat(lista);
    if (vistaActual() === 'cuentas' && window.OmCuentas) return window.OmCuentas.recibir(lista);
    irA('extractos');
    return leerArchivos(lista);
  }

  // ---------- historial ----------
  function pintarHistorial() {
    const q = $('#h-buscar').value.trim().toLowerCase();
    const cliente = $('#h-cliente').value;
    const lista = estado.datos.extractos.filter((x) =>
      (!cliente || clienteDeRegistro(x) === (cliente === SIN_CLIENTE ? '' : cliente)) &&
      (!q || Object.values(x.datos).join(' ').toLowerCase().includes(q)));
    const cont = $('#h-lista');
    if (!lista.length) {
      cont.replaceChildren(el('div', { class: 'vacio', text: !estado.datos.extractos.length ? 'Todavía no hay extractos guardados.'
        : cliente === SIN_CLIENTE ? 'Todos los BL tienen cliente. 👌' : 'Nada coincide con la búsqueda.' }));
      return;
    }
    cont.replaceChildren(...lista.map((x) => el('div', { class: 'h-item' }, [
      el('div', { class: 'info' }, [
        el('b', { text: 'BL ' + x.datos.bl }),
        el('div', { text: [x.datos.naviera, x.datos.contenedores, x.datos.consignatario].filter(Boolean).join(' · ') || '—' }),
        el('div', { text: fecha(x.actualizado || x.creado) }),
      ]),
      (x.notas || []).some(([k]) => k === 'mal') ? el('span', { class: 'etq mal', text: '✖ ' + x.notas.filter(([k]) => k === 'mal').length + ' discrepancia(s)' }) : null,
      campoClienteHistorial(x),
      x.expediente ? el('button', { class: 'sec peq', text: 'Exp. ' + x.expediente.numero, title: x.expediente.nombre, onclick: async () => {
        if (!(await window.om.abrirExpediente(x.expediente.ruta))) aviso('No encuentro esa carpeta: ¿se movió o renombró?');
      } }) : null,
      el('button', { class: 'sec peq', text: 'Copiar', onclick: () => copiar(window.OmBL.formatear(x.datos, opcionesFormato())) }),
      el('button', { class: 'sec peq', text: 'Abrir', onclick: () => { estado.actuales = [{ datos: { ...x.datos }, cliente: clienteDeRegistro(x), notas: x.notas || [], cif: x.cif ? { ...x.cif, aviso: '' } : undefined }]; estado.documentos = []; pintarExtractos(); irA('extractos'); } }),
      el('button', { class: 'sec peq', text: 'Borrar', onclick: () => {
        if (!confirm('¿Borrar el extracto del BL ' + x.datos.bl + '?')) return;
        estado.datos.extractos = estado.datos.extractos.filter((y) => y.id !== x.id);
        guardar({ extractos: estado.datos.extractos });
        pintarHistorial();
      } }),
    ])));
  }
  // Cliente editable en cada fila del historial: se asigna o cambia en cualquier momento.
  function campoClienteHistorial(x) {
    const inp = el('input', {
      type: 'text', class: 'cliente' + (clienteDeRegistro(x) ? '' : ' falta'), list: 'lista-clientes',
      value: clienteDeRegistro(x), placeholder: 'Asignar cliente…', 'aria-label': 'Cliente del BL ' + x.datos.bl,
    });
    const confirmar = () => {
      const nuevo = inp.value.trim();
      if (nuevo === clienteDeRegistro(x)) return;
      x.cliente = nuevo;
      x.actualizado = Date.now();
      guardar({ extractos: estado.datos.extractos });
      if (nuevo && !(estado.datos.ajustes.clientes || []).includes(nuevo)) guardarListaClientes([...(estado.datos.ajustes.clientes || []), nuevo]);
      pintarListaClientes();
      aviso(nuevo ? 'BL ' + x.datos.bl + ' → ' + nuevo : 'BL ' + x.datos.bl + ' sin cliente');
      inp.classList.toggle('falta', !nuevo);
      // Si estás filtrando "sin cliente", el BL recién asignado sale de la lista.
      if ($('#h-cliente').value) pintarHistorial();
    };
    inp.addEventListener('change', confirmar);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
    return inp;
  }

  function csvHistorial() {
    // Separador ";" y BOM para que Excel en español lo abra con tildes y columnas bien.
    const celda = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const cab = ['Cliente', 'Guardado', ...window.OmBL.CAMPOS.map(([, e]) => e), 'Discrepancias del set'];
    const filas = estado.datos.extractos.map((x) => [
      clienteDeRegistro(x), fecha(x.actualizado || x.creado), ...window.OmBL.CAMPOS.map(([k]) => x.datos[k]),
      (x.notas || []).filter(([k]) => k === 'mal').map(([, t]) => t).join(' | '),
    ]);
    return '\ufeff' + [cab, ...filas].map((f) => f.map(celda).join(';')).join('\r\n');
  }
  $('#h-csv').addEventListener('click', async () => {
    if (!estado.datos.extractos.length) { aviso('No hay extractos que exportar'); return; }
    const hoy = new Date().toISOString().slice(0, 10);
    if (await window.om.guardarTexto('Om-extractos-' + hoy + '.csv', csvHistorial(), 'csv')) aviso('Exportado');
  });
  $('#h-buscar').addEventListener('input', pintarHistorial);
  $('#h-cliente').addEventListener('change', pintarHistorial);
  $('#h-sin-cliente').addEventListener('click', () => { $('#h-cliente').value = SIN_CLIENTE; pintarHistorial(); });

  // ---------- chat ----------
  function pintarMensaje(m, extras) {
    const cuerpo = el('div', { class: 'msg ' + m.rol + (m.rol === 'om' && m.texto.includes('━') ? ' con-extracto' : '') });
    cuerpo.append(document.createTextNode(m.texto));
    if (m.rol === 'om' && m.texto) {
      const acc = el('div', { class: 'acciones' }, [el('button', { class: 'sec', text: 'Copiar', onclick: () => copiar(m.copiable || m.texto) })]);
      (extras || []).forEach((b) => acc.append(b));
      cuerpo.append(acc);
    }
    $('#chat-lista').append(cuerpo);
    cuerpo.scrollIntoView({ block: 'end' });
    return cuerpo;
  }

  function pintarChat() {
    $('#chat-lista').replaceChildren();
    if (!estado.datos.chat.length) {
      pintarMensaje({ rol: 'om', texto: saludo('Beatriz') + '. Pega un BL y te devuelvo el extracto por plecas, o escribe "ayuda" para ver qué hago en este modo.' });
    }
    estado.datos.chat.forEach((m) => pintarMensaje(m));
  }

  function añadir(m, extras) {
    estado.datos.chat.push(m);
    guardar({ chat: estado.datos.chat });
    return pintarMensaje(m, extras);
  }

  const AYUDA = [
    'Esto hago en modo local:',
    '',
    '• Adjuntas el set con 📎, lo arrastras o lo pegas con Ctrl+V (PDF sueltos, RAR o ZIP) → extracto por plecas del BL, cotejo del resto y botón para guardar el expediente.',
    '• También puedes pegar el texto del BL o del set.',
    '• "whatsapp a Pedro: el contenedor llega el lunes" → mensaje listo con el saludo correcto.',
    '',
    '• Pega aquí el parte de Claude (o el JSON del seguimiento) → actualizo buques, bookings y contenedores (descarga, transferencia, salida, entrada) donde corresponda.',
    '',
    'Seguimiento de buques: también en el Calendario, con «⟳ Actualizar» o «Pegar parte».',
    'Portales, correo o enviar WhatsApp no los hago yo: eso es dClaude.',
  ].join('\n');

  function respuestaLocal(texto) {
    const t = texto.trim();

    // Parte de Claude (buques, bookings, contenedores) o JSON del seguimiento: se aplica donde corresponde.
    const parte = window.OmCalendario && window.OmCalendario.desdeChat(t);
    if (parte) {
      if (!parte.ok) return { texto: parte.texto };
      const L = window.OmCalendario.legible;
      const lineas = (parte.cambios || []).map((c) => '• ' + c.key + ' — ' + c.nombre + ': ' + L(c.antes) + ' → ' + L(c.despues));
      const cuenta = parte.buques != null ? parte.buques + ' buque(s), ' + parte.bookings + ' booking(s), ' + parte.contenedores + ' contenedor(es)' : '';
      return {
        texto: '✔ Actualizado' + (cuenta ? ': ' + cuenta : '') + '.' + (parte.altas ? '\n' + parte.altas + '.' : '') +
          '\n\n' + (lineas.length ? lineas.join('\n') : 'Sin cambios: todo estaba ya así.') +
          ((parte.avisos || []).length ? '\n\nAvisos:\n' + parte.avisos.map((a) => '⚠ ' + a).join('\n') : ''),
        extras: [
          el('button', { class: 'sec', text: 'Ver Calendario', onclick: () => irA('calendario') }),
          el('button', { class: 'sec', text: 'Ver Contenedores', onclick: () => irA('contenedores') }),
        ],
      };
    }

    if (window.OmBL.pareceBL(t)) {
      const lista = analizarTexto(t);
      if (lista.length) {
        const extracto = lista.map((a) => window.OmBL.formatear(a.datos, opcionesFormato())).join('\n\n');
        const resumen = resumenSet();
        const cotejos = lista.map((a) => window.OmBL.formatearCotejo(a.notas || [])).filter(Boolean).join('\n\n');
        const botones = [
          el('button', { class: 'pri', text: 'Guardar expediente', onclick: async () => { estado.actuales = lista; pintarExtractos(); irA('extractos'); await guardarExpediente(); } }),
          el('button', { class: 'sec', text: 'Guardar en historial', onclick: (ev) => {
            estado.actuales = lista;
            if (guardarActuales()) { pintarExtractos(); ev.target.disabled = true; }
          } }),
          el('button', { class: 'sec', text: 'Revisar en Extractos', onclick: () => { estado.actuales = lista; pintarExtractos(); irA('extractos'); } }),
        ];
        const clientes = [...new Set(lista.map((a) => a.cliente).filter(Boolean))];
        const sinBL = lista.some((a) => !a.datos.bl);
        return {
          texto: (sinBL ? 'Ojo: no veo el número de BL. Revísalo en Extractos antes de guardar.\n\n' : '') +
            (resumen ? resumen + '\n\n' : '') + extracto + (cotejos ? '\n\n' + cotejos : '') +
            '\n\nCliente: ' + (clientes.join(', ') || 'sin asignar (ponlo en Extractos o en Historial)'),
          copiable: extracto,
          extras: sinBL ? [] : botones,
        };
      }
    }

    const wa = t.match(/^(?:whats?app|wa|mensaje)\s+(?:a|para)\s+([^:,\n]+?)\s*[:,]\s*([\s\S]+)$/i);
    if (wa) {
      const cuerpo = wa[2].trim();
      const msg = saludo(wa[1].trim()) + '\n\n' + cuerpo.charAt(0).toUpperCase() + cuerpo.slice(1) + (/[.!?]$/.test(cuerpo) ? '' : '.');
      return { texto: msg };
    }
    if (/^(?:whats?app|wa|mensaje)\s+(?:a|para)\s+/i.test(t)) {
      return { texto: 'Dame el texto así: whatsapp a Pedro: el contenedor llega el lunes' };
    }

    if (/^(ayuda|help|\?|qu[eé] haces)/i.test(t)) return { texto: AYUDA };
    if (/\b(portal|correo|e-?mail|env[ií]a|manda|sube|descarga|entra)\b/i.test(t)) {
      return { texto: 'Eso es operativo y desde aquí no llego: ni portales, ni correo, ni WhatsApp. Pídeselo al Claude.' };
    }
    if (/^(hola|buen[oa]s)/i.test(t)) return { texto: saludo('Beatriz') + '. ¿Qué BL tenemos hoy?' };
    return { texto: 'En modo local no entiendo texto libre; no voy a fingir que sí. Pega un BL, adjunta un set, pide "whatsapp a [Nombre]: texto" o escribe "ayuda".' };
  }

  async function enviar() {
    const caja = $('#chat-texto');
    const texto = caja.value.trim();
    if (!texto || estado.ocupado) return;
    caja.value = '';
    añadir({ rol: 'yo', texto, ts: Date.now() });
    estado.ocupado = true;
    $('#chat-enviar').disabled = true;
    try {
      // La API de Claude solo se usa con el botón «Actualizar» del Calendario: el chat es siempre local.
      {
        const r = respuestaLocal(texto);
        añadir({ rol: 'om', texto: r.texto, copiable: r.copiable, ts: Date.now() }, r.extras);
      }
    } finally {
      estado.ocupado = false;
      $('#chat-enviar').disabled = false;
      caja.focus();
    }
  }

  $('#chat-form').addEventListener('submit', (e) => { e.preventDefault(); enviar(); });

  // 📎 Adjuntar en el chat: se procesa igual que en Extractos y Om responde con el resultado.
  async function adjuntarEnChat(lista) {
    if (!lista.length || estado.ocupado) return;
    estado.ocupado = true;
    añadir({ rol: 'yo', texto: '📎 ' + lista.map((f) => f.name).join(', '), ts: Date.now() });
    const espera = pintarMensaje({ rol: 'om', texto: '' });
    espera.classList.add('escribiendo');
    espera.textContent = 'Leyendo el set…';
    try {
      const ok = await leerArchivos(lista);
      espera.remove();
      const nota = $('#bl-aviso').textContent.trim();
      if (!ok) {
        añadir({ rol: 'om', texto: nota || 'No saqué datos de BL de eso. Revisa que el set traiga el BL con texto (no escaneado).' });
        return;
      }
      const resumen = resumenSet();
      const extracto = textoActual();
      const cotejos = estado.actuales.map((a) => window.OmBL.formatearCotejo(a.notas || [])).filter(Boolean).join('\n\n');
      const clientes = [...new Set(estado.actuales.map((x) => x.cliente).filter(Boolean))];
      const texto = [nota, resumen, extracto, cotejos, 'Cliente: ' + (clientes.join(', ') || 'sin asignar (ponlo en Extractos o en Historial)')].filter(Boolean).join('\n\n');
      añadir({ rol: 'om', texto, copiable: extracto, ts: Date.now() }, [
        el('button', { class: 'pri', text: 'Guardar expediente', onclick: async () => { irA('extractos'); await guardarExpediente(); } }),
        el('button', { class: 'sec', text: 'Revisar en Extractos', onclick: () => irA('extractos') }),
      ]);
    } catch (err) {
      espera.remove();
      añadir({ rol: 'om', texto: 'No pude leer eso: ' + err.message });
    } finally {
      estado.ocupado = false;
    }
  }
  $('#chat-adjuntar').addEventListener('click', () => $('#chat-archivo').click());
  $('#chat-archivo').addEventListener('change', async (e) => { const f = [...e.target.files]; e.target.value = ''; await adjuntarEnChat(f); });
  $('#chat-texto').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); }
  });
  $('#chat-limpiar').addEventListener('click', () => {
    if (estado.datos.chat.length && !confirm('¿Empezar una conversación nueva? Se borra la actual.')) return;
    estado.datos.chat = [];
    guardar({ chat: [] });
    pintarChat();
  });

  // ---------- ajustes ----------
  function pintarAjustes() {
    const a = estado.datos.ajustes;
    $('#aj-separador').value = a.separador;
    $('#aj-vacios').checked = !!a.ocultarVacios;
    $('#aj-exp-ruta').textContent = a.carpetaExpedientes || 'Sin elegir';
    $('#aj-seg-ruta').textContent = a.archivoSeguimiento || 'Sin elegir';
    $('#aj-marca').value = a.nombreMarca || '';
    pintarMarca();
    pintarEstadoClaude();
  }
  // Estado para Claude: carpeta y último volcado.
  async function pintarEstadoClaude() {
    if (!window.om.infoEstado) return;
    const r = await window.om.infoEstado();
    $('#aj-claude-ruta').textContent = r.carpeta || 'Sin elegir (elige carpeta o el archivo del seguimiento)';
    const u = r.ultimo;
    $('#aj-claude-estado').textContent = !u ? '' : u.ok ? '✔ Último volcado: ' + new Date(u.cuando).toLocaleString('es-ES') : '⚠ ' + u.error;
  }
  $('#aj-claude-elegir').addEventListener('click', async () => { if (await window.om.elegirCarpetaClaude()) pintarEstadoClaude(); });
  $('#aj-claude-ahora').addEventListener('click', async () => {
    const r = await window.om.exportarEstado();
    aviso(r.ok ? 'Estado volcado para Claude' : r.error);
    pintarEstadoClaude();
  });
  // Nombre y foto del menú (y de los PDF).
  const FOTO_OM = '../build/icon.png';
  function pintarMarca() {
    const a = estado.datos.ajustes;
    const foto = a.foto || FOTO_OM;
    $('#marca-foto').src = foto;
    $('#aj-foto-ver').src = foto;
    $('#marca-nombre').textContent = String(a.nombreMarca || '').trim() || 'Cueto Omnia SURL';
  }
  $('#aj-marca').addEventListener('change', (e) => {
    estado.datos.ajustes.nombreMarca = e.target.value.trim();
    guardar({ ajustes: { nombreMarca: estado.datos.ajustes.nombreMarca } });
    pintarMarca();
  });
  // La foto se recorta en cuadrado y se reduce a 256 px para que no pese.
  $('#aj-foto').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      const lado = Math.min(img.naturalWidth, img.naturalHeight);
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      c.getContext('2d').drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, 256, 256);
      URL.revokeObjectURL(url);
      estado.datos.ajustes.foto = c.toDataURL('image/png');
      guardar({ ajustes: { foto: estado.datos.ajustes.foto } });
      pintarMarca();
    };
    img.onerror = () => { URL.revokeObjectURL(url); aviso('No pude abrir esa imagen. Prueba con un PNG o JPG.'); };
    img.src = url;
  });
  $('#aj-foto-quitar').addEventListener('click', () => {
    estado.datos.ajustes.foto = '';
    guardar({ ajustes: { foto: '' } });
    pintarMarca();
  });
  $('#aj-separador').addEventListener('change', (e) => {
    estado.datos.ajustes.separador = e.target.value || '━━━━━━━━━━━━━━━━━━━━';
    guardar({ ajustes: { separador: estado.datos.ajustes.separador } });
    pintarExtractos();
  });
  $('#aj-vacios').addEventListener('change', (e) => {
    estado.datos.ajustes.ocultarVacios = e.target.checked;
    guardar({ ajustes: { ocultarVacios: e.target.checked } });
    pintarExtractos();
  });
  $('#aj-carpeta').addEventListener('click', () => window.om.abrirCarpetaDatos());

  // ---------- importar lo ya hecho (paquete de Claude) ----------
  let planImport = null;
  $('#im-instruccion').addEventListener('click', () => copiar(window.OmImportar.instruccion()));
  $('#im-instruccion-inicial').addEventListener('click', () => copiar(window.OmImportar.instruccionCargaInicial()));
  $('#im-archivo').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (f) { $('#im-texto').value = await f.text(); revisarPaquete(); }
  });
  function revisarPaquete() {
    const av = $('#im-aviso');
    av.textContent = '';
    $('#im-resumen').hidden = true;
    planImport = null;
    try {
      const p = window.OmImportar.leer($('#im-texto').value);
      const d = estado.datos;
      planImport = window.OmImportar.planificar({
        extractos: d.extractos, bookings: d.bookings, deudas: d.deudas, pagos: d.pagos, contenedores: d.contenedores, clientes: d.ajustes.clientes || [],
      }, p, null, { reemplazar: $('#im-reemplazar').checked });
      $('#im-resumen-texto').textContent = 'Paquete de Claude' + (p.generado ? ' (' + p.generado + ')' : '') + ':\n\n' + window.OmImportar.resumenTexto(planImport.resumen);
      $('#im-resumen').hidden = false;
    } catch (err) {
      av.textContent = err.message;
    }
  }
  $('#im-revisar').addEventListener('click', revisarPaquete);
  $('#im-cancelar').addEventListener('click', () => { planImport = null; $('#im-resumen').hidden = true; });
  $('#im-confirmar').addEventListener('click', async () => {
    if (!planImport) return;
    const copia = await window.om.respaldoAutomatico('antes-de-importar');
    const n = planImport.datos;
    Object.assign(estado.datos, { extractos: n.extractos, bookings: n.bookings, deudas: n.deudas, pagos: n.pagos, contenedores: n.contenedores });
    estado.datos.ajustes.clientes = n.clientes;
    await guardar({ extractos: n.extractos, bookings: n.bookings, deudas: n.deudas, pagos: n.pagos, contenedores: n.contenedores, ajustes: { clientes: n.clientes } });
    const r = planImport.resumen;
    planImport = null;
    $('#im-resumen').hidden = true;
    $('#im-texto').value = '';
    $('#im-reemplazar').checked = false;
    $('#im-aviso').textContent = (r.quitados ? '✔ Carga anterior sustituida. ' : '✔ Importado: ') + r.bls.nuevos + ' BL, ' + r.bookings.nuevos + ' bookings, ' + r.deudas.nuevas + ' deudas, ' + r.pagos.nuevos + ' pagos, ' + r.contenedores.nuevos + ' contenedores. Copia de seguridad previa: ' + copia;
    pintarListaClientes();
    aviso('Paquete importado');
  });

  // ---------- clientes (Ajustes) ----------
  function guardarListaClientes(lista) {
    estado.datos.ajustes.clientes = [...new Set(lista.map((c) => c.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    guardar({ ajustes: { clientes: estado.datos.ajustes.clientes } });
  }

  function pintarClientes() {
    const cont = $('#aj-clientes');
    const lista = clientesConocidos();
    if (!lista.length) { cont.replaceChildren(el('p', { class: 'tenue', text: 'Aún no hay clientes.' })); return; }
    cont.replaceChildren(...lista.map((c) => {
      const n = estado.datos.extractos.filter((x) => clienteDeRegistro(x) === c).length;
      const inp = el('input', { type: 'text', value: c, 'aria-label': 'Nombre del cliente ' + c });
      const renombrar = () => {
        const nuevo = inp.value.trim();
        if (!nuevo || nuevo === c) { inp.value = c; return; }
        const yaExiste = clientesConocidos().includes(nuevo);
        if (yaExiste && !confirm('«' + nuevo + '» ya existe. ¿Unir «' + c + '» con él? Sus BL pasarán a «' + nuevo + '».')) { inp.value = c; return; }
        if (window.OmClientes) window.OmClientes.renombrar(c, nuevo);
        else {
          estado.datos.extractos.forEach((x) => { if (clienteDeRegistro(x) === c) { x.cliente = nuevo; x.actualizado = Date.now(); } });
          guardar({ extractos: estado.datos.extractos });
          guardarListaClientes((estado.datos.ajustes.clientes || []).filter((y) => y !== c).concat(nuevo));
        }
        aviso('«' + c + '» → «' + nuevo + '»' + (n ? ' en ' + n + ' BL' : ''));
        pintarClientes(); pintarListaClientes();
      };
      inp.addEventListener('change', renombrar);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
      return el('div', { class: 'cliente-fila' }, [
        inp,
        el('span', { class: 'tenue', text: n + ' BL' }),
        el('button', { class: 'sec peq', text: 'Ver BL', disabled: !n, onclick: () => { irA('historial'); $('#h-cliente').value = c; pintarHistorial(); } }),
        el('button', { class: 'sec peq', text: 'Quitar', onclick: () => {
          if (n && !confirm('¿Quitar «' + c + '»? Sus ' + n + ' BL quedarán sin cliente.')) return;
          estado.datos.extractos.forEach((x) => { if (clienteDeRegistro(x) === c) { x.cliente = ''; x.actualizado = Date.now(); } });
          guardar({ extractos: estado.datos.extractos });
          guardarListaClientes((estado.datos.ajustes.clientes || []).filter((y) => y !== c));
          aviso('Cliente «' + c + '» quitado');
          pintarClientes(); pintarListaClientes();
        } }),
      ]);
    }));
  }
  $('#aj-cliente-nuevo-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const nuevo = $('#aj-cliente-nuevo').value.trim();
    if (!nuevo) return;
    if (clientesConocidos().includes(nuevo)) { aviso('«' + nuevo + '» ya está en la lista'); return; }
    guardarListaClientes([...(estado.datos.ajustes.clientes || []), nuevo]);
    $('#aj-cliente-nuevo').value = '';
    aviso('Cliente «' + nuevo + '» añadido');
    pintarClientes(); pintarListaClientes();
  });
  $('#aj-seg-elegir').addEventListener('click', async () => {
    const ruta = await window.om.elegirSeguimiento();
    if (!ruta) return;
    estado.datos.ajustes.archivoSeguimiento = ruta;
    estado.datos.ultimaLecturaSeguimiento = null;
    pintarAjustes();
    aviso('Archivo del seguimiento elegido');
  });
  $('#aj-exp-elegir').addEventListener('click', async () => {
    const ruta = await window.om.elegirCarpetaExpedientes();
    if (!ruta) return;
    estado.datos.ajustes.carpetaExpedientes = ruta;
    pintarAjustes();
    aviso('Carpeta de expedientes elegida');
  });
  $('#aj-respaldo').addEventListener('click', async () => {
    if (await window.om.exportarRespaldo()) aviso('Copia guardada');
  });
  $('#aj-importar').addEventListener('click', async () => {
    const r = await window.om.importarRespaldo();
    if (r.error) { aviso(r.error); return; }
    if (!r.ok) return;
    // Se recarga para que todas las secciones muestren lo recuperado.
    try { sessionStorage.setItem('om-aviso', '✔ Copia recuperada: ' + r.añadidos + ' BL nuevos · ' + r.total + ' en total (también facturas, pagos, contenedores y calendario que faltaban).'); } catch { /* sin aviso */ }
    location.reload();
  });

  // Ventana que pide escribir una palabra para confirmar algo grave.
  function confirmarEscribiendo(titulo, explicacion, palabra) {
    return new Promise((resolver) => {
      const inp = el('input', { type: 'text', placeholder: palabra, 'aria-label': 'Escribe ' + palabra });
      const ok = el('button', { class: 'pri', text: 'Vaciar', disabled: true });
      const cerrar = (v) => { fondo.remove(); resolver(v); };
      inp.addEventListener('input', () => { ok.disabled = inp.value.trim().toUpperCase() !== palabra; });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !ok.disabled) cerrar(true); if (e.key === 'Escape') cerrar(false); });
      ok.addEventListener('click', () => cerrar(true));
      const fondo = el('div', { class: 'modal-fondo' }, [el('div', { class: 'modal panel modal-peq' }, [
        el('h2', { class: 'cu-h2', text: titulo }), el('p', { class: 'tenue', text: explicacion }), inp,
        el('div', { class: 'fila modal-botones' }, [ok, el('button', { class: 'sec', text: 'Cancelar', onclick: () => cerrar(false) })]),
      ])]);
      document.body.appendChild(fondo);
      inp.focus();
    });
  }

  // ---------- vaciar (con copia de seguridad antes) ----------
  async function vaciar(que, claves, texto) {
    // Electron no tiene prompt(): la confirmación escrita va en una ventana propia.
    if (!(await confirmarEscribiendo('¿Vaciar ' + texto + '?', 'Om guarda antes una copia de seguridad. Para confirmar, escribe VACIAR:', 'VACIAR'))) { aviso('No se ha vaciado nada'); return; }
    const copia = await window.om.respaldoAutomatico('antes-de-vaciar-' + que);
    const cambios = {};
    for (const k of claves) { estado.datos[k] = []; cambios[k] = []; }
    if (que === 'todo') { estado.datos.ultimaActualizacion = null; cambios.ultimaActualizacion = null; }
    await guardar(cambios);
    $('#im-aviso').textContent = '';
    // Se recarga la app para que todas las secciones se vean vacías; el aviso se muestra al volver.
    try { sessionStorage.setItem('om-aviso', '✔ Vaciado: ' + texto + '. Copia de seguridad previa: ' + copia + '. Ya puedes volver a hacer la carga inicial.'); } catch { /* sin aviso */ }
    location.reload();
  }
  $('#aj-vaciar-cuentas').addEventListener('click', () => vaciar('cuentas', ['deudas', 'pagos'], 'las cuentas por pagar (todas las facturas y pagos)'));
  $('#aj-vaciar-todo').addEventListener('click', () => vaciar('todo', ['extractos', 'deudas', 'pagos', 'contenedores', 'viajes', 'bookings'], 'TODO: historial de BL, cuentas por pagar, contenedores y calendario'));

  // Aviso pendiente de antes de recargar (p. ej. tras vaciar).
  function avisoPendiente() {
    let m = null;
    try { m = sessionStorage.getItem('om-aviso'); sessionStorage.removeItem('om-aviso'); } catch { /* nada */ }
    if (!m) return;
    irA('ajustes');
    $('#im-aviso').textContent = m;
    aviso(m.slice(0, 60));
  }

  // ---------- arranque ----------
  // Para la pantalla de Cuentas por pagar (renderer/cuentas.js).
  // Lo que se ve en Historial (con sus filtros), para el reporte PDF.
  function historialFiltrado() {
    const q = $('#h-buscar').value.trim().toLowerCase();
    const cliente = $('#h-cliente').value;
    const lista = estado.datos.extractos.filter((x) =>
      (!cliente || clienteDeRegistro(x) === (cliente === SIN_CLIENTE ? '' : cliente)) &&
      (!q || Object.values(x.datos).join(' ').toLowerCase().includes(q)));
    const filtros = [cliente ? 'Cliente: ' + (cliente === SIN_CLIENTE ? 'sin cliente' : cliente) : '', q ? 'Búsqueda: «' + q + '»' : ''].filter(Boolean);
    return { lista, filtros };
  }

  // Abre un BL guardado en Extractos (para verlo o corregirlo).
  function abrirExtracto(x) { estado.actuales = [{ datos: { ...x.datos }, cliente: clienteDeRegistro(x), notas: x.notas || [], cif: x.cif ? { ...x.cif, aviso: '' } : undefined }]; estado.documentos = []; pintarExtractos(); irA('extractos'); }
  // Cada contenedor tiene dos clientes: el de la carga (dueño de la mercancía; si no se pone, el del BL)
  // y el del equipo (dueño del contenedor, del vacío).
  function clienteDeCarga(c) {
    if (c && String(c.clienteCarga || '').trim()) return String(c.clienteCarga).trim();
    const x = c && estado.datos.extractos.find((e) => String(e.datos.bl || '').toUpperCase() === String(c.bl || '').toUpperCase());
    return x ? clienteDeRegistro(x) : '';
  }
  const clienteDeEquipo = (c) => String((c && c.clienteEquipo) || '').trim();
  const clientesDeContenedor = (c) => [...new Set([clienteDeCarga(c), clienteDeEquipo(c)].filter(Boolean))];
  window.OmApp = { estado, el, $, aviso, copiar, guardar, irA, abrirExtracto, clienteDeCarga, clienteDeEquipo, clientesDeContenedor, dinero, porcentaje, clienteDeRegistro, clientesConocidos, historialFiltrado, resumenSet: () => resumenSet(), fecha };

  (async function iniciar() {
    estado.datos = await window.om.leer();
    estado.datos.pagos = estado.datos.pagos || [];
    estado.datos.contenedores = estado.datos.contenedores || [];
    // 2.10.3/2.10.4 guardaban el cliente del equipo en «cliente»: pasa a «clienteEquipo».
    for (const c of estado.datos.contenedores) if (c.cliente && !c.clienteEquipo) { c.clienteEquipo = c.cliente; delete c.cliente; }
    estado.datos.viajes = estado.datos.viajes || [];
    estado.datos.bookings = estado.datos.bookings || [];
    pintarListaClientes();
    pintarModo();
    pintarAjustes();
    pintarExtractos();
    pintarChat();
    avisoPendiente();
  })();
})();
