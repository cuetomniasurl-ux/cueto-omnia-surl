/* Om — calendario de salidas y llegadas de buques (lógica pura, sin pantalla).
 * Reglas (las del seguimiento de bookings y BL de Beatriz):
 *  - Solo entran buques/viajes que llevan carga de Beatriz (algún BL suyo).
 *  - ARRIBADO (verde): solo si el portal del Mariel lo dice. La naviera no basta.
 *  - EN CAMINO amarillo: ETA del portal del Mariel. El portal manda sobre la naviera.
 *  - EN CAMINO rojo: ETA confirmada de la naviera (zarpe confirmado), si el portal aún no da ETA.
 *  - Sin zarpe confirmado ni ETA del portal: se sigue, pero NO entra en el calendario.
 *  - ETA del portal vencida sin arribo: SALE del calendario y se sigue.
 * Funciona en el navegador (window.OmCalLogica) y en Node (pruebas).
 */
(function (root) {
  'use strict';

  const norm = (s) => String(s || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const claveViaje = (buque, viaje) => norm(buque) + ' / ' + norm(viaje).replace(/^V\.?\s*/, '');
  const fecha = (v) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d; };
  const ARRIBADO = /ARRIB|ATRAC|OPERANDO|DESCARG|EN PUERTO|BERTH|ARRIVED/i;

  // Buque/viaje en que va la carga de un BL: el del seguimiento si lo cambió (trasbordo, rolada…); si no, el del BL.
  const buqueViajeDe = (x) => (x && x.seguimiento && x.seguimiento.buque ? x.seguimiento : (x && x.datos) || {});

  // Buques/viajes a partir de los BL guardados (con su carga).
  function viajesDesdeBL(extractos, contenedores) {
    const mapa = new Map();
    for (const x of extractos || []) {
      const d = x && x.datos;
      const bv = buqueViajeDe(x);
      if (!d || !bv.buque) continue;
      const key = claveViaje(bv.buque, bv.viaje);
      if (!mapa.has(key)) {
        mapa.set(key, { key, buque: norm(bv.buque), viaje: norm(bv.viaje), naviera: d.naviera || '', puertoCarga: d.puertoCarga || '', puertoDescarga: d.puertoDescarga || '', bls: [] });
      }
      const v = mapa.get(key);
      if (!v.naviera && d.naviera) v.naviera = d.naviera;
      const conts = (contenedores || []).filter((c) => c.bl === norm(d.bl)).map((c) => c.codigo);
      v.bls.push({ bl: d.bl, cliente: String(x.cliente || '').trim(), contenedores: conts.length ? conts : String(d.contenedores || '').match(/[A-Z]{4}\d{7}/g) || [], fechaEmbarque: d.fechaEmbarque || '' });
    }
    return [...mapa.values()];
  }

  // ---------- Bookings: el mismo número escrito de formas distintas ----------
  // "MIA 9315687 A" (seguimiento), "MIA9315687A" (a mano) y "9315687A" (leído del BL) son el mismo booking.
  const normBk = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const nucleoBk = (s) => (normBk(s).match(/\d{5,}/g) || []).sort((a, b) => b.length - a.length)[0] || '';
  function mismoBooking(a, b) {
    const A = normBk(a);
    const B = normBk(b);
    if (!A || !B) return false;
    if (A === B) return true;
    const na = nucleoBk(A);
    return na.length >= 6 && na === nucleoBk(B);
  }
  // En Seaboard el número del booking va dentro del BL: MIA 9315687 A ↔ SMLU9315687A.
  const bookingEnBL = (bk, bl) => { const n = nucleoBk(bk); return n.length >= 7 && normBk(bl).includes(n); };
  // BL guardado que corresponde a un booking: el que lo trae (o el que lo lleva en su número).
  function extractoDeBooking(b, extractos) {
    if (!b) return null;
    if (b.bl) return (extractos || []).find((e) => e && e.datos && normBk(e.datos.bl) === normBk(b.bl)) || null;
    if (!b.numero) return null;
    return (extractos || []).find((e) => e && e.datos && mismoBooking(e.datos.booking, b.numero)) ||
      (extractos || []).find((e) => e && e.datos && bookingEnBL(b.numero, e.datos.bl)) || null;
  }

  // Bookings (antes de tener BL): en cuanto la naviera les asigna buque/viaje, su viaje lleva carga.
  function añadirBookings(viajes, bookings) {
    const out = viajes.map((v) => ({ ...v, bookings: [...(v.bookings || [])] }));
    for (const b of bookings || []) {
      if (!b || !b.buque) continue;
      const key = claveViaje(b.buque, b.viaje);
      let v = out.find((x) => x.key === key);
      if (!v) { v = { key, buque: norm(b.buque), viaje: norm(b.viaje), naviera: b.naviera || '', puertoCarga: '', puertoDescarga: '', bls: [], bookings: [] }; out.push(v); }
      if (!v.naviera && b.naviera) v.naviera = b.naviera;
      v.bookings.push({ numero: b.numero || '', bl: b.bl || '', cliente: String(b.cliente || '').trim(), producto: b.producto || '' });
    }
    return out;
  }

  // Une los viajes de los BL con los datos guardados del calendario (fechas, estado, historial).
  function combinar(desdeBL, guardados) {
    const porKey = new Map((guardados || []).map((g) => [g.key, g]));
    const out = desdeBL.map((v) => ({ ...(porKey.get(v.key) || { cambios: [] }), ...v, conCarga: true }));
    // Viajes añadidos a mano (sin BL guardado): se siguen, pero sin carga no entran en el calendario.
    for (const g of guardados || []) if (!desdeBL.some((v) => v.key === g.key)) out.push({ ...g, bls: [], conCarga: !!g.cargaManual });
    return out;
  }

  // Dónde y cómo va un viaje en el calendario.
  function clasificar(v, ahora) {
    const ya = ahora || new Date();
    const salida = v.fechaZarpe ? { fecha: v.fechaZarpe, real: true } : (v.etd ? { fecha: v.etd, real: false } : null);
    const base = { salida };
    if (!v.conCarga) return { ...base, enCalendario: false, motivo: 'No lleva carga tuya.' };
    if (v.estadoPortal && ARRIBADO.test(v.estadoPortal)) {
      return { ...base, enCalendario: true, tipo: 'arribado', llegada: v.fechaArribo || v.etaPortal, etiqueta: 'Arribado', motivo: 'El portal del Mariel dice ' + v.estadoPortal.toLowerCase() + '.' };
    }
    if (v.etaPortal) {
      const eta = fecha(v.etaPortal);
      if (eta && eta < ya) return { ...base, enCalendario: false, motivo: 'La ETA del portal (' + v.etaPortal.replace('T', ' ') + ') pasó sin arribo registrado: fuera del calendario hasta confirmar.' };
      return { ...base, enCalendario: true, tipo: 'portal', llegada: v.etaPortal, etiqueta: 'En camino', motivo: 'ETA del portal del Mariel' + (v.manifiesto ? ', manifiesto ' + v.manifiesto : ', sin manifiesto') + '.' };
    }
    if (v.zarpeConfirmado && v.etaNaviera) {
      const eta = fecha(v.etaNaviera);
      return { ...base, enCalendario: true, tipo: 'naviera', llegada: v.etaNaviera, etiqueta: 'En camino', vencida: !!(eta && eta < ya), motivo: 'ETA confirmada de la naviera (zarpe confirmado); el portal aún no da ETA.' };
    }
    return { ...base, enCalendario: false, motivo: v.etaNaviera ? 'ETA de la naviera sin zarpe confirmado y sin ETA del portal: se sigue fuera del calendario.' : 'Sin zarpe confirmado ni ETA del portal: se sigue fuera del calendario.' };
  }

  const CAMPOS = [
    ['etaPortal', 'ETA portal'], ['estadoPortal', 'Estado portal'], ['manifiesto', 'Manifiesto'], ['fechaArribo', 'Arribo'],
    ['etd', 'ETD'], ['zarpeConfirmado', 'Zarpe confirmado'], ['fechaZarpe', 'Zarpe'], ['etaNaviera', 'ETA naviera'],
  ];
  const DEL_PORTAL = new Set(['etaPortal', 'estadoPortal', 'manifiesto', 'fechaArribo']);

  // Aplica lo encontrado en una actualización. Solo cambia lo que trae dato (null = no encontrado: no se toca).
  // El estado de arribo solo puede venir del portal.
  // Con { respetarManual: true } (el parte de Claude), un dato que Beatriz puso a mano no se pisa:
  // se devuelve como conflicto para que ella elija. Lo que ya rechazó (mismo valor de Claude) no vuelve a preguntarse.
  const esManual = (v, campo) => {
    const ult = [...(v.cambios || [])].reverse().find((c) => c.campo === campo);
    return !!(ult && ult.fuente === 'a mano');
  };
  function aplicar(guardados, encontrados, cuando, opciones) {
    const respetar = !!(opciones && opciones.respetarManual);
    const rechazados = (opciones && opciones.rechazados) || [];
    const lista = (guardados || []).map((g) => ({ ...g, cambios: [...(g.cambios || [])] }));
    const resumen = [];
    const conflictos = [];
    for (const e of encontrados || []) {
      if (!e || !e.key) continue;
      let v = lista.find((g) => g.key === e.key);
      if (!v) { v = { key: e.key, cambios: [] }; lista.push(v); }
      for (const [campo, nombre] of CAMPOS) {
        let nuevo = e[campo];
        if (nuevo === null || nuevo === undefined || nuevo === '') continue;
        if (campo === 'estadoPortal' && e.origenEstado && e.origenEstado !== 'portal') continue;
        if (typeof nuevo === 'string') nuevo = nuevo.trim();
        if (v[campo] === nuevo) continue;
        if (respetar && v[campo] != null && v[campo] !== '' && esManual(v, campo)) {
          if (!rechazados.some((r) => r.tipo === 'viaje' && r.key === v.key && r.campo === campo && r.claude === nuevo)) {
            conflictos.push({ tipo: 'viaje', key: v.key, campo, nombre, tuyo: v[campo], claude: nuevo });
          }
          continue;
        }
        const aMano = (e.fuentes || []).includes('a mano');
        v.cambios.push({ cuando, campo, antes: v[campo] == null ? '' : v[campo], despues: nuevo, fuente: aMano ? 'a mano' : DEL_PORTAL.has(campo) ? 'portal del Mariel' : (e.fuentes || []).join(', ') || 'naviera' });
        resumen.push({ key: v.key, nombre, antes: v[campo], despues: nuevo });
        v[campo] = nuevo;
      }
      if (e.nota) v.notaActualizacion = e.nota;
      v.actualizado = cuando;
    }
    return { viajes: lista, resumen, conflictos };
  }

  // Normaliza fechas que devuelva la búsqueda: "2026-11-27 16:00" / "27/11/2026 16:00" → "2026-11-27T16:00".
  function normalizarFecha(s) {
    if (!s) return null;
    const t = String(s).trim();
    let m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{1,2}):(\d{2}))?/);
    if (m) return m[1] + '-' + m[2] + '-' + m[3] + 'T' + String(m[4] || '00').padStart(2, '0') + ':' + (m[5] || '00');
    m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') + 'T' + String(m[4] || '00').padStart(2, '0') + ':' + (m[5] || '00');
    return null;
  }

  // ================= PARTE DE CLAUDE =================
  // Beatriz pide el seguimiento a Claude y pega aquí su parte por plecas.
  const SIN_DATO = /^(—|-+|n\/?a|no consta|sin dato|sin datos|pendiente|desconocid[oa]|null|ninguno|no hay|sin manifiesto)\.?$/i;
  const ETIQUETAS_PARTE = [
    ['buque', /^buque$/i], ['viaje', /^viaje$/i], ['booking', /^booking$/i], ['bl', /^(?:bl|b\/l|n[úu]mero de bl)$/i],
    ['estadoPortal', /^estado(?: en el)?(?: del)? portal$/i], ['fechaEstado', /^fecha(?: del)? estado$/i], ['manifiesto', /^manifiesto$/i],
    ['etd', /^etd$|^salida estimada$/i], ['fechaZarpe', /^zarpe$|^zarpe real$|^fecha (?:de )?zarpe$/i],
    ['etaNaviera', /^eta(?: de la)? naviera$/i], ['estado', /^(?:último )?(?:evento|estado)(?: del booking)?$/i],
    ['fuentes', /^fuentes?$/i], ['nota', /^notas?$/i],
    // Contenedores (del portal del Mariel): Descarga = llegada a patio, Transferencia = liberación,
    // Salida = extracción, Entrada = devolución.
    ['contenedor', /^contenedor$/i], ['patio', /^descarga$|^llegada a patio$|^patio$/i],
    ['liberacion', /^transferencias?$|^fecha (?:de )?transferencia$|^liberaci[oó]n$/i],
    ['extraccion', /^salida$|^extracci[oó]n$/i], ['devolucion', /^entrada$|^devoluci[oó]n$/i],
  ];

  function parsearParte(texto) {
    const noLeidas = [];
    const bloques = [];
    let actual = null;
    const cerrar = () => { if (actual && Object.keys(actual).length) bloques.push(actual); actual = null; };
    for (const linea of String(texto || '').replace(/\r/g, '').split('\n')) {
      const l = linea.trim();
      if (!l || /^[━─=_\-*·]{4,}$/.test(l)) { cerrar(); continue; }
      const m = l.match(/^[*•\-\s]*([^:]{2,40}?)\s*:\s*(.*)$/);
      if (!m) continue;
      const campo = (ETIQUETAS_PARTE.find(([, re]) => re.test(m[1].replace(/\*/g, '').trim())) || [])[0];
      if (!campo) { if (m[2].trim() && !/^https?$/i.test(m[1].trim())) noLeidas.push(l); continue; }
      // Un "Buque:" o "Booking:" nuevo en un bloque que ya tiene uno empieza otro bloque.
      if ((campo === 'buque' || campo === 'booking') && actual && (actual.buque || actual.booking) && !(campo === 'buque' && actual.booking && !actual.buque)) cerrar();
      // Un "Contenedor:" empieza siempre su propio bloque (y un buque/booking tras un contenedor, otro).
      if (actual && ((campo === 'contenedor' && Object.keys(actual).length) || ((campo === 'buque' || campo === 'booking') && actual.contenedor))) cerrar();
      actual = actual || {};
      const valor = m[2].replace(/\*/g, '').trim();
      actual[campo] = !valor || SIN_DATO.test(valor) ? null : valor;
    }
    cerrar();
    const viajes = [];
    const bookings = [];
    const contenedores = [];
    for (const b of bloques) {
      if (b.contenedor) {
        const codigo = String(b.contenedor).toUpperCase().replace(/[\s-]/g, '');
        if (/^[A-Z]{4}\d{7}$/.test(codigo)) {
          contenedores.push({ codigo, bl: b.bl ? String(b.bl).toUpperCase().replace(/\s+/g, '') : '',
            patio: normalizarFecha(b.patio), liberacion: normalizarFecha(b.liberacion), extraccion: normalizarFecha(b.extraccion), devolucion: normalizarFecha(b.devolucion) });
        }
        continue;
      }
      // Transferencia (liberación) dada por BL, sin contenedor: vale para todos los contenedores de ese BL.
      if (b.bl && (b.liberacion || b.patio || b.extraccion || b.devolucion)) {
        contenedores.push({ codigo: '', bl: String(b.bl).toUpperCase().replace(/\s+/g, ''), porBL: true,
          patio: normalizarFecha(b.patio), liberacion: normalizarFecha(b.liberacion), extraccion: normalizarFecha(b.extraccion), devolucion: normalizarFecha(b.devolucion) });
      }
      // La plantilla del pedido (NOMBRE, NÚMERO) no es un parte: se ignora.
      if (/^NOMBRE$/i.test(b.buque || '') || /^N[ÚU]MERO$/i.test(b.booking || '')) continue;
      const estado = b.estadoPortal || null;
      const fechaEstado = normalizarFecha(b.fechaEstado);
      const arribado = estado && ARRIBADO.test(estado);
      const comun = {
        etd: normalizarFecha(b.etd), fechaZarpe: normalizarFecha(b.fechaZarpe), etaNaviera: normalizarFecha(b.etaNaviera),
        zarpeConfirmado: b.fechaZarpe ? true : null,
        fuentes: b.fuentes ? b.fuentes.split(/[;,]/).map((x) => x.trim()).filter(Boolean) : ['parte de Claude'], nota: b.nota || '',
      };
      // Lo del portal del Mariel (estado, fecha = ETA o arribo, manifiesto) aunque venga en un bloque de booking:
      // pasa al buque/viaje en que fue cargado, y allí manda sobre la naviera.
      const portal = { estadoPortal: estado, manifiesto: b.manifiesto || null, etaPortal: arribado ? null : fechaEstado, fechaArribo: arribado ? fechaEstado : null, origenEstado: 'portal' };
      if (b.booking) {
        bookings.push({ numero: String(b.booking).toUpperCase(), buque: b.buque ? norm(b.buque) : null, viaje: b.viaje ? norm(b.viaje).replace(/^V\.?\s*/, '') : null, estado: b.estado || null, ...comun, portal });
      }
      // Entrada del seguimiento que solo tiene BL (sin booking): se busca por el BL.
      if (b.bl && !b.booking) {
        bookings.push({ numero: '', bl: String(b.bl).toUpperCase().replace(/\s+/g, ''), soloBL: true, buque: b.buque ? norm(b.buque) : null, viaje: b.viaje ? norm(b.viaje).replace(/^V\.?\s*/, '') : null, estado: b.estado || null, ...comun });
      }
      if (b.buque && !b.booking) {
        viajes.push({ key: claveViaje(b.buque, b.viaje), buque: norm(b.buque), viaje: norm(b.viaje), ...portal, ...comun });
      }
    }
    return { viajes, bookings, contenedores, bloques: bloques.length, noLeidas: noLeidas.slice(0, 30) };
  }

  // Saca el parte de un archivo del seguimiento: primero el bloque <pre id="parte-om"> (o <script
  // type="text/plain" id="parte-om">) del artefacto; si no lo hay, el texto entero si trae bloques.
  function parteDeArchivo(contenido) {
    const t = String(contenido || '');
    const m = t.match(/<(pre|script|div|textarea)[^>]*\bid=["']parte-om["'][^>]*>([\s\S]*?)<\/\1>/i);
    const entidades = (x) => x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
    if (m) return { texto: entidades(m[2].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')), origen: 'bloque' };
    if (/<html|<body|<div/i.test(t)) return { texto: '', origen: 'sin-bloque' };
    return { texto: t, origen: 'texto' };
  }

  // Texto para pedirle el parte a Claude: qué seguir, de dónde y en qué formato devolverlo.
  function pedidoParte(viajes, bookings, ahora) {
    const pleca = '━━━━━━━━━━━━━━━━━━━━';
    const lv = viajes.map((v) => '- ' + v.buque + (v.viaje ? ' / ' + v.viaje : '') + (v.naviera ? ' (' + v.naviera + ')' : '') +
      ((v.bls || []).length ? ' · BL ' + v.bls.map((b) => b.bl).join(', ') : ''));
    const lb = bookings.map((b) => (b.numero ? '- Booking ' + b.numero + (b.bl ? ' · BL ' + b.bl : '') : '- BL ' + b.bl + ' (sin booking)') + (b.naviera ? ' (' + b.naviera + ')' : '') + (b.buque ? ' · asignado a ' + b.buque + (b.viaje ? ' / ' + b.viaje : '') : ' · sin buque conocido'));
    return [
      'Claude, necesito el parte de buques para la app Om (' + ahora + ').',
      '',
      'BUQUES / VIAJES CON CARGA:',
      ...(lv.length ? lv : ['(ninguno)']),
      '',
      'BOOKINGS EN SEGUIMIENTO:',
      ...(lb.length ? lb : ['(ninguno)']),
      '',
      'Reglas:',
      '- Del portal del Mariel, solo el Cronograma de buques: estado, fecha del estado y manifiesto (si hay).',
      '- De la naviera: ETD, zarpe real (solo si consta que zarpó) y ETA en Mariel. Para cada booking: buque, viaje y último evento.',
      '- No inventes: si un dato no consta, pon —.',
      '- Fechas en formato dd/mm/aaaa hh:mm.',
      '',
      'Devuélvelo EXACTAMENTE en este formato, un bloque por buque y uno por booking, separados por plecas.',
      'Y en el artefacto del seguimiento, mantén SIEMPRE al final este mismo parte dentro de un bloque oculto',
      '<pre id="parte-om" hidden> … </pre> (sustitúyelo en cada actualización): la app de Om lo lee con «Actualizar».',
      '',
      pleca,
      'Buque: NOMBRE',
      'Viaje: XXX',
      'Estado portal: Pronosticado / Arribado / …',
      'Fecha estado: dd/mm/aaaa hh:mm',
      'Manifiesto: 0000/2026',
      'ETD: dd/mm/aaaa hh:mm',
      'Zarpe: dd/mm/aaaa hh:mm',
      'ETA naviera: dd/mm/aaaa hh:mm',
      'Fuente: portal del Mariel; naviera',
      pleca,
      'Booking: NÚMERO',
      'Buque: NOMBRE',
      'Viaje: XXX',
      'Último evento: …',
      'ETD: dd/mm/aaaa hh:mm',
      'Zarpe: dd/mm/aaaa hh:mm',
      'ETA naviera: dd/mm/aaaa hh:mm',
      'Fuente: naviera',
      pleca,
      '(Para lo que solo tiene BL y no booking, el mismo bloque empezando por «BL: NÚMERO» en vez de «Booking:».)',
      '',
      'CONTENEDORES (del portal del Mariel): un bloque por contenedor con las fechas que consten.',
      'Descarga = llegada a patio; Transferencia = liberación; Salida = extracción; Entrada = devolución del vacío.',
      'Si la transferencia es de todo el BL, puede ir en un bloque con solo «BL:» y «Transferencia:».',
      pleca,
      'Contenedor: ABCU1234567',
      'BL: NÚMERO',
      'Descarga: dd/mm/aaaa hh:mm',
      'Transferencia: dd/mm/aaaa hh:mm',
      'Salida: dd/mm/aaaa hh:mm',
      'Entrada: dd/mm/aaaa hh:mm',
      pleca,
    ].join('\n');
  }

  // Un viaje ocultado a mano («ya no lleva carga») sigue oculto mientras no aparezca carga nueva en él.
  const idsCarga = (v) => [...(v.bls || []).map((b) => 'BL:' + norm(b.bl)), ...(v.bookings || []).map((b) => (b.numero ? 'BK:' + norm(b.numero) : 'BL:' + norm(b.bl)))];
  function aplicarOcultos(lista) {
    return lista.map((v) => {
      if (!v.oculto) return v;
      const antes = new Set(v.oculto.carga || []);
      const nueva = idsCarga(v).filter((k) => !antes.has(k));
      return nueva.length ? v : { ...v, conCarga: false, estaOculto: true };
    });
  }

  const api = { buqueViajeDe, idsCarga, aplicarOcultos, mismoBooking, bookingEnBL, extractoDeBooking, parteDeArchivo, parsearParte, pedidoParte, claveViaje, viajesDesdeBL, añadirBookings, combinar, clasificar, aplicar, normalizarFecha, CAMPOS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OmCalLogica = api;
})(typeof window !== 'undefined' ? window : globalThis);
