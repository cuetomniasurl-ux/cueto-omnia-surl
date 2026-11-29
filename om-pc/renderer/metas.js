/* Om — pantalla de Metas de eficiencia.
 * Semáforo de las tres metas (en días hábiles) por viaje y contenedor, con los datos de
 * Contenedores y el arribo del Calendario. Registro de observaciones (causas externas).
 */
(function () {
  'use strict';
  const A = window.OmApp;
  const M = window.OmMetasLogica;
  const { el, $ } = A;
  const datos = () => A.estado.datos;
  const metas = () => {
    const d = datos();
    d.metas = d.metas || {};
    d.metas.limites = d.metas.limites || {};
    d.metas.llegadas = d.metas.llegadas || {};
    d.metas.observaciones = d.metas.observaciones || [];
    return d.metas;
  };
  const guardar = () => A.guardar({ metas: metas() });
  const fc = (v) => { const d = M.dia(v); return d ? d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'; };
  const COLOR_TXT = { verde: 'En verde', ambar: 'En ámbar', rojo: 'En rojo', gris: 'Sin medir' };
  const MOTIVOS = ['BL pendiente', 'Zarpe del buque sin confirmar', 'Aduana', 'Permisos de otros', 'Precita / transporte', 'Disponibilidad en patio', 'Fin de semana (no laborable)', 'Otro (detallarlo abajo)'];

  function calcular() {
    const d = datos();
    return M.viajes({ extractos: d.extractos, contenedores: d.contenedores, viajesCal: d.viajes, llegadas: metas().llegadas, limites: metas().limites, hoy: new Date() });
  }
  const nombreViaje = (v) => (v.buque ? v.buque + (v.viaje ? ' · ' + v.viaje : '') : v.key);
  const punto = (color) => el('span', { class: 'mt-punto ' + color });
  const pill = (color, texto) => el('span', { class: 'mt-pill ' + color, text: texto });

  // ---------- las tres metas (con su semáforo según el último viaje completado) ----------
  function pintarMetas(lista) {
    const lim = M.limitesDe(metas().limites);
    const ref = M.referencia(lista);
    $('#mt-ref').textContent = ref ? 'Semáforo según ' + nombreViaje(ref) + ', el viaje completado más reciente (' + ref.conts.length + ' contenedores).' : 'Aún no hay ningún viaje completado (todos sus contenedores extraídos).';
    $('#mt-metas').replaceChildren(...M.METAS.map((m) => {
      const t = ref ? ref.tramos[m.id] : null;
      const inp = el('input', { type: 'number', min: '0', max: '30', value: String(lim[m.id]), class: 'mt-lim', 'aria-label': 'Máximo de días hábiles para ' + m.nombre });
      inp.addEventListener('change', () => {
        const v = Math.max(0, Math.min(30, parseInt(inp.value, 10) || 0));
        metas().limites[m.id] = v; guardar(); pintar(); A.aviso('Meta cambiada: ' + m.nombre + ' — máximo ' + v + ' días hábiles');
      });
      return el('article', { class: 'mt-meta' }, [
        el('div', { class: 'mt-meta-cab' }, [el('b', { text: m.nombre }), el('span', { class: 'mt-semaforo ' + (t ? t.color : 'gris') }, [punto(t ? t.color : 'gris')])]),
        el('p', { class: 'tenue', text: 'Meta: ' + m.texto(lim[m.id]) + '.' }),
        el('label', { class: 'mt-lim-fila' }, [el('span', { text: 'Máximo de días hábiles' }), inp]),
        t ? el('div', { class: 'mt-cifras' }, [
          el('div', {}, [el('b', { text: String(t.diasMax) }), el('span', { text: 'días hábiles (el peor)' })]),
          el('div', {}, [el('b', { text: t.enMeta + '/' + t.total }), el('span', { text: 'contenedores en meta' })]),
        ]) : null,
        t ? pill(t.color, COLOR_TXT[t.color]) : null,
      ]);
    }));
  }

  // ---------- viajes en curso ----------
  function filaTramo(v, m) {
    const t = v.tramos[m.id];
    const lim = M.limitesDe(metas().limites)[m.id];
    let cifra;
    let nota;
    if (t.estado === 'pendiente') {
      cifra = m.desde === 'llegada' ? 'Sin fecha de llegada' : 'Sin ' + (m.desde === 'patio' ? 'fecha de patio' : 'liberación');
      nota = 'El reloj no ha empezado: ni en verde ni en rojo.';
    } else if (t.estado === 'hecho') {
      cifra = t.diasMax + ' días hábiles (el peor)';
      nota = t.enMeta + ' de ' + t.total + ' contenedores en meta.';
    } else {
      cifra = t.diasMax + ' días hábiles transcurridos';
      nota = t.quedan == null ? (t.hechos + ' de ' + t.total + ' cerrados.')
        : t.quedan > 0 ? 'Quedan ' + t.quedan + ' días hábiles (máximo ' + lim + ').' : t.quedan === 0 ? 'Hoy es el último día hábil dentro de la meta.' : 'Pasado de la meta por ' + (-t.quedan) + ' días hábiles.';
      if (t.hechos) nota += ' ' + t.hechos + ' de ' + t.total + ' ya cerrados (' + t.enMeta + ' en meta).';
    }
    return el('div', { class: 'mt-fila' }, [punto(t.color), el('b', { class: 'mt-fila-nom', text: m.nombre }), el('span', { class: 'mt-fila-cifra', text: cifra }), el('span', { class: 'tenue mt-fila-nota', text: nota }), pill(t.color, COLOR_TXT[t.color])]);
  }

  // Llegada del buque: la del portal (Calendario) o, si no consta, una fecha puesta a mano.
  function controlLlegada(v, conTexto) {
    if (v.llegadaFuente === 'portal') return el('span', { class: 'mt-dato', text: (conTexto ? 'Llegada ' : '') + fc(v.llegada) + ' (portal del Mariel)' });
    const inp = el('input', { type: 'date', value: (v.llegada || '').slice(0, 10), 'aria-label': 'Fecha de llegada de ' + nombreViaje(v) });
    inp.addEventListener('change', () => { if (inp.value) metas().llegadas[v.key] = inp.value; else delete metas().llegadas[v.key]; guardar(); pintar(); });
    return el('label', { class: 'mt-dato', title: 'Sin arribo en el Calendario: pon la fecha de llegada del buque' }, [conTexto ? el('span', { text: 'Llegada: ' }) : null, inp]);
  }

  function tarjetaViaje(v) {
    const llegadaCtl = controlLlegada(v, true);
    const detalle = el('details', { class: 'mt-detalle' }, [
      el('summary', { text: 'Ver contenedor por contenedor' }),
      el('div', { class: 'cu-scroll' }, [el('table', { class: 'ct-tabla' }, [
        el('thead', {}, [el('tr', {}, ['Contenedor', 'BL', 'Patio', 'Liberación', 'Extracción', ...M.METAS.map((m) => m.nombre)].map((h) => el('th', { text: h })))]),
        el('tbody', {}, v.conts.map((c) => el('tr', {}, [
          el('td', { text: c.codigo }), el('td', { text: c.bl }), el('td', { text: fc(c.pasos.patio) }), el('td', { text: fc(c.pasos.liberacion) }), el('td', { text: fc(c.pasos.extraccion) }),
          ...M.METAS.map((m) => { const t = c.tramos[m.id]; return el('td', {}, [pill(t.color, t.dias == null ? '—' : t.dias + (t.estado === 'curso' ? ' (en curso)' : ''))]); }),
        ]))),
      ])]),
    ]);
    return el('article', { class: 'mt-viaje' }, [
      el('div', { class: 'mt-viaje-cab' }, [
        el('h3', { text: nombreViaje(v) }),
        el('span', { class: 'mt-dato', text: v.conts.length + ' contenedor(es) · ' + v.extraidos + ' extraído(s)' }),
        el('span', { class: 'mt-dato', text: 'BL ' + v.bls.join(', ') }),
        llegadaCtl,
      ]),
      ...M.METAS.map((m) => filaTramo(v, m)),
      detalle,
    ]);
  }

  // ---------- completados ----------
  function tablaCompletados(lista) {
    if (!lista.length) return el('p', { class: 'tenue', text: 'Todavía no hay viajes con todos sus contenedores extraídos.' });
    return el('div', { class: 'cu-scroll' }, [el('table', { class: 'ct-tabla' }, [
      el('thead', {}, [el('tr', {}, ['Viaje', 'Llegada', 'Contenedores', ...M.METAS.map((m) => m.nombre)].map((h) => el('th', { text: h })))]),
      el('tbody', {}, lista.map((v) => el('tr', {}, [
        el('td', {}, [el('b', { text: nombreViaje(v) })]), el('td', {}, [controlLlegada(v, false)]), el('td', { text: String(v.conts.length) }),
        ...M.METAS.map((m) => { const t = v.tramos[m.id]; return el('td', {}, [pill(t.color, t.estado === 'pendiente' ? 'Sin medir' : t.diasMax + ' d · ' + t.enMeta + '/' + t.total + ' en meta')]); }),
      ]))),
    ])]);
  }

  // ---------- observaciones ----------
  function pintarObservaciones(lista) {
    $('#mt-o-viaje').replaceChildren(el('option', { value: '', text: '— Elige el viaje —' }), ...lista.map((v) => el('option', { value: nombreViaje(v), text: nombreViaje(v) })));
    const obs = metas().observaciones;
    $('#mt-o-lista').replaceChildren(...(obs.length ? [...obs].reverse().map((o) => el('div', { class: 'mt-obs ' + (/rojo/i.test(o.nivel) ? 'rojo' : 'ambar') }, [
      el('div', { class: 'mt-obs-cab' }, [el('b', { text: o.meta + ' · ' + (o.viaje || 'sin viaje') }), el('span', { class: 'tenue', text: new Date(o.creado).toLocaleString('es-ES') })]),
      el('div', { class: 'tenue', text: [o.nivel, 'Motivo: ' + o.motivo, o.responsable && 'Responsable: ' + o.responsable, o.depende].filter(Boolean).join(' · ') }),
      o.detalle ? el('p', { text: o.detalle }) : null,
      el('button', { class: 'enlace mt-quitar', type: 'button', text: 'Quitar', onclick: () => {
        if (!confirm('¿Quitar esta observación?')) return;
        metas().observaciones = obs.filter((x) => x.id !== o.id); guardar(); pintar();
      } }),
    ])) : [el('p', { class: 'tenue', text: 'Sin observaciones registradas.' })]));
    $('#mt-o-txt').disabled = !obs.length;
  }
  function añadirObservacion() {
    const meta = $('#mt-o-meta').value;
    const motivo = $('#mt-o-motivo').value;
    const av = $('#mt-o-aviso');
    if (!meta || !motivo) { av.textContent = 'Elige la meta y el motivo.'; return; }
    metas().observaciones.push({ id: 'OBS-' + Date.now().toString(36), creado: Date.now(), meta, nivel: $('#mt-o-nivel').value, viaje: $('#mt-o-viaje').value,
      motivo, responsable: $('#mt-o-resp').value.trim(), depende: $('#mt-o-depende').value, detalle: $('#mt-o-detalle').value.trim() });
    guardar();
    ['#mt-o-resp', '#mt-o-detalle'].forEach((s) => { $(s).value = ''; });
    av.textContent = '✔ Observación registrada.';
    pintar();
  }
  const textoObservaciones = () => metas().observaciones.map((o) => [
    new Date(o.creado).toLocaleString('es-ES') + ' — ' + o.meta + ' — ' + (o.viaje || 'sin viaje'),
    'Nivel: ' + o.nivel, 'Motivo: ' + o.motivo, o.responsable && 'Responsable: ' + o.responsable, '¿Depende de Beatriz?: ' + o.depende, o.detalle && 'Detalle: ' + o.detalle,
  ].filter(Boolean).join('\n')).join('\n\n');

  // ---------- pintar ----------
  function pintar() {
    const lista = calcular();
    const enCurso = lista.filter((v) => !v.completo && v.medido);
    const proximos = lista.filter((v) => !v.completo && !v.medido);
    const completos = lista.filter((v) => v.completo);
    pintarMetas(lista);
    $('#mt-curso').replaceChildren(...(enCurso.length ? enCurso.map(tarjetaViaje) : [el('p', { class: 'tenue', text: 'Ningún viaje en curso: no hay contenedores con llegada, patio o liberación sin extraer.' })]));
    $('#mt-proximos').replaceChildren(...(proximos.length ? [el('p', { class: 'tenue', text: 'Sin llegada, patio ni liberación todavía (las metas no corren): ' }),
      el('div', { class: 'mt-chips' }, proximos.map((v) => el('span', { class: 'mt-dato', text: nombreViaje(v) + ' · ' + v.conts.length + ' cont.' })))] : [el('p', { class: 'tenue', text: 'Ninguno.' })]));
    $('#mt-completos').replaceChildren(tablaCompletados(completos));
    pintarObservaciones(lista);
  }

  // Para el PDF.
  function reporte() { return { lista: calcular(), limites: M.limitesDe(metas().limites), observaciones: metas().observaciones, COLOR_TXT }; }

  // ---------- eventos ----------
  $('#mt-o-meta').replaceChildren(el('option', { value: '', text: '— Elige la meta —' }), ...M.METAS.map((m) => el('option', { value: m.nombre, text: m.nombre })));
  $('#mt-o-motivo').replaceChildren(el('option', { value: '', text: '— Elige el motivo —' }), ...MOTIVOS.map((m) => el('option', { value: m, text: m })));
  $('#mt-o-añadir').addEventListener('click', añadirObservacion);
  $('#mt-o-txt').addEventListener('click', async () => {
    if (await window.om.guardarTexto('Om-observaciones-metas-' + new Date().toISOString().slice(0, 10) + '.txt', textoObservaciones(), 'txt')) A.aviso('Registro guardado');
  });

  window.OmMetas = { pintar, reporte };
})();
