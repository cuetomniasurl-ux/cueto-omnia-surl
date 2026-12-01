/* Om — pantalla de Control de contenedores.
 * Se añade un BL, se desglosa en contenedores y por cada uno se anota fecha y hora de
 * llegada a patio, liberación, extracción y devolución. Calcula los tiempos entre pasos
 * y guarda el registro de cambios.
 */
(function () {
  'use strict';
  const A = window.OmApp;
  const K = window.OmContLogica;
  const { el, $ } = A;
  const datos = () => A.estado.datos;
  const lista = () => (datos().contenedores = datos().contenedores || []);
  const guardar = () => A.guardar({ contenedores: lista() });
  const ahoraLocal = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  };
  const fechaHora = (v) => {
    if (!v) return '—';
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? v : d.toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  const registroBL = (bl) => datos().extractos.find((x) => x.datos.bl.toUpperCase() === String(bl).toUpperCase());

  // ---------- añadir BL ----------
  function añadir() {
    const bl = $('#ct-bl').value.trim().toUpperCase();
    const manual = $('#ct-codigos').value.trim();
    const av = $('#ct-aviso');
    if (!bl) { av.textContent = 'Escribe o elige el número de BL.'; return; }
    const reg = registroBL(bl);
    const desglose = K.desglosar(manual || (reg ? reg.datos.contenedores : ''));
    if (!desglose.length) {
      av.textContent = reg
        ? 'El BL ' + bl + ' no tiene contenedores en su extracto. Escríbelos en la casilla de contenedores.'
        : 'El BL ' + bl + ' no está en el historial. Escribe sus contenedores (separados por coma).';
      $('#ct-codigos').focus();
      return;
    }
    let nuevos = 0;
    const ya = [];
    for (const c of desglose) {
      if (lista().some((x) => x.bl === bl && x.codigo === c.codigo)) { ya.push(c.codigo); continue; }
      lista().push({
        id: 'CT-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        bl, codigo: c.codigo, tipo: c.tipo, pasos: {}, nota: '', creado: Date.now(), actualizado: Date.now(),
        cambios: [{ cuando: new Date().toISOString(), paso: 'alta', antes: '', despues: 'Añadido al control' }],
      });
      nuevos++;
    }
    guardar();
    av.textContent = (nuevos ? '✔ ' + nuevos + ' contenedor(es) del BL ' + bl + ' añadidos.' : '') + (ya.length ? ' Ya estaban: ' + ya.join(', ') + '.' : '');
    $('#ct-bl').value = '';
    $('#ct-codigos').value = '';
    pintar();
  }

  // ---------- anotar un paso ----------
  function anotar(c, paso, valor) {
    const antes = c.pasos[paso] || '';
    if (antes === valor) return;
    if (valor) c.pasos[paso] = valor; else delete c.pasos[paso];
    c.actualizado = Date.now();
    c.cambios.push({ cuando: new Date().toISOString(), paso, antes, despues: valor });
    guardar();
    pintar();
  }

  // ---------- pintar ----------
  function filaContenedor(c) {
    const reg = registroBL(c.bl);
    const celdas = K.PASOS.map(([k, nombre]) => {
      if (k === 'bl') {
        // Automática: la pone Om al revisar el set; no se edita a mano.
        return el('td', { class: 'ct-paso ct-auto' + (c.pasos.bl ? ' hecho' : ''), title: 'Se anota sola al revisar el set y se corrige con el set corregido' },
          [el('span', { text: c.pasos.bl ? fechaHora(c.pasos.bl) : '—' }), c.pasos.bl ? el('div', { class: 'tenue', text: 'automática' }) : null]);
      }
      const inp = el('input', { type: 'datetime-local', value: c.pasos[k] || '', 'aria-label': nombre + ' de ' + c.codigo });
      inp.addEventListener('change', () => anotar(c, k, inp.value));
      const ahora = el('button', { class: 'ct-ahora', type: 'button', title: 'Poner fecha y hora de ahora', text: '⏱', onclick: () => anotar(c, k, ahoraLocal()) });
      return el('td', { class: 'ct-paso' + (c.pasos[k] ? ' hecho' : '') }, [inp, c.pasos[k] ? null : ahora]);
    });
    const t = K.tramos(c.pasos);
    const tiempos = el('td', { class: 'ct-tiempos' }, [
      ...t.tramos.filter((x) => x.texto).map((x) => el('div', { class: x.enCurso ? 'en-curso' : (x.negativo ? 'mal' : '') },
        [el('span', { text: ({ bl: 'BL→Patio', patio: 'Patio→Lib.', liberacion: 'Lib.→Extr.', extraccion: 'Extr.→Dev.' })[x.de] + ' ', title: x.nombre }), el('b', { text: (x.enCurso ? 'lleva ' : '') + x.texto })])),
      t.total ? el('div', { class: 'ct-total' + (t.total.enCurso ? ' en-curso' : '') }, [el('span', { text: 'Total: ' }), el('b', { text: (t.total.enCurso ? 'lleva ' : '') + t.total.texto })]) : null,
      ...K.avisos(c.pasos).map((a) => el('div', { class: 'mal', text: '⚠ ' + a })),
    ]);
    const estado = K.estadoDe(c.pasos);
    const filaCambios = el('tr', { class: 'ct-cambios', hidden: true }, [el('td', { colspan: '8' }, [
      el('b', { text: 'Registro de ' + c.codigo }),
      ...[...c.cambios].reverse().map((x) => el('div', { text: new Date(x.cuando).toLocaleString('es-ES') + ' · ' +
        (x.paso === 'alta' ? x.despues : /^cliente/.test(x.paso) ? (x.paso === 'clienteCarga' ? 'Cliente de la carga: ' : 'Cliente del equipo: ') + (x.antes || '—') + ' → ' + (x.despues || '—') : (K.PASOS.find(([k]) => k === x.paso) || [, x.paso])[1] + ': ' + (x.antes ? fechaHora(x.antes) + ' → ' : '') + (x.despues ? fechaHora(x.despues) : 'borrado') + (x.nota ? ' (' + x.nota + ')' : '')) })),
    ])]);
    // Dos clientes por contenedor: el de la carga (vacío = el del BL) y el del equipo (dueño del vacío).
    const delBL = reg ? A.clienteDeRegistro(reg) : '';
    const casilla = (campo, nombre, placeholder) => {
      const inp = el('input', { type: 'text', class: 'ct-cliente' + (c[campo] ? ' propio' : ''), list: 'lista-clientes', value: c[campo] || '', placeholder,
        'aria-label': nombre + ' ' + c.codigo, title: nombre });
      inp.addEventListener('change', () => {
        let nuevo = inp.value.trim();
        if (campo === 'clienteCarga' && nuevo === delBL) nuevo = '';
        if ((c[campo] || '') === nuevo) return;
        c.cambios.push({ cuando: new Date().toISOString(), paso: campo, antes: c[campo] || '', despues: nuevo, nota: 'a mano' });
        if (nuevo) c[campo] = nuevo; else delete c[campo];
        c.actualizado = Date.now();
        if (nuevo && !(datos().ajustes.clientes || []).includes(nuevo)) datos().ajustes.clientes = [...new Set([...(datos().ajustes.clientes || []), nuevo])].sort((a, b) => a.localeCompare(b, 'es'));
        A.guardar({ contenedores: lista(), ajustes: { clientes: datos().ajustes.clientes } });
        pintar();
      });
      return el('label', { class: 'ct-cli' }, [el('span', { text: nombre }), inp]);
    };
    const cliCarga = casilla('clienteCarga', 'Carga', delBL ? delBL + ' (del BL)' : 'Cliente de la carga…');
    const cliEquipo = casilla('clienteEquipo', 'Equipo', 'Dueño del vacío…');
    const fila = el('tr', { class: 'ct-' + estado }, [
      el('td', {}, [el('b', { text: c.codigo }), c.tipo ? el('div', { class: 'tenue', text: c.tipo }) : null, cliCarga, cliEquipo]),
      ...celdas,
      tiempos,
      el('td', {}, [el('span', { class: 'ct-estado ' + estado, text: K.ESTADOS[estado] })]),
      el('td', { class: 'ct-acc' }, [
        el('button', { class: 'sec peq icono', text: '🕘', title: 'Ver registro de cambios', 'aria-label': 'Registro de ' + c.codigo, onclick: () => { filaCambios.hidden = !filaCambios.hidden; } }),
        el('button', { class: 'sec peq icono', text: '✕', title: 'Quitar del control', 'aria-label': 'Quitar ' + c.codigo, onclick: () => {
          if (!confirm('¿Quitar ' + c.codigo + ' del control? Se pierde su registro.')) return;
          datos().contenedores = lista().filter((x) => x.id !== c.id);
          guardar(); pintar();
        } }),
      ]),
    ]);
    return [fila, filaCambios, reg];
  }

  // Cada BL del control lleva TODOS los contenedores de su extracto: los que falten se añaden
  // (con la misma llegada del BL que sus hermanos). Devuelve cuántos se añadieron.
  function completarDesdeExtractos() {
    let n = 0;
    const bls = [...new Set(lista().map((c) => c.bl))];
    for (const bl of bls) {
      const reg = registroBL(bl);
      if (!reg) continue;
      const hermanos = lista().filter((c) => c.bl === bl);
      const llegada = hermanos.map((c) => c.pasos && c.pasos.bl).filter(Boolean).sort().pop();
      for (const d of K.desglosar(reg.datos.contenedores)) {
        if (hermanos.some((c) => c.codigo === d.codigo)) continue;
        lista().push({
          id: 'CT-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), bl, codigo: d.codigo, tipo: d.tipo,
          pasos: llegada ? { bl: llegada } : {}, nota: '', creado: Date.now(), actualizado: Date.now(),
          cambios: [{ cuando: new Date().toISOString(), paso: 'alta', antes: '', despues: 'Añadido: está en el BL' }],
        });
        n++;
      }
    }
    if (n) guardar();
    return n;
  }

  function pintar() {
    completarDesdeExtractos();
    const q = $('#ct-buscar').value.trim().toUpperCase();
    const est = $('#ct-estado').value;
    const cli = $('#ct-cliente').value;
    const todos = lista();
    // Resumen por estado.
    const cuenta = {};
    todos.forEach((c) => { const e = K.estadoDe(c.pasos); cuenta[e] = (cuenta[e] || 0) + 1; });
    $('#ct-resumen').replaceChildren(...Object.keys(K.ESTADOS).filter((e) => cuenta[e]).map((e) =>
      el('button', { class: 'ct-chip ' + e + (est === e ? ' activo' : ''), text: K.ESTADOS[e] + ': ' + cuenta[e], onclick: () => { $('#ct-estado').value = est === e ? '' : e; pintar(); } })));
    // Filtros de cliente.
    const sel = $('#ct-cliente');
    const actual = sel.value;
    sel.replaceChildren(el('option', { value: '', text: 'Todos los clientes' }),
      ...A.clientesConocidos().map((c) => el('option', { value: c, text: c, selected: c === actual })));
    $('#ct-lista-bl').replaceChildren(...datos().extractos.map((x) => el('option', { value: x.datos.bl, label: (x.cliente ? x.cliente + ' · ' : '') + (x.datos.contenedores || 'sin contenedores') })));

    const visibles = todos.filter((c) => {
      const reg = registroBL(c.bl);
      return (!q || c.bl.includes(q) || c.codigo.includes(q)) &&
        (!est || K.estadoDe(c.pasos) === est) &&
        (!cli || A.clientesDeContenedor(c).includes(cli));
    });
    const porBL = new Map();
    visibles.forEach((c) => { if (!porBL.has(c.bl)) porBL.set(c.bl, []); porBL.get(c.bl).push(c); });
    const cont = $('#ct-lista');
    if (!porBL.size) {
      cont.replaceChildren(el('div', { class: 'vacio', text: todos.length ? 'Nada coincide con el filtro.' : 'Añade un BL arriba para desglosar sus contenedores.' }));
      return;
    }
    cont.replaceChildren(...[...porBL.entries()].sort((a, b) => Math.max(...b[1].map((c) => c.actualizado)) - Math.max(...a[1].map((c) => c.actualizado))).map(([bl, cs]) => {
      const reg = registroBL(bl);
      const cuerpo = el('tbody');
      cs.sort((a, b) => a.codigo.localeCompare(b.codigo)).forEach((c) => { const [f, cambios] = filaContenedor(c); cuerpo.append(f, cambios); });
      return el('div', { class: 'ct-bl' }, [
        el('div', { class: 'ct-bl-cab' }, [
          el('b', { text: 'BL ' + bl }),
          el('span', { class: 'tenue', text: [reg && A.clienteDeRegistro(reg), reg && [reg.datos.buque, reg.datos.viaje].filter(Boolean).join(' '), cs.length + ' contenedor(es)'].filter(Boolean).join(' · ') }),
          el('span', { class: 'flex' }),
          el('button', { class: 'sec peq', text: 'Quitar BL', onclick: () => {
            if (!confirm('¿Quitar el BL ' + bl + ' y sus ' + cs.length + ' contenedor(es) del control?')) return;
            datos().contenedores = lista().filter((x) => x.bl !== bl);
            guardar(); pintar();
          } }),
        ]),
        el('div', { class: 'cu-scroll' }, [el('table', { class: 'ct-tabla' }, [
          el('thead', {}, [el('tr', {}, ['Contenedor', ...K.PASOS.map(([, n]) => n), 'Tiempos', 'Estado', ''].map((h) => el('th', { text: h })))]),
          cuerpo,
        ])]),
      ]);
    }));
  }

  // ---------- Excel ----------
  function csv() {
    const celda = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const num = (v) => (v == null ? '' : String(v).replace('.', ','));
    const cab = ['BL', 'Cliente', 'Contenedor', 'Tipo', ...K.PASOS.map(([, n]) => n), 'Estado',
      ...K.TRAMOS.flatMap(([, , n]) => [n + ' (horas)', n + ' (días)']), 'Total patio → devolución (horas)', 'Total (días)'];
    const filas = lista().map((c) => {
      const reg = registroBL(c.bl);
      const t = K.tramos(c.pasos);
      return [c.bl, reg ? A.clienteDeRegistro(reg) : '', c.codigo, c.tipo, ...K.PASOS.map(([k]) => fechaHora(c.pasos[k]).replace('—', '')),
        K.ESTADOS[K.estadoDe(c.pasos)],
        ...t.tramos.flatMap((x) => (x.texto && !x.enCurso ? [num(x.horas), num(x.dias)] : ['', ''])),
        t.total && !t.total.enCurso ? num(t.total.horas) : '', t.total && !t.total.enCurso ? num(t.total.dias) : ''];
    });
    return '﻿' + [cab, ...filas].map((f) => f.map(celda).join(';')).join('\r\n');
  }

  // ---------- eventos ----------
  $('#ct-añadir').addEventListener('click', añadir);
  ['#ct-bl', '#ct-codigos'].forEach((s) => $(s).addEventListener('keydown', (e) => { if (e.key === 'Enter') añadir(); }));
  $('#ct-buscar').addEventListener('input', pintar);
  ['#ct-estado', '#ct-cliente'].forEach((s) => $(s).addEventListener('change', pintar));
  $('#ct-csv').addEventListener('click', async () => {
    if (!lista().length) { A.aviso('No hay contenedores que exportar'); return; }
    if (await window.om.guardarTexto('Om-contenedores-' + new Date().toISOString().slice(0, 10) + '.csv', csv(), 'csv')) A.aviso('Exportado');
  });
  // Los "lleva X" se actualizan solos cada minuto mientras la pantalla está abierta.
  setInterval(() => { if (document.querySelector('#vista-contenedores.activa') && !document.activeElement.matches('#vista-contenedores input')) pintar(); }, 60000);

  // Llamada al guardar un set revisado: anota (o corrige) la llegada del BL en cada contenedor
  // y da de alta los contenedores que aún no estén en el control.
  function registrarLlegadaBL(bl, textoContenedores, corregido) {
    const blN = String(bl || '').trim().toUpperCase();
    const desglose = K.desglosar(textoContenedores);
    if (!blN || !desglose.length) return 0;
    const cuando = ahoraLocal();
    const ahoraIso = new Date().toISOString();
    for (const d of desglose) {
      let c = lista().find((x) => x.bl === blN && x.codigo === d.codigo);
      if (!c) {
        c = { id: 'CT-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), bl: blN, codigo: d.codigo, tipo: d.tipo, pasos: {}, nota: '', creado: Date.now(), actualizado: Date.now(),
          cambios: [{ cuando: ahoraIso, paso: 'alta', antes: '', despues: 'Añadido al revisar el set' }] };
        lista().push(c);
      }
      const antes = c.pasos.bl || '';
      c.pasos.bl = cuando;
      if (d.tipo && !c.tipo) c.tipo = d.tipo;
      c.actualizado = Date.now();
      c.cambios.push({ cuando: ahoraIso, paso: 'bl', antes, despues: cuando, nota: antes || corregido ? 'set corregido' : 'set revisado' });
    }
    guardar();
    if (document.querySelector('#vista-contenedores.activa')) pintar();
    return desglose.length;
  }

  function reporte() {
    const q = $('#ct-buscar').value.trim().toUpperCase();
    const est = $('#ct-estado').value;
    const cli = $('#ct-cliente').value;
    const visibles = lista().filter((c) => {
      const reg = registroBL(c.bl);
      return (!q || c.bl.includes(q) || c.codigo.includes(q)) && (!est || K.estadoDe(c.pasos) === est) && (!cli || A.clientesDeContenedor(c).includes(cli));
    });
    const filtros = [est ? 'Estado: ' + K.ESTADOS[est] : '', cli ? 'Cliente: ' + cli : '', q ? 'Búsqueda: «' + q + '»' : ''].filter(Boolean);
    return { visibles, filtros, registroBL, fechaHora };
  }

  window.OmContenedores = { pintar, registrarLlegadaBL, reporte };
})();
