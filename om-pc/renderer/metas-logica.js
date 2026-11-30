/* Om — Metas de eficiencia de importaciones (lógica pura, sin pantalla).
 * Tres metas por contenedor, en días hábiles (sábado y domingo no cuentan):
 *   - Patio → liberación: menos de 3 días hábiles (máximo 2).
 *   - Liberación → extracción: 0 días hábiles (extraer el mismo día).
 *   - Llegada del buque → extracción: 5 días hábiles o menos.
 * Usa lo que Om ya tiene: los pasos de Contenedores y el arribo del buque del Calendario.
 * Funciona en el navegador (window.OmMetasLogica) y en Node (pruebas).
 */
(function (root) {
  'use strict';

  const METAS = [
    { id: 'patioLib', nombre: 'Patio → liberación', desde: 'patio', hasta: 'liberacion', max: 2, texto: (m) => 'menos de ' + (m + 1) + ' días hábiles' },
    { id: 'libExt', nombre: 'Liberación → extracción', desde: 'liberacion', hasta: 'extraccion', max: 0, texto: (m) => (m === 0 ? '0 días hábiles (el mismo día)' : m + ' días hábiles o menos') },
    { id: 'llegExt', nombre: 'Llegada → extracción', desde: 'llegada', hasta: 'extraccion', max: 5, texto: (m) => m + ' días hábiles o menos' },
  ];
  const ORDEN = { gris: 0, verde: 1, ambar: 2, rojo: 3 };

  const norm = (s) => String(s || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const claveViaje = (buque, viaje) => norm(buque) + ' / ' + norm(viaje).replace(/^V\.?\s*/, '');
  // Solo la fecha (el día cuenta entero): "2026-11-20T11:18" → 2026-11-20.
  function dia(v) {
    if (!v) return null;
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

  // Días hábiles entre dos fechas: los días de lunes a viernes después de `desde`, hasta `hasta` incluido.
  // Llegada martes 17 → extracción sábado 21 = 3 (miércoles, jueves y viernes).
  function diasHabiles(desde, hasta) {
    const a = dia(desde);
    const b = dia(hasta);
    if (!a || !b || b <= a) return 0;
    let n = 0;
    const d = new Date(a);
    for (d.setDate(d.getDate() + 1); d <= b; d.setDate(d.getDate() + 1)) if (d.getDay() !== 0 && d.getDay() !== 6) n++;
    return n;
  }

  // Un tramo de un contenedor: hecho (con sus días), en curso (con los que quedan) o sin empezar.
  function evaluarTramo(desde, hasta, max, hoy) {
    if (!desde) return { estado: 'pendiente', color: 'gris', dias: null, quedan: null };
    if (hasta) {
      const dias = diasHabiles(desde, hasta);
      // Cerrado: en meta, verde; un día por encima, ámbar; más, rojo.
      return { estado: 'hecho', dias, quedan: null, exceso: Math.max(dias - max, 0), color: dias <= max ? 'verde' : dias - max === 1 ? 'ambar' : 'rojo' };
    }
    const dias = diasHabiles(desde, hoy || new Date());
    const quedan = max - dias;
    return { estado: 'curso', dias, quedan, color: quedan < 0 ? 'rojo' : quedan === 0 ? 'ambar' : 'verde' };
  }

  const limitesDe = (lim) => Object.fromEntries(METAS.map((m) => [m.id, Number.isFinite(Number(lim && lim[m.id])) ? Number(lim[m.id]) : m.max]));

  // Viajes con su medición. Cada contenedor del control se agrupa por el buque/viaje de su BL;
  // la llegada es el arribo del portal (Calendario) o, si no consta, la que se ponga a mano en Metas.
  function viajes({ extractos, contenedores, viajesCal, llegadas, limites, hoy }) {
    const lim = limitesDe(limites);
    const porBL = new Map((extractos || []).filter((x) => x && x.datos && x.datos.bl).map((x) => [norm(x.datos.bl), x]));
    const cal = new Map((viajesCal || []).map((v) => [v.key, v]));
    const grupos = new Map();
    for (const c of contenedores || []) {
      const x = porBL.get(norm(c.bl));
      const d = x ? x.datos : {};
      const bv = x && x.seguimiento && x.seguimiento.buque ? x.seguimiento : d; // el seguimiento manda si cambió el buque
      const key = bv.buque ? claveViaje(bv.buque, bv.viaje) : 'BL ' + norm(c.bl);
      if (!grupos.has(key)) {
        grupos.set(key, { key, buque: bv.buque ? norm(bv.buque) : '', viaje: bv.viaje ? norm(bv.viaje) : '', naviera: d.naviera || '', bls: [], conts: [] });
      }
      const g = grupos.get(key);
      if (!g.bls.includes(norm(c.bl))) g.bls.push(norm(c.bl));
      g.conts.push(c);
    }
    const out = [];
    for (const g of grupos.values()) {
      const v = cal.get(g.key);
      const manual = (llegadas || {})[g.key] || '';
      g.llegada = (v && v.fechaArribo) || manual || '';
      g.llegadaFuente = v && v.fechaArribo ? 'portal' : manual ? 'manual' : '';
      g.conts = g.conts.map((c) => {
        const p = { ...(c.pasos || {}), llegada: g.llegada };
        const tramos = Object.fromEntries(METAS.map((m) => [m.id, evaluarTramo(p[m.desde], p[m.hasta], lim[m.id], hoy)]));
        return { codigo: c.codigo, bl: c.bl, pasos: c.pasos || {}, tramos };
      });
      // Por meta, el peor de sus contenedores manda; los "hecho" en meta se cuentan.
      g.tramos = Object.fromEntries(METAS.map((m) => {
        const ts = g.conts.map((c) => c.tramos[m.id]);
        const peor = ts.reduce((a, t) => (ORDEN[t.color] > ORDEN[a.color] ? t : a), { color: 'gris' });
        const hechos = ts.filter((t) => t.estado === 'hecho');
        const curso = ts.filter((t) => t.estado === 'curso');
        const diasMax = ts.filter((t) => t.dias != null).reduce((a, t) => Math.max(a, t.dias), 0);
        const quedan = curso.length ? Math.min(...curso.map((t) => t.quedan)) : null;
        return [m.id, { color: peor.color, enMeta: hechos.filter((t) => t.color === 'verde').length, hechos: hechos.length, curso: curso.length, total: ts.length, diasMax, quedan,
          estado: hechos.length === ts.length ? 'hecho' : curso.length || hechos.length ? 'curso' : 'pendiente' }];
      }));
      g.extraidos = g.conts.filter((c) => c.pasos.extraccion).length;
      g.completo = g.conts.length > 0 && g.extraidos === g.conts.length;
      g.medido = !!g.llegada || g.conts.some((c) => c.pasos.patio || c.pasos.liberacion || c.pasos.extraccion);
      g.color = Object.values(g.tramos).reduce((a, t) => (ORDEN[t.color] > ORDEN[a] ? t.color : a), 'gris');
      g.ultimaExtraccion = g.conts.map((c) => c.pasos.extraccion || '').sort().pop() || '';
      out.push(g);
    }
    return out.sort((a, b) => (a.completo - b.completo) || String(b.ultimaExtraccion || b.llegada).localeCompare(String(a.ultimaExtraccion || a.llegada)));
  }

  // Semáforo principal: el viaje completado más reciente.
  function referencia(lista) {
    return (lista || []).filter((v) => v.completo).sort((a, b) => String(b.ultimaExtraccion).localeCompare(String(a.ultimaExtraccion)))[0] || null;
  }

  const api = { METAS, diasHabiles, evaluarTramo, viajes, referencia, limitesDe, claveViaje, iso, dia };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OmMetasLogica = api;
})(typeof window !== 'undefined' ? window : globalThis);
