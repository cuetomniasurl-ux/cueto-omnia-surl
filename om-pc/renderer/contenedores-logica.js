/* Om — control de contenedores (lógica pura, sin pantalla).
 * Por contenedor: llegada a patio → liberación → extracción → devolución,
 * con el tiempo entre cada paso. Funciona en el navegador (window.OmContLogica) y en Node.
 */
(function (root) {
  'use strict';

  // "bl" = llegada del BL: se anota sola al revisar el set (y se corrige con el set corregido).
  const PASOS = [
    ['bl', 'Llegada del BL'],
    ['patio', 'Llegada a patio'],
    ['liberacion', 'Liberación'],
    ['extraccion', 'Extracción'],
    ['devolucion', 'Devolución'],
  ];
  const TRAMOS = [
    ['bl', 'patio', 'BL → Patio'],
    ['patio', 'liberacion', 'Patio → Liberación'],
    ['liberacion', 'extraccion', 'Liberación → Extracción'],
    ['extraccion', 'devolucion', 'Extracción → Devolución'],
  ];
  const ESTADOS = {
    'sin-datos': 'Sin datos', bl: 'BL recibido', patio: 'En patio', liberacion: 'Liberado', extraccion: 'Extraído', devolucion: 'Devuelto',
  };

  const RE_CONT = /\b([A-Z]{3}[UJZ])\s?-?(\d{6})\s?-?(\d)\b/g;
  const RE_TIPO = /\b(20|40|45)\s?'?\s?(GP|DV|DC|HC|HQ|RF|RH|OT|FR|ST)\b/gi;

  // "MSKU1234565, MSKU7654321 (40HC)" → [{ codigo, tipo }]. El tipo solo se asigna si es único.
  function desglosar(texto) {
    const t = String(texto || '').toUpperCase();
    const codigos = [];
    let m;
    RE_CONT.lastIndex = 0;
    while ((m = RE_CONT.exec(t))) {
      const c = m[1] + m[2] + m[3];
      if (!codigos.includes(c)) codigos.push(c);
    }
    const tipos = [...new Set((t.match(RE_TIPO) || []).map((x) => x.replace(/[\s']/g, '')))];
    return codigos.map((codigo) => ({ codigo, tipo: tipos.length === 1 ? tipos[0] : '' }));
  }

  // Fechas en formato del campo de fecha y hora ("2026-11-28T14:30"), hora local.
  function aFecha(v) {
    if (!v) return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // Duración legible: "5 h", "2 d 3 h", "45 min".
  function duracion(desde, hasta) {
    const a = aFecha(desde);
    const b = aFecha(hasta);
    if (!a || !b) return null;
    const minutos = Math.round((b - a) / 60000);
    const neg = minutos < 0;
    const abs = Math.abs(minutos);
    const d = Math.floor(abs / 1440);
    const h = Math.floor((abs % 1440) / 60);
    const min = abs % 60;
    let texto;
    if (d) texto = d + ' d' + (h ? ' ' + h + ' h' : '');
    else if (h) texto = h + ' h' + (min && h < 6 ? ' ' + min + ' min' : '');
    else texto = min + ' min';
    return { minutos, horas: Math.round((minutos / 60) * 10) / 10, dias: Math.round((minutos / 1440) * 10) / 10, texto: (neg ? '−' : '') + texto, negativo: neg };
  }

  function estadoDe(pasos) {
    const p = pasos || {};
    for (let i = PASOS.length - 1; i >= 0; i--) if (p[PASOS[i][0]]) return PASOS[i][0];
    return 'sin-datos';
  }

  // Tiempos entre pasos. Si falta el paso siguiente, "en curso" cuenta hasta ahora.
  function tramos(pasos, ahora) {
    const p = pasos || {};
    const ya = ahora || new Date();
    const out = TRAMOS.map(([de, a, nombre]) => {
      if (p[de] && p[a]) return { de, a, nombre, ...duracion(p[de], p[a]), enCurso: false };
      if (p[de] && !p[a] && estadoDe(p) === de) return { de, a, nombre, ...duracion(p[de], ya), enCurso: true };
      return { de, a, nombre, texto: '', enCurso: false };
    });
    // Total: desde la llegada del BL (o, si no consta, desde el patio) hasta la devolución.
    const inicio = p.bl || p.patio;
    const total = inicio && p.devolucion ? duracion(inicio, p.devolucion)
      : (inicio ? { ...duracion(inicio, ya), enCurso: true } : null);
    return { tramos: out, total };
  }

  // Avisos de orden: un paso con fecha anterior al previo.
  function avisos(pasos) {
    const p = pasos || {};
    const out = [];
    let previo = null;
    for (const [k, nombre] of PASOS) {
      if (!p[k]) continue;
      if (previo && aFecha(p[k]) < aFecha(p[previo[0]])) out.push(nombre + ' es anterior a ' + previo[1].toLowerCase() + '.');
      previo = [k, nombre];
    }
    // Pasos saltados: hay fecha posterior sin la anterior.
    PASOS.forEach(([k, nombre], i) => {
      if (k === 'bl') return; // automática: no se pide
      if (!p[k] && PASOS.slice(i + 1).some(([k2]) => p[k2])) out.push('Falta ' + nombre.toLowerCase() + '.');
    });
    return out;
  }

  // Fechas que trae el parte de Claude (portal del Mariel): Descarga → patio, Salida → extracción, Entrada → devolución.
  // Se busca el contenedor por código (y BL si viene). Un mismo contenedor puede repetirse en otro embarque:
  // sin BL, vale el que aún no está devuelto (o el más reciente). Si no está en el control y trae BL, se da de alta.
  const DEL_PARTE = ['patio', 'liberacion', 'extraccion', 'devolucion'];
  // Un paso anotado a mano por Beatriz (cambio sin nota) no se pisa: va a conflictos para que ella elija.
  const pasoManual = (c, k) => {
    const ult = [...(c.cambios || [])].reverse().find((x) => x.paso === k);
    return !!(ult && !ult.nota);
  };
  function aplicarParte(lista, entradas, cuandoIso, opciones) {
    const rechazados = (opciones && opciones.rechazados) || [];
    const out = (lista || []).map((c) => ({ ...c, pasos: { ...(c.pasos || {}) }, cambios: [...(c.cambios || [])] }));
    const cambios = [];
    const avisos = [];
    const conflictos = [];
    for (const e of entradas || []) {
      if (!e || !DEL_PARTE.some((k) => e[k])) continue;
      // Por BL (sin contenedor): se expande a cada contenedor de ese BL que no esté devuelto.
      if (!e.codigo) {
        const delBL = e.bl ? out.filter((c) => c.bl === e.bl) : [];
        if (!delBL.length) { if (e.bl) avisos.push('BL ' + e.bl + ': no tiene contenedores en el control, se ignora su ' + DEL_PARTE.filter((k) => e[k]).map((k) => (PASOS.find((p) => p[0] === k) || [k, k])[1].toLowerCase()).join(', ') + '.'); continue; }
        for (const c of delBL) poner(c, e);
        continue;
      }
      let cands = out.filter((c) => c.codigo === e.codigo && (!e.bl || c.bl === e.bl));
      let c = cands.find((x) => !x.pasos.devolucion) || cands.sort((a, b) => (b.creado || 0) - (a.creado || 0))[0];
      if (!c) {
        if (!e.bl) { avisos.push('Contenedor ' + e.codigo + ': no está en el control y el parte no trae su BL, se ignora.'); continue; }
        c = { id: 'CT-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), bl: e.bl, codigo: e.codigo, tipo: '', pasos: {}, nota: '',
          creado: Date.now(), actualizado: Date.now(), cambios: [{ cuando: cuandoIso, paso: 'alta', antes: '', despues: 'Añadido por el parte de Claude' }] };
        out.push(c);
        cambios.push({ key: e.codigo, nombre: 'alta', antes: '', despues: 'BL ' + e.bl });
      }
      poner(c, e);
    }
    function poner(c, e) {
      for (const k of DEL_PARTE) {
        const v = e[k];
        if (!v || c.pasos[k] === v) continue;
        if (c.pasos[k] && pasoManual(c, k)) {
          const nombre = (PASOS.find((p) => p[0] === k) || [k, k])[1];
          if (!rechazados.some((r) => r.tipo === 'contenedor' && r.key === c.codigo && r.bl === c.bl && r.campo === k && r.claude === v)) {
            conflictos.push({ tipo: 'contenedor', key: c.codigo, bl: c.bl, campo: k, nombre, tuyo: c.pasos[k], claude: v });
          }
          continue;
        }
        const antes = c.pasos[k] || '';
        c.pasos[k] = v;
        c.actualizado = Date.now();
        c.cambios.push({ cuando: cuandoIso, paso: k, antes, despues: v, nota: 'parte de Claude (portal del Mariel)' });
        cambios.push({ key: c.codigo, nombre: (PASOS.find((p) => p[0] === k) || [k, k])[1], antes, despues: v });
      }
    }
    return { contenedores: out, cambios, avisos, conflictos };
  }

  const api = { PASOS, TRAMOS, ESTADOS, desglosar, duracion, estadoDe, tramos, avisos, aplicarParte };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OmContLogica = api;
})(typeof window !== 'undefined' ? window : globalThis);
