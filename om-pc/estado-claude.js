/* Om — estado para Claude.
 * Lo que Beatriz mete en Om (sin conexión) se vuelca a dos archivos en la carpeta de Claude
 * (por defecto, la del archivo del seguimiento: TEMP ONBAZAR / CLAUDE / OM APP):
 *   - «Om - estado para Claude.md»: legible, por plecas, un bloque por BL / viaje / booking.
 *   - «om-estado.json»: los mismos datos, para que Claude los procese.
 * Om solo escribe estos dos archivos; nunca toca el seguimiento.
 */
'use strict';

const PLECA = '━━━━━━━━━━━━━━━━━━━━';
const up = (s) => String(s || '').toUpperCase().trim();
const fecha = (v) => {
  if (!v) return '';
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return String(v);
  return m[3] + '/' + m[2] + '/' + m[1] + (m[4] ? ' ' + m[4] + ':' + m[5] : '');
};
const r2 = (n) => Math.round(n * 100) / 100;
const dinero = (v, m) => (v == null ? '' : (m || 'USD') + ' ' + r2(v).toFixed(2));
const lineas = (pares) => pares.filter(([, v]) => v !== '' && v != null && v !== false).map(([k, v]) => k + ': ' + v).join('\n');
const PUNTOS = {
  1: 'Liberados pendientes por extraer', 2: 'Pendiente por liberación de naviera', 3: 'Pendiente liberación de salud pública',
  4: 'Pendiente por liberar de fitosanitario', 5: 'Pendiente a liberar por veterinaria', 6: 'En puerto sin manifiesto',
  7: 'Pendiente importadora', 8: 'Pendiente por aduana', 9: 'Pendiente por ozono', 10: 'En camino',
};

function buqueViaje(x) {
  const s = x.seguimiento && x.seguimiento.buque ? x.seguimiento : x.datos || {};
  return { buque: up(s.buque), viaje: up(s.viaje), movido: !!(x.seguimiento && x.seguimiento.buque) };
}

// Saldo de cada factura: importe menos lo aplicado por los pagos.
function saldos(deudas, pagos) {
  const pagado = new Map();
  for (const p of pagos || []) for (const a of p.aplicaciones || []) if (a.deuda) pagado.set(a.deuda, (pagado.get(a.deuda) || 0) + (Number(a.importe) || 0));
  return (deudas || []).map((d) => {
    const imp = Number(d.importe) || 0;
    const pg = r2(pagado.get(d.id) || 0);
    return { ...d, pagado: pg, saldo: r2(imp - pg) };
  });
}

function generar(d, ahora) {
  const cuando = ahora || new Date();
  const extractos = d.extractos || [];
  const conts = d.contenedores || [];
  const viajes = (d.viajes || []).filter((v) => v && v.key);
  const bookings = d.bookings || [];
  const cuentas = saldos(d.deudas, d.pagos);
  const iso = cuando.toISOString();

  // ---------- JSON ----------
  const json = {
    formato: 'om-estado-1',
    generado: iso,
    nota: 'Estado de la app Om de Beatriz (lo que ella ha metido o actualizado en Om). Solo lectura para Claude.',
    bls: extractos.map((x) => {
      const bv = buqueViaje(x);
      const dt = x.datos || {};
      return {
        bl: up(dt.bl), cliente: x.cliente || '', naviera: dt.naviera || '', buque: bv.buque, viaje: bv.viaje,
        buqueDelBL: bv.movido ? up(dt.buque) + ' / ' + up(dt.viaje) : undefined, booking: up(dt.booking),
        contenedores: dt.contenedores || '', bultos: dt.bultos || '', descripcion: dt.descripcion || '',
        pesoBruto: dt.pesoBruto || '', pesoNeto: dt.pesoNeto || '',
        cif: x.cif && x.cif.valor != null ? { valor: x.cif.valor, moneda: x.cif.moneda || 'USD' } : null,
        facturas: (x.facturas || []).map((f) => f.numero).filter(Boolean), fechaSet: x.fechaSet || '',
        expediente: x.expediente ? x.expediente.nombre || x.expediente.numero || '' : '', contrato: x.contrato || '',
      };
    }),
    contenedores: conts.map((c) => ({
      bl: up(c.bl), contenedor: c.codigo, tipo: c.tipo || '',
      llegadaBL: c.pasos && c.pasos.bl || '', descarga: c.pasos && c.pasos.patio || '', transferencia: c.pasos && c.pasos.liberacion || '',
      salida: c.pasos && c.pasos.extraccion || '', entrada: c.pasos && c.pasos.devolucion || '',
      parte: c.gestion && c.gestion.punto ? { punto: c.gestion.punto, nota: c.gestion.nota || '' } : null, nota: c.nota || '',
    })),
    viajes: viajes.map((v) => ({
      buque: v.buque || v.key.split(' / ')[0], viaje: v.viaje || v.key.split(' / ')[1] || '', estadoPortal: v.estadoPortal || '',
      etaPortal: v.etaPortal || '', arribo: v.fechaArribo || '', manifiesto: v.manifiesto || '', etd: v.etd || '',
      zarpe: v.fechaZarpe || '', etaNaviera: v.etaNaviera || '', sinCarga: !!v.oculto,
    })),
    bookings: bookings.map((b) => ({ booking: b.numero || '', bl: b.bl || '', cliente: b.cliente || '', naviera: b.naviera || '', producto: b.producto || '',
      buque: b.buque || '', viaje: b.viaje || '', ultimoEvento: b.estado || '', etd: b.etd || '', zarpe: b.fechaZarpe || '', etaNaviera: b.etaNaviera || '' })),
    cuentas: cuentas.map((c) => ({ concepto: c.concepto || c.bl || '', bl: c.bl || '', cliente: c.cliente || '', acreedor: c.acreedor || '', factura: c.factura || '',
      fecha: c.fecha || '', importe: Number(c.importe) || 0, pagado: c.pagado, saldo: c.saldo, moneda: c.moneda || 'USD' })),
  };

  // ---------- Texto legible ----------
  const out = [];
  out.push('# Om — estado para Claude', '', 'Generado: ' + fecha(iso.slice(0, 16)) + ' (UTC). Lo que Beatriz ha metido o actualizado en Om. Solo lectura.', '');

  out.push('## Contenedores (pasos en puerto)', '');
  const porBL = new Map();
  for (const c of json.contenedores) { if (!porBL.has(c.bl)) porBL.set(c.bl, []); porBL.get(c.bl).push(c); }
  if (!porBL.size) out.push('(ninguno)', '');
  for (const [bl, cs] of porBL) {
    const x = json.bls.find((b) => b.bl === bl);
    out.push(PLECA);
    out.push(lineas([['BL', bl], ['Cliente', x && x.cliente], ['Buque', x && x.buque], ['Viaje', x && x.viaje]]));
    for (const c of cs) {
      out.push(lineas([['Contenedor', c.contenedor], ['Descarga', fecha(c.descarga)], ['Transferencia', fecha(c.transferencia)], ['Salida', fecha(c.salida)], ['Entrada', fecha(c.entrada)],
        ['Parte de las 4', c.parte ? c.parte.punto + ' · ' + (PUNTOS[c.parte.punto] || '') + (c.parte.nota ? ' — ' + c.parte.nota : '') : ''], ['Nota', c.nota]]));
    }
  }
  if (porBL.size) out.push(PLECA, '');

  out.push('## Buques / viajes (calendario)', '');
  if (!json.viajes.length) out.push('(ninguno)', '');
  for (const v of json.viajes) {
    out.push(PLECA, lineas([['Buque', v.buque], ['Viaje', v.viaje], ['Estado portal', v.estadoPortal], ['ETA Mariel', fecha(v.etaPortal)], ['Arribo', fecha(v.arribo)],
      ['Manifiesto', v.manifiesto], ['ETD', fecha(v.etd)], ['Zarpe', fecha(v.zarpe)], ['ETA naviera', fecha(v.etaNaviera)], ['Situación', v.sinCarga ? 'Ya no trae carga (quitado del calendario)' : '']]));
  }
  if (json.viajes.length) out.push(PLECA, '');

  out.push('## Bookings en seguimiento', '');
  if (!json.bookings.length) out.push('(ninguno)', '');
  for (const b of json.bookings) {
    out.push(PLECA, lineas([['Booking', b.booking], ['BL', b.bl], ['Cliente', b.cliente], ['Naviera', b.naviera], ['Producto', b.producto], ['Buque', b.buque], ['Viaje', b.viaje],
      ['Último evento', b.ultimoEvento], ['ETD', fecha(b.etd)], ['Zarpe', fecha(b.zarpe)], ['ETA naviera', fecha(b.etaNaviera)]]));
  }
  if (json.bookings.length) out.push(PLECA, '');

  out.push('## BL guardados', '');
  if (!json.bls.length) out.push('(ninguno)', '');
  for (const b of json.bls) {
    out.push(PLECA, lineas([['BL', b.bl], ['Cliente', b.cliente], ['Naviera', b.naviera], ['Buque', b.buque], ['Viaje', b.viaje], ['Buque según el BL', b.buqueDelBL],
      ['Booking', b.booking], ['Contenedor(es)', b.contenedores], ['Bultos', b.bultos], ['Descripción', b.descripcion], ['Peso bruto', b.pesoBruto], ['Peso neto', b.pesoNeto],
      ['CIF', b.cif ? dinero(b.cif.valor, b.cif.moneda) : ''], ['Factura(s)', b.facturas.join(' + ')], ['Set final', fecha(b.fechaSet)], ['Contrato', b.contrato], ['Expediente', b.expediente]]));
  }
  if (json.bls.length) out.push(PLECA, '');

  out.push('## Cuentas por pagar (pendientes)', '');
  const pend = json.cuentas.filter((c) => c.saldo > 0.005);
  if (!pend.length) out.push('(nada pendiente)', '');
  for (const c of pend) {
    out.push(PLECA, lineas([['Concepto', c.concepto], ['Cliente', c.cliente], ['Acreedor', c.acreedor], ['Factura', c.factura], ['Fecha', fecha(c.fecha)],
      ['Importe', dinero(c.importe, c.moneda)], ['Pagado', dinero(c.pagado, c.moneda)], ['Saldo', dinero(c.saldo, c.moneda)]]));
  }
  if (pend.length) out.push(PLECA, '');
  const tot = {};
  for (const c of pend) tot[c.moneda] = r2((tot[c.moneda] || 0) + c.saldo);
  if (pend.length) out.push('Total pendiente: ' + Object.entries(tot).map(([m, v]) => dinero(v, m)).join(' · '), '');

  return { md: out.join('\n'), json };
}

module.exports = { generar, saldos };
