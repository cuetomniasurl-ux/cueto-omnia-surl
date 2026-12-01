/* Om — Parte de las 4 p.m. (Estado de situación de importaciones). Lógica pura.
 * Cada contenedor del control cae en uno de los 10 puntos de siempre:
 *   1 Liberados pendientes por extraer (automático: liberado y sin extraer)
 *   2–5, 7–9 pendientes de gestión (los marca Beatriz por BL, con el motivo)
 *   6 En puerto sin manifiesto (automático si el buque arribó sin manifiesto y no se marcó otro)
 *   10 En camino (automático: el buque no ha arribado)
 * Los extraídos o devueltos ya no están en el parte.
 * Funciona en el navegador (window.OmParteLogica) y en Node (pruebas).
 */
(function (root) {
  'use strict';

  const PUNTOS = [
    [1, 'Liberados pendientes por extraer'],
    [2, 'Pendiente por liberación de naviera'],
    [3, 'Pendiente liberación de salud pública'],
    [4, 'Pendiente por liberar de fitosanitario'],
    [5, 'Pendiente a liberar por veterinaria'],
    [6, 'En puerto sin manifiesto'],
    [7, 'Pendiente importadora'],
    [8, 'Pendiente por aduana'],
    [9, 'Pendiente por ozono'],
    [10, 'En camino'],
  ];
  const ELEGIBLES = [2, 3, 4, 5, 6, 7, 8, 9]; // los que marca Beatriz para lo que está en puerto
  const SIN_CLIENTE = '__sin__';

  const norm = (s) => String(s || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const claveViaje = (buque, viaje) => norm(buque) + ' / ' + norm(viaje).replace(/^V\.?\s*/, '');
  const ARRIBADO = /ARRIB|ATRAC|OPERANDO|DESCARG|EN PUERTO|BERTH|ARRIVED/i;

  // ¿El buque ya está en Mariel? Por el portal (estado o fecha de arribo).
  const arribado = (v) => !!(v && (v.fechaArribo || (v.estadoPortal && ARRIBADO.test(v.estadoPortal))));

  // Un renglón por BL (con sus contenedores) en el punto que le toca.
  // filtroClientes: lista de clientes a incluir (vacía = todos); SIN_CLIENTE = los que no tienen cliente.
  function armar({ extractos, contenedores, viajes, bookings, filtroClientes, productoCorto }) {
    const porBL = new Map((extractos || []).filter((x) => x && x.datos && x.datos.bl).map((x) => [norm(x.datos.bl), x]));
    const cal = new Map((viajes || []).map((v) => [v.key, v]));
    const filtro = (filtroClientes || []).filter(Boolean);
    const pasa = (cliente) => !filtro.length || filtro.includes(cliente || SIN_CLIENTE);
    const prod = productoCorto || ((d) => String(d || '').split(',')[0].trim());
    const grupos = new Map();
    for (const c of contenedores || []) {
      const p = c.pasos || {};
      if (p.extraccion || p.devolucion) continue; // ya salió del puerto: fuera del parte
      const x = porBL.get(norm(c.bl));
      const d = x ? x.datos : {};
      const cliente = String(c.clienteCarga || '').trim() || (x ? String(x.cliente || '').trim() : ''); // dueño de la carga (si no, el del BL)
      const equipo = String(c.clienteEquipo || '').trim(); // dueño del equipo (el vacío)
      if (!pasa(cliente) && !(equipo && pasa(equipo))) continue;
      const bv = x && x.seguimiento && x.seguimiento.buque ? x.seguimiento : d; // el seguimiento manda si cambió el buque
      const key = bv.buque ? claveViaje(bv.buque, bv.viaje) : '';
      const v = key ? cal.get(key) : null;
      const g = c.gestion || {};
      let punto;
      let auto = true;
      if (p.liberacion) punto = 1;
      else if (g.punto && ELEGIBLES.includes(Number(g.punto))) { punto = Number(g.punto); auto = false; }
      else if (Number(g.punto) === 10 && !p.patio) { punto = 10; auto = false; } // «en camino» puesto a mano (no llegó a patio)
      else if (p.patio || arribado(v)) punto = v && !v.manifiesto ? 6 : 0; // 0 = en puerto, falta decir qué está pendiente
      else punto = 10;
      const id = norm(c.bl) + '|' + punto + '|' + cliente + '|' + equipo;
      if (!grupos.has(id)) {
        grupos.set(id, {
          punto, auto, bl: norm(c.bl), cliente, equipo: equipo !== cliente ? equipo : '', producto: prod(d.descripcion), buque: bv.buque || '', viaje: bv.viaje || '', naviera: d.naviera || '',
          booking: d.booking || '', eta: v ? (v.fechaArribo || v.etaPortal || v.etaNaviera || '') : '', manifiesto: v ? v.manifiesto || '' : '',
          nota: g.nota || '', conts: [],
        });
      }
      const gr = grupos.get(id);
      gr.conts.push(c.codigo);
      if (!gr.nota && g.nota) gr.nota = g.nota;
    }
    // Bookings en seguimiento sin set (sin contenedores en Om todavía): van en camino, sin número de contenedor.
    const sinSet = [];
    for (const b of bookings || []) {
      if (b.bl && porBL.has(norm(b.bl))) continue;
      if (b.numero && (extractos || []).some((x) => x && x.datos && x.datos.booking && norm(x.datos.booking).replace(/\s/g, '') === norm(b.numero).replace(/\s/g, ''))) continue;
      if (!pasa(String(b.cliente || '').trim())) continue;
      sinSet.push({ numero: b.numero || '', bl: b.bl || '', cliente: String(b.cliente || '').trim(), producto: b.producto || '', buque: b.buque || '', viaje: b.viaje || '', naviera: b.naviera || '', eta: b.etaNaviera || '', estado: b.estado || '' });
    }
    const filas = [...grupos.values()].sort((a, b) => a.punto - b.punto || String(a.eta).localeCompare(String(b.eta)) || a.bl.localeCompare(b.bl));
    const cuenta = (n) => filas.filter((f) => f.punto === n).reduce((t, f) => t + f.conts.length, 0);
    const porPunto = Object.fromEntries([0, ...PUNTOS.map(([n]) => n)].map((n) => [n, cuenta(n)]));
    const enPuerto = filas.filter((f) => f.punto >= 0 && f.punto <= 9).reduce((t, f) => t + f.conts.length, 0);
    return { filas, porPunto, enPuerto, enCamino: porPunto[10], total: enPuerto + porPunto[10], sinSet, sinClasificar: porPunto[0] };
  }

  const fechaCorta = (v) => {
    if (!v) return '';
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
    return m ? m[3] + '/' + m[2] + (m[4] ? ' ' + m[4] + ':' + m[5] : '') : String(v);
  };
  const lineaGrupo = (f) => [
    f.producto || 'Carga', 'BL ' + f.bl, f.booking && 'booking ' + f.booking, f.cliente && 'cliente ' + f.cliente, f.equipo && 'equipo ' + f.equipo,
    f.buque && f.buque + (f.viaje ? '/' + f.viaje : ''), f.punto === 10 && f.eta && 'ETA ' + fechaCorta(f.eta),
    f.manifiesto && 'manif. ' + f.manifiesto,
  ].filter(Boolean).join(' · ') + ': ' + f.conts.join(', ') + (f.nota ? ' — ' + f.nota : '');

  // Texto del parte, como se manda cada día.
  function texto(r, { fecha, clientes }) {
    const lineas = ['ESTADO DE SITUACIÓN DE IMPORTACIONES — ' + fecha + ', 4:00 p.m.'];
    if (clientes && clientes.length) lineas.push('Clientes: ' + clientes.join(', '));
    lineas.push('');
    for (const [n, nombre] of PUNTOS) {
      const fs = r.filas.filter((f) => f.punto === n);
      const c = r.porPunto[n];
      lineas.push(n + '. ' + nombre + ': ' + c + ' contenedor' + (c === 1 ? '' : 'es') + (fs.length ? '.' : '.'));
      for (const f of fs) lineas.push('   - ' + lineaGrupo(f));
      if (n === 10) for (const b of r.sinSet) lineas.push('   - ' + [b.producto || 'Carga', b.numero ? 'booking ' + b.numero : 'BL ' + b.bl, b.cliente && 'cliente ' + b.cliente, b.buque && b.buque + (b.viaje ? '/' + b.viaje : ''), b.eta && 'ETA ' + fechaCorta(b.eta), b.estado].filter(Boolean).join(' · ') + ': sin set, contenedores sin número');
    }
    if (r.sinClasificar) {
      lineas.push('');
      lineas.push('Sin clasificar (en puerto, falta indicar qué está pendiente): ' + r.sinClasificar + ' contenedor' + (r.sinClasificar === 1 ? '' : 'es') + '.');
      for (const f of r.filas.filter((x) => x.punto === 0)) lineas.push('   - ' + lineaGrupo(f));
    }
    lineas.push('');
    lineas.push('TOTAL DE CONTENEDORES EN PUERTO: ' + r.enPuerto + '. TOTAL GENERAL: ' + r.total + (r.sinSet.length ? ' (más ' + r.sinSet.length + ' booking(s) sin set).' : '.'));
    return lineas.join('\n');
  }

  const api = { PUNTOS, ELEGIBLES, SIN_CLIENTE, armar, texto, arribado, claveViaje, fechaCorta };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OmParteLogica = api;
})(typeof window !== 'undefined' ? window : globalThis);
