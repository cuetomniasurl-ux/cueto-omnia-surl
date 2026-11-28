/* Om para PC — interfaz. */
(function () {
  'use strict';

  const LINEAS = [
    'Onbazar–Importaciones',
    'Cueto Omnia SURL',
    'Plataforma Gyps Escambray',
    'FARMASI',
    'Escambray - Pixel',
  ];

  const $ = (s) => document.querySelector(s);
  const estado = {
    datos: { ajustes: {}, extractos: [], chat: [] },
    actuales: [], // [{ datos, linea, id? }]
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
    if (vista === 'historial') pintarHistorial();
    if (vista === 'chat') $('#chat-texto').focus();
  }
  document.querySelectorAll('.nav').forEach((b) => b.addEventListener('click', () => irA(b.dataset.vista)));

  function pintarModo() {
    const ia = estado.datos.ajustes.tieneClave;
    const m = $('#modo');
    m.replaceChildren(
      el('b', { text: ia ? '● IA activa' : '● Modo local' }),
      document.createTextNode(ia ? 'El chat usa Claude (Anthropic).' : 'Gratis y sin internet. Activa la IA en Ajustes.'),
    );
    $('#chat-sub').textContent = ia
      ? 'Con IA. Pregunta, pega un BL o pide un mensaje.'
      : 'Modo local: pega un BL, pide "whatsapp a [Nombre]: texto" o escribe "ayuda".';
  }

  // ---------- extractos ----------
  function selectLineas(select, valor, conTodas) {
    select.replaceChildren(
      ...(conTodas ? [el('option', { value: '', text: 'Todas las líneas' })] : []),
      ...LINEAS.map((l) => el('option', { value: l, text: l, selected: l === valor })),
    );
  }

  function textoActual() {
    return estado.actuales.map((a) => window.OmBL.formatear(a.datos, opcionesFormato())).join('\n\n');
  }

  function pintarExtractos() {
    const cont = $('#bl-bloques');
    const n = estado.actuales.length;
    $('#bl-cuenta').textContent = n ? n + (n === 1 ? ' BL' : ' BL distintos') : 'Sin extractos todavía';
    ['#bl-copiar-todo', '#bl-exportar', '#bl-guardar'].forEach((s) => { $(s).disabled = !n; });
    if (!n) {
      cont.replaceChildren(el('div', { class: 'vacio', text: 'Aquí saldrá un bloque por cada BL, listo para copiar.' }));
      return;
    }
    const resumen = resumenSet();
    cont.replaceChildren(...(resumen ? [el('div', { class: 'set-resumen', text: resumen })] : []), ...estado.actuales.map((a, i) => {
      const previa = el('pre', { class: 'vista-previa' });
      const refrescar = () => { previa.textContent = window.OmBL.formatear(a.datos, opcionesFormato()); };
      const campos = el('div', { class: 'campos' });
      window.OmBL.CAMPOS.forEach(([k, etiqueta]) => {
        const id = 'c' + i + '-' + k;
        const inp = el('input', { type: 'text', id, value: a.datos[k] || '', class: a.datos[k] ? '' : 'vacio-campo' });
        inp.addEventListener('input', () => {
          a.datos[k] = inp.value;
          inp.classList.toggle('vacio-campo', !inp.value.trim());
          refrescar();
          if (k === 'bl') cab.querySelector('b').textContent = 'BL ' + (inp.value || 'sin número');
        });
        campos.append(el('label', { for: id, text: etiqueta }), inp);
      });
      const sel = el('select', { 'aria-label': 'Línea de negocio' });
      selectLineas(sel, a.linea);
      sel.addEventListener('change', () => { a.linea = sel.value; });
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
      return el('div', { class: 'bloque' }, [cab, cotejo, el('div', { class: 'bloque-cuerpo' }, [campos, previa])]);
    }));
  }

  // Analiza un BL suelto o un set completo. Devuelve los BL (con su cotejo)
  // y deja en estado.documentos qué documentos trae el set.
  function analizarTexto(texto, linea) {
    const r = window.OmBL.analizarSet(texto);
    estado.documentos = r.documentos;
    return r.bls
      .filter((b) => Object.values(b.datos).some((v) => v))
      .map((b) => ({ datos: b.datos, notas: b.notas, linea }));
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
    const nuevos = analizarTexto(texto, $('#bl-linea').value);
    if (!nuevos.length) { av.textContent = 'No encontré datos de BL en ese texto. Revisa que sea el BL y no otro documento.'; return; }
    estado.actuales = nuevos;
    const sinNumero = nuevos.filter((n) => !n.datos.bl).length;
    if (sinNumero) av.textContent = 'Ojo: ' + (sinNumero === 1 ? 'un bloque no tiene' : sinNumero + ' bloques no tienen') + ' número de BL. Complétalo antes de guardar.';
    pintarExtractos();
  }

  async function leerArchivo(archivo) {
    const av = $('#bl-aviso');
    av.textContent = 'Leyendo ' + archivo.name + '…';
    try {
      let texto;
      if (/\.pdf$/i.test(archivo.name) || archivo.type === 'application/pdf') {
        if (!window.OmPDF) throw new Error('el lector de PDF no cargó');
        texto = await window.OmPDF.textoDePDF(await archivo.arrayBuffer());
        if (texto.replace(/\s/g, '').length < 40) {
          av.textContent = 'Ese PDF parece escaneado (es una imagen y no tiene texto). Pega el texto a mano o pásaselo al chat con IA.';
          return;
        }
      } else {
        texto = await archivo.text();
      }
      $('#bl-texto').value = texto;
      av.textContent = '';
      sacarExtracto();
    } catch (err) {
      av.textContent = 'No pude leer el archivo: ' + err.message;
    }
  }

  function guardarActuales() {
    const faltan = estado.actuales.filter((a) => !String(a.datos.bl || '').trim());
    if (faltan.length) { aviso('Falta el número de BL en algún bloque'); return; }
    const lista = estado.datos.extractos;
    let nuevos = 0, actualizados = 0;
    estado.actuales.forEach((a) => {
      const bl = a.datos.bl.trim().toUpperCase();
      const existente = lista.find((x) => x.datos.bl.toUpperCase() === bl);
      if (existente) {
        existente.datos = { ...a.datos };
        existente.notas = a.notas || existente.notas || [];
        existente.linea = a.linea;
        existente.actualizado = Date.now();
        actualizados++;
      } else {
        lista.unshift({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), creado: Date.now(), linea: a.linea, datos: { ...a.datos }, notas: a.notas || [] });
        nuevos++;
      }
    });
    guardar({ extractos: lista });
    aviso([nuevos && nuevos + ' guardado(s)', actualizados && actualizados + ' actualizado(s)'].filter(Boolean).join(', '));
  }

  $('#bl-analizar').addEventListener('click', sacarExtracto);
  // Al pegar con el cuadro vacío, saca el extracto sin tener que pulsar el botón.
  $('#bl-texto').addEventListener('paste', () => {
    if ($('#bl-texto').value.trim()) return;
    setTimeout(sacarExtracto, 0);
  });
  $('#bl-copiar-todo').addEventListener('click', () => copiar(textoActual()));
  $('#bl-guardar').addEventListener('click', guardarActuales);
  $('#bl-exportar').addEventListener('click', async () => {
    const nombre = 'Extracto ' + estado.actuales.map((a) => a.datos.bl || 'BL').join(' ').slice(0, 80) + '.txt';
    if (await window.om.guardarTexto(nombre, textoActual())) aviso('Exportado');
  });
  $('#archivo').addEventListener('change', (e) => { if (e.target.files[0]) leerArchivo(e.target.files[0]); e.target.value = ''; });
  const zona = $('#soltar');
  ['dragenter', 'dragover'].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add('encima'); }));
  ['dragleave', 'drop'].forEach((ev) => zona.addEventListener(ev, () => zona.classList.remove('encima')));
  zona.addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer.files[0]) leerArchivo(e.dataTransfer.files[0]); });
  // Evita que soltar un archivo fuera de la zona abra el PDF dentro de la app.
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  // ---------- historial ----------
  function pintarHistorial() {
    const q = $('#h-buscar').value.trim().toLowerCase();
    const linea = $('#h-linea').value;
    const lista = estado.datos.extractos.filter((x) =>
      (!linea || x.linea === linea) &&
      (!q || Object.values(x.datos).join(' ').toLowerCase().includes(q)));
    const cont = $('#h-lista');
    if (!lista.length) {
      cont.replaceChildren(el('div', { class: 'vacio', text: estado.datos.extractos.length ? 'Nada coincide con la búsqueda.' : 'Todavía no hay extractos guardados.' }));
      return;
    }
    cont.replaceChildren(...lista.map((x) => el('div', { class: 'h-item' }, [
      el('div', { class: 'info' }, [
        el('b', { text: 'BL ' + x.datos.bl }),
        el('div', { text: [x.datos.naviera, x.datos.contenedores, x.datos.consignatario].filter(Boolean).join(' · ') || '—' }),
        el('div', { text: fecha(x.actualizado || x.creado) }),
      ]),
      (x.notas || []).some(([k]) => k === 'mal') ? el('span', { class: 'etq mal', text: '✖ ' + x.notas.filter(([k]) => k === 'mal').length + ' discrepancia(s)' }) : null,
      el('span', { class: 'etq', text: x.linea }),
      el('button', { class: 'sec peq', text: 'Copiar', onclick: () => copiar(window.OmBL.formatear(x.datos, opcionesFormato())) }),
      el('button', { class: 'sec peq', text: 'Abrir', onclick: () => { estado.actuales = [{ datos: { ...x.datos }, linea: x.linea, notas: x.notas || [] }]; estado.documentos = []; pintarExtractos(); irA('extractos'); } }),
      el('button', { class: 'sec peq', text: 'Borrar', onclick: () => {
        if (!confirm('¿Borrar el extracto del BL ' + x.datos.bl + '?')) return;
        estado.datos.extractos = estado.datos.extractos.filter((y) => y.id !== x.id);
        guardar({ extractos: estado.datos.extractos });
        pintarHistorial();
      } }),
    ])));
  }
  function csvHistorial() {
    // Separador ";" y BOM para que Excel en español lo abra con tildes y columnas bien.
    const celda = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const cab = ['Línea', 'Guardado', ...window.OmBL.CAMPOS.map(([, e]) => e), 'Discrepancias del set'];
    const filas = estado.datos.extractos.map((x) => [
      x.linea, fecha(x.actualizado || x.creado), ...window.OmBL.CAMPOS.map(([k]) => x.datos[k]),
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
  $('#h-linea').addEventListener('change', pintarHistorial);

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
    '• Pegas un BL o el set completo (BL, factura, packing list, certificados…) → extracto por plecas del BL y cotejo del resto contra el BL.',
    '• "whatsapp a Pedro: el contenedor llega el lunes" → mensaje listo con el saludo correcto.',
    '• "líneas" → las 5 líneas de negocio.',
    '',
    'Para conversar de verdad, redactar o analizar, activa la IA en Ajustes.',
    'Portales, correo o enviar WhatsApp no los hago yo: eso es del Om agente.',
  ].join('\n');

  function respuestaLocal(texto) {
    const t = texto.trim();

    if (window.OmBL.pareceBL(t)) {
      const lista = analizarTexto(t, LINEAS[0]);
      if (lista.length) {
        const extracto = lista.map((a) => window.OmBL.formatear(a.datos, opcionesFormato())).join('\n\n');
        const resumen = resumenSet();
        const cotejos = lista.map((a) => window.OmBL.formatearCotejo(a.notas || [])).filter(Boolean).join('\n\n');
        const botones = LINEAS.map((l) => el('button', { class: 'sec', text: l, onclick: (ev) => {
          lista.forEach((a) => { a.linea = l; });
          estado.actuales = lista;
          guardarActuales();
          pintarExtractos();
          ev.target.parentElement.querySelectorAll('button').forEach((b) => { if (b.textContent !== 'Copiar') b.disabled = true; });
          añadir({ rol: 'om', texto: 'Guardado en ' + l + '. Lo tienes en Historial.' });
        } }));
        const sinBL = lista.some((a) => !a.datos.bl);
        return {
          texto: (sinBL ? 'Ojo: no veo el número de BL. Revísalo en Extractos antes de guardar.\n\n' : '') +
            (resumen ? resumen + '\n\n' : '') + extracto + (cotejos ? '\n\n' + cotejos : '') + '\n\n¿A qué línea pertenece?',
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

    if (/^l[ií]neas?$/i.test(t)) return { texto: LINEAS.map((l, i) => i + 1 + '. ' + l).join('\n') };
    if (/^(ayuda|help|\?|qu[eé] haces)/i.test(t)) return { texto: AYUDA };
    if (/\b(portal|correo|e-?mail|env[ií]a|manda|sube|descarga|entra)\b/i.test(t)) {
      return { texto: 'Eso es operativo y desde aquí no llego: ni portales, ni correo, ni WhatsApp. Pídeselo al Om agente.' };
    }
    if (/^(hola|buen[oa]s)/i.test(t)) return { texto: saludo('Beatriz') + '. ¿Qué BL tenemos hoy?' };
    return { texto: 'En modo local no entiendo texto libre; no voy a fingir que sí. Pega un BL, pide "whatsapp a [Nombre]: texto" o escribe "ayuda". Para conversar, activa la IA en Ajustes.' };
  }

  async function respuestaIA() {
    const burbuja = pintarMensaje({ rol: 'om', texto: '' });
    burbuja.classList.add('escribiendo');
    burbuja.textContent = 'Om está pensando…';
    let acumulado = '';
    const quitar = window.om.alRecibirTexto((d) => {
      if (!acumulado) burbuja.classList.remove('escribiendo');
      acumulado += d;
      burbuja.textContent = acumulado;
      burbuja.scrollIntoView({ block: 'end' });
    });
    const historial = estado.datos.chat.slice(-30);
    while (historial.length && historial[0].rol !== 'yo') historial.shift();
    const r = await window.om.chat(historial);
    quitar();
    burbuja.remove();
    if (r.error === 'cancelado') return;
    if (r.error === 'sin-clave') { añadir({ rol: 'om', texto: 'No hay clave de IA guardada. Ponla en Ajustes o sigue en modo local.' }); return; }
    if (r.error === 'rechazo') { añadir({ rol: 'om', texto: 'La IA no quiso responder a eso. Reformúlalo.' }); return; }
    if (r.error) { añadir({ rol: 'om', texto: r.error }); return; }
    añadir({ rol: 'om', texto: r.texto + (r.cortado ? '\n\n[Respuesta cortada por largo]' : '') });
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
      if (estado.datos.ajustes.tieneClave) {
        await respuestaIA();
      } else {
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
  $('#chat-texto').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); }
  });
  $('#chat-limpiar').addEventListener('click', () => {
    if (estado.datos.chat.length && !confirm('¿Empezar una conversación nueva? Se borra la actual.')) return;
    window.om.cancelarChat();
    estado.datos.chat = [];
    guardar({ chat: [] });
    pintarChat();
  });

  // ---------- ajustes ----------
  function pintarAjustes() {
    const a = estado.datos.ajustes;
    $('#aj-separador').value = a.separador;
    $('#aj-vacios').checked = !!a.ocultarVacios;
    $('#aj-clave').value = '';
    $('#aj-clave-estado').textContent = a.tieneClave ? 'Hay una clave guardada.' : 'Sin clave: modo local.';
  }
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
  $('#aj-clave-guardar').addEventListener('click', async () => {
    const v = $('#aj-clave').value.trim();
    if (!/^sk-ant-/.test(v)) { aviso('Eso no parece una clave de Anthropic'); return; }
    try {
      estado.datos.ajustes.tieneClave = await window.om.guardarClave(v);
      aviso('Clave guardada. IA activa.');
    } catch (err) {
      aviso(err.message);
    }
    pintarAjustes(); pintarModo();
  });
  $('#aj-clave-borrar').addEventListener('click', async () => {
    estado.datos.ajustes.tieneClave = await window.om.guardarClave('');
    aviso('Clave borrada. Modo local.');
    pintarAjustes(); pintarModo();
  });
  $('#aj-carpeta').addEventListener('click', () => window.om.abrirCarpetaDatos());
  $('#aj-respaldo').addEventListener('click', async () => {
    if (await window.om.exportarRespaldo()) aviso('Copia guardada');
  });
  $('#aj-importar').addEventListener('click', async () => {
    const r = await window.om.importarRespaldo();
    if (r.error) { aviso(r.error); return; }
    if (!r.ok) return;
    estado.datos = await window.om.leer();
    aviso(r.añadidos + ' extracto(s) nuevos · ' + r.total + ' en total');
  });

  // ---------- arranque ----------
  (async function iniciar() {
    estado.datos = await window.om.leer();
    selectLineas($('#bl-linea'), LINEAS[0]);
    selectLineas($('#h-linea'), '', true);
    pintarModo();
    pintarAjustes();
    pintarExtractos();
    pintarChat();
  })();
})();
