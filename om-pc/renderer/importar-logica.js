/* Om — importar lo ya hecho desde un "paquete" que prepara Claude a partir de los artefactos de Beatriz.
 * Formato: JSON con "formato": "om-paquete-1". Se fusiona sin pisar lo que ya hay en la app:
 * los BL existentes solo rellenan campos vacíos; nada se duplica.
 * Funciona en el navegador (window.OmImportar) y en Node (pruebas).
 */
(function (root) {
  'use strict';

  const FORMATO = 'om-paquete-1';
  const up = (s) => String(s == null ? '' : s).trim().toUpperCase();
  const txt = (s) => (s == null ? '' : String(s).trim());
  const num = (v) => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    const s = String(v == null ? '' : v).replace(/[^\d.,-]/g, '');
    if (!s) return null;
    const ult = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    let n = s;
    if (s.includes('.') && s.includes(',')) n = s.slice(0, ult).replace(/[.,]/g, '') + '.' + s.slice(ult + 1);
    else if (ult >= 0 && s.length - ult - 1 === 3) n = s.replace(/[.,]/g, '');
    else n = s.replace(',', '.');
    const x = parseFloat(n);
    return Number.isFinite(x) ? x : null;
  };
  const moneda = (m) => (/CUP|M\.?N\.?(?![A-Z])|PESOS?\s+CUBANOS?/i.test(String(m || '')) ? 'CUP' : /EUR|€/i.test(String(m || '')) ? 'EUR' : 'USD');
  // Fechas: "2026-11-25T20:30", "2026-11-25", "25/11/2026 20:30" → "AAAA-MM-DDTHH:MM" (o "AAAA-MM-DD" si es solo día).
  function fecha(v, soloDia) {
    const t = txt(v);
    if (!t || /^(—|-|no consta|null)$/i.test(t)) return '';
    let m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{1,2}):(\d{2}))?/);
    let r = m ? [m[1], m[2], m[3], m[4], m[5]] : null;
    if (!r) { m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/); if (m) r = [m[3], m[2].padStart(2, '0'), m[1].padStart(2, '0'), m[4], m[5]]; }
    if (!r) return '';
    const dia = r[0] + '-' + r[1] + '-' + r[2];
    return soloDia ? dia : dia + 'T' + String(r[3] || '00').padStart(2, '0') + ':' + (r[4] || '00');
  }

  // Quita ```json … ``` y texto alrededor; devuelve el objeto o lanza un error claro.
  function leer(texto) {
    let t = String(texto || '').trim();
    const cerca = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (cerca) t = cerca[1].trim();
    const ini = t.indexOf('{');
    const fin = t.lastIndexOf('}');
    if (ini < 0 || fin < ini) throw new Error('No encuentro el paquete: debe ser un bloque JSON que empiece por { y termine por }.');
    let p;
    try { p = JSON.parse(t.slice(ini, fin + 1)); } catch (e) { throw new Error('El paquete no es un JSON válido (' + e.message + '). Pídele a Claude que lo revise.'); }
    if (p.formato !== FORMATO) throw new Error('El paquete no es del formato de Om («' + FORMATO + '»).');
    if (/AAAA-MM-DD/.test(String(p.generado || ''))) throw new Error('Eso es la plantilla de la instrucción, no el paquete de Claude. Pega lo que te devuelva Claude.');
    return p;
  }

  const CAMPOS_BL = ['naviera', 'buque', 'viaje', 'embarcador', 'consignatario', 'notificar', 'puertoCarga', 'puertoDescarga', 'lugarEntrega',
    'contenedores', 'precintos', 'bultos', 'descripcion', 'pesoBruto', 'pesoNeto', 'volumen', 'flete', 'fechaEmbarque', 'emision', 'booking'];

  // Calcula qué se añade y qué se completa, sin tocar los datos. Devuelve el resultado listo para guardar.
  // opciones.reemplazar: corrige una carga anterior. Quita lo que vino de paquetes de Claude
  // (importado) y no se tocó en la app, y carga el paquete nuevo como si fuera el primero.
  function planificar(actual, paquete, ahoraMs, opciones) {
    const ya = ahoraMs || Date.now();
    const reemplazar = !!(opciones && opciones.reemplazar);
    const d = {
      extractos: (actual.extractos || []).map((x) => ({ ...x, datos: { ...x.datos } })),
      bookings: (actual.bookings || []).map((b) => ({ ...b })),
      deudas: [...(actual.deudas || [])],
      pagos: [...(actual.pagos || [])],
      contenedores: (actual.contenedores || []).map((c) => ({ ...c, pasos: { ...(c.pasos || {}) }, cambios: [...(c.cambios || [])] })),
      clientes: [...(actual.clientes || [])],
    };
    const r = { quitados: null, bls: { nuevos: 0, completados: 0 }, bookings: { nuevos: 0, completados: 0 }, deudas: { nuevas: 0, repetidas: 0 }, pagos: { nuevos: 0, repetidos: 0 }, contenedores: { nuevos: 0, completados: 0 }, avisos: [] };
    let sec = 0;
    const id = (pre) => pre + '-IMP-' + ya.toString(36) + '-' + (sec++).toString(36);

    if (reemplazar) {
      const q = { bls: 0, deudas: 0, pagos: 0, bookings: 0 };
      // Cuentas con pagos aplicados (por id de deuda): esas no se quitan.
      const conPago = new Set();
      // Solo protegen los pagos registrados en la app; los de la carga anterior se van con ella.
      for (const p of d.pagos) if (!p.importado) for (const a of p.aplicaciones || []) { if (a.deuda) conPago.add(a.deuda); if (a.bl) conPago.add('BL:' + up(a.bl)); }
      const blsPaquete = new Set((paquete.bls || []).map((b) => up(b.bl)).filter(Boolean));
      d.extractos = d.extractos.filter((x) => {
        if (!x.importado || x.conSet || x.expediente) return true;
        const bl = up(x.datos.bl);
        if (blsPaquete.has(bl)) {
          // Sigue en el paquete: se rehace con sus datos (el cliente que pusiste se queda).
          x.datos = { bl };
          if (!(x.cif && x.cif.manual)) x.cif = { valor: null, moneda: 'USD', pct: 6 };
          return true;
        }
        if (conPago.has('BL:' + bl)) { r.avisos.push('El BL ' + bl + ' ya no viene en el paquete pero tiene pagos: se queda.'); return true; }
        q.bls++;
        return false;
      });
      d.deudas = d.deudas.filter((x) => {
        if (!x.importado || x.editadoAMano) return true;
        if (conPago.has(x.id)) { r.avisos.push('La cuenta «' + (x.concepto || x.bl) + '» tiene pagos: se queda como estaba.'); return true; }
        q.deudas++;
        return false;
      });
      d.pagos = d.pagos.filter((x) => { if (x.importado) { q.pagos++; return false; } return true; });
      d.bookings = d.bookings.filter((x) => { if (x.importado) { q.bookings++; return false; } return true; });
      r.quitados = q;
    }

    // BL
    for (const b of paquete.bls || []) {
      const bl = up(b.bl);
      if (!bl) { r.avisos.push('Un BL sin número se ignoró.'); continue; }
      let x = d.extractos.find((e) => up(e.datos.bl) === bl);
      const datos = { bl };
      for (const k of CAMPOS_BL) if (txt(b[k])) datos[k] = k === 'booking' ? up(b[k]) : txt(b[k]);
      const cif = b.cif && num(b.cif.valor) ? { valor: num(b.cif.valor), moneda: moneda(b.cif.moneda), pct: num(b.cif.pct) != null ? num(b.cif.pct) : 6, fuente: txt(b.factura) } : null;
      if (!x) {
        x = { id: id('BL'), creado: ya, importado: true, cliente: txt(b.cliente), datos, notas: [], cif: cif || { valor: null, moneda: 'USD', pct: 6 } };
        if (b.expediente && (b.expediente.numero || b.expediente.nombre)) x.expediente = { numero: txt(b.expediente.numero), nombre: txt(b.expediente.nombre), ruta: txt(b.expediente.ruta) };
        d.extractos.push(x);
        r.bls.nuevos++;
      } else {
        let cambio = false;
        for (const [k, v] of Object.entries(datos)) if (!txt(x.datos[k]) && v) { x.datos[k] = v; cambio = true; }
        if (!txt(x.cliente) && txt(b.cliente)) { x.cliente = txt(b.cliente); cambio = true; }
        if (cif && !(x.cif && x.cif.valor)) { x.cif = cif; cambio = true; }
        if (cambio) { x.actualizado = ya; r.bls.completados++; }
      }
      // La factura del paquete (aunque no traiga CIF) queda como factura del BL.
      if (txt(b.factura) && !(x.facturas && x.facturas.length)) x.facturas = String(b.factura).split(/\s*\+\s*/).filter(Boolean).map((numero) => ({ numero: numero.trim(), fecha: '', total: null }));
      if (txt(b.cliente) && !d.clientes.includes(txt(b.cliente))) d.clientes.push(txt(b.cliente));
    }

    // Bookings
    for (const b of paquete.bookings || []) {
      const numero = up(b.numero);
      const blSolo = up(b.bl);
      if (!numero && !blSolo) continue;
      // Sin booking: la entrada se identifica por su BL (solo se evita repetirla).
      // Mismo booking aunque esté escrito distinto ("MIA 9315687 A" = "MIA9315687A").
      const nb = (s) => up(s).replace(/[^A-Z0-9]/g, '');
      const x = d.bookings.find((y) => (numero ? nb(y.numero) === nb(numero) : !y.numero && up(y.bl) === blSolo));
      const campos = { naviera: up(b.naviera), cliente: txt(b.cliente), producto: txt(b.producto), buque: up(b.buque), viaje: up(b.viaje), bl: up(b.bl), estado: txt(b.estado) };
      if (!x) { d.bookings.push({ numero, ...campos, creado: ya, cambios: [], importado: true }); r.bookings.nuevos++; continue; }
      let cambio = false;
      for (const [k, v] of Object.entries(campos)) if (!txt(x[k]) && v) { x[k] = v; cambio = true; }
      if (cambio) r.bookings.completados++;
    }

    // Deudas: cada factura con su importe total, su moneda y lo que ya se pagó de ella.
    // Lo pagado entra como un pago de la carga inicial aplicado a esa factura (sin % de nada).
    for (const e of paquete.deudas || []) {
      const tipo = e.tipo === 'otra' ? 'otra' : 'bl';
      const importe = num(e.importe);
      if (!(importe > 0)) { r.avisos.push('Factura sin importe válido ignorada (' + (e.bl || e.concepto || '?') + (e.factura ? ' · ' + e.factura : '') + ').'); continue; }
      if (tipo === 'bl' && !up(e.bl)) { r.avisos.push('Factura de BL sin número de BL ignorada.'); continue; }
      const mon = moneda(e.moneda);
      const pagadaEntera = /^PAGAD[AO]$/i.test(txt(e.estado));
      let pagado = num(e.pagado);
      if (pagado == null) pagado = pagadaEntera ? importe : 0;
      if (pagado > importe + 0.005) { r.avisos.push('Factura ' + (e.factura || e.bl || e.concepto) + ': lo pagado supera el importe; se deja pagada entera.'); pagado = importe; }
      const igual = (x) => x.tipo === tipo && x.moneda === mon && Math.abs(Number(x.importe) - importe) < 0.005 && up(x.factura) === up(e.factura) &&
        (tipo === 'bl' ? up(x.bl) === up(e.bl) : up(x.concepto) === up(e.concepto));
      if (d.deudas.some(igual)) { r.deudas.repetidas++; continue; }
      const f = fecha(e.fecha, true);
      const deuda = {
        id: id('DEUDA'), tipo, importe, moneda: mon, creado: f ? new Date(f + 'T12:00').getTime() : ya, importado: true,
        factura: txt(e.factura), fecha: f, concepto: txt(e.concepto), cliente: txt(e.cliente),
        ...(tipo === 'bl' ? { bl: up(e.bl) } : { acreedor: txt(e.acreedor), concepto: txt(e.concepto) || 'Cuenta por pagar' }),
      };
      d.deudas.push(deuda);
      r.deudas.nuevas++;
      if (pagado > 0.005) {
        const nombre = (tipo === 'bl' ? deuda.bl : deuda.concepto) + (deuda.factura ? ' · Fac. ' + deuda.factura : '');
        d.pagos.push({
          id: id('PAGO'), creado: ya, fecha: fecha(e.fechaPago, true) || f, importe: Math.round(pagado * 100) / 100, moneda: mon,
          referencia: txt(e.referenciaPago) || 'Carga inicial', importado: true, comprobante: null,
          aplicaciones: [{ deuda: deuda.id, nombre, ...(deuda.bl ? { bl: deuda.bl } : {}), importe: Math.round(pagado * 100) / 100 }], sobrante: 0,
        });
        r.pagos.nuevos++;
      }
      if (txt(e.cliente) && !d.clientes.includes(txt(e.cliente))) d.clientes.push(txt(e.cliente));
    }

    // Pagos. Repetido = misma referencia (o misma fecha + importe sin referencia).
    for (const p of paquete.pagos || []) {
      const importe = num(p.importe);
      if (!importe || importe <= 0) { r.avisos.push('Pago sin importe válido ignorado.'); continue; }
      const mon = moneda(p.moneda);
      const f = fecha(p.fecha, true);
      const ref = txt(p.referencia);
      const repetido = d.pagos.some((x) => (ref && up(x.referencia) === up(ref)) || (!ref && x.fecha === f && Math.abs(x.importe - importe) < 0.005));
      if (repetido) { r.pagos.repetidos++; continue; }
      // Aplicaciones: a BL (por número) o a otra cuenta (por concepto).
      const aplicaciones = [];
      for (const a of p.aplicaciones || []) {
        const imp = num(a.importe);
        if (!imp) continue;
        const deuda = a.bl
          ? d.deudas.find((x) => x.tipo === 'bl' && up(x.bl) === up(a.bl) && x.moneda === mon && (!a.factura || up(x.factura) === up(a.factura)))
          : d.deudas.find((x) => x.tipo === 'otra' && up(x.concepto) === up(a.concepto));
        if (deuda) aplicaciones.push({ deuda: deuda.id, nombre: deuda.bl || deuda.concepto, ...(deuda.bl ? { bl: deuda.bl } : {}), importe: imp });
        else r.avisos.push('Pago ' + (ref || f) + ': no encuentro la cuenta «' + txt(a.bl || a.concepto) + '» en ' + mon + '; esa parte queda sin aplicar.');
      }
      const aplicado = aplicaciones.reduce((t, a) => t + a.importe, 0);
      d.pagos.push({
        id: id('PAGO'), creado: ya, fecha: f, importe, moneda: mon, referencia: ref, importado: true,
        comprobante: null, aplicaciones, sobrante: Math.max(Math.round((importe - aplicado) * 100) / 100, 0),
      });
      r.pagos.nuevos++;
    }

    // Contenedores y sus pasos (llegada del BL, patio, liberación, extracción, devolución).
    const PASOS = ['bl', 'patio', 'liberacion', 'extraccion', 'devolucion'];
    for (const c of paquete.contenedores || []) {
      const bl = up(c.bl);
      const codigo = up(c.codigo).replace(/[\s-]/g, '');
      if (!bl || !/^[A-Z]{4}\d{7}$/.test(codigo)) { r.avisos.push('Contenedor ignorado (BL o código no válido): ' + (c.codigo || '?') + '.'); continue; }
      let x = d.contenedores.find((y) => y.bl === bl && y.codigo === codigo);
      const pasos = {};
      for (const k of PASOS) { const f = fecha((c.pasos || {})[k]); if (f) pasos[k] = f; }
      if (!x) {
        d.contenedores.push({ id: id('CT'), bl, codigo, tipo: up(c.tipo), pasos, nota: '', creado: ya, actualizado: ya, importado: true,
          ...(txt(c.clienteCarga) ? { clienteCarga: txt(c.clienteCarga) } : {}), ...(txt(c.clienteEquipo) ? { clienteEquipo: txt(c.clienteEquipo) } : {}),
          cambios: [{ cuando: new Date(ya).toISOString(), paso: 'alta', antes: '', despues: 'Importado del paquete de Claude' }] });
        r.contenedores.nuevos++;
        continue;
      }
      let cambio = false;
      for (const [k, v] of Object.entries(pasos)) {
        if (x.pasos[k]) continue;
        x.pasos[k] = v; cambio = true;
        x.cambios.push({ cuando: new Date(ya).toISOString(), paso: k, antes: '', despues: v, nota: 'importado' });
      }
      if (cambio) { x.actualizado = ya; r.contenedores.completados++; }
    }

    d.clientes.sort((a, b) => a.localeCompare(b, 'es'));
    return { datos: d, resumen: r };
  }

  function resumenTexto(r) {
    const l = [];
    if (r.quitados) l.push('Se quita la carga anterior: ' + r.quitados.bls + ' BL, ' + r.quitados.deudas + ' deudas, ' + r.quitados.pagos + ' pagos, ' + r.quitados.bookings + ' bookings (lo que hiciste en la app se queda).', '');
    l.push('BL: ' + r.bls.nuevos + ' nuevos, ' + r.bls.completados + ' completados');
    l.push('Bookings: ' + r.bookings.nuevos + ' nuevos, ' + r.bookings.completados + ' completados');
    l.push('Deudas: ' + r.deudas.nuevas + ' nuevas' + (r.deudas.repetidas ? ', ' + r.deudas.repetidas + ' ya estaban' : ''));
    l.push('Pagos: ' + r.pagos.nuevos + ' nuevos' + (r.pagos.repetidos ? ', ' + r.pagos.repetidos + ' ya estaban' : ''));
    l.push('Contenedores: ' + r.contenedores.nuevos + ' nuevos, ' + r.contenedores.completados + ' completados');
    return l.join('\n') + (r.avisos.length ? '\n\nAvisos:\n- ' + r.avisos.join('\n- ') : '');
  }

  // Instrucción para Claude: SOLO el seguimiento de bookings y BL (lo que alimenta el calendario).
  // Cuentas, pagos, CIF y fechas de contenedores los mete Beatriz directamente en la app.
  function instruccion() {
    return [
      'Claude, necesito un PAQUETE DE CARGA para mi app Om con el SEGUIMIENTO DE BOOKINGS Y BL',
      '(lo que tenemos en el artefacto «Seguimiento de bookings y BL»). Es solo para el calendario de buques:',
      'no incluyas cuentas, pagos, CIF ni nada más.',
      '',
      'REGLAS:',
      '1. "bls": un elemento por cada BL que esté en el seguimiento, con su buque, viaje, naviera, booking, cliente y contenedores.',
      '2. "bookings": solo los bookings en seguimiento que todavía NO tienen BL.',
      '3. No inventes nada: si un dato no consta, omítelo o déjalo "".',
      '4. Devuelve SOLO el bloque JSON, completo y válido (o guárdalo como archivo .json), y al final dime en una línea',
      '   cuántos BL y bookings incluiste y qué no pudiste confirmar.',
      '',
      'ESTRUCTURA EXACTA (valores de ejemplo; sustitúyelos por los reales):',
      '{',
      '  "formato": "om-paquete-1",',
      '  "generado": "AAAA-MM-DD HH:MM",',
      '  "bls": [',
      '    { "bl": "CWPS26282607", "buque": "QUETZAL", "viaje": "CUB6129", "naviera": "CROWLEY",',
      '      "booking": "CAT40287311", "cliente": "Cogru", "contenedores": "XXXU9920023 (40RH)" }',
      '  ],',
      '  "bookings": [',
      '    { "numero": "10012389", "naviera": "PUERTO RIO", "cliente": "Lazaro Enterprises", "producto": "Mixto jugos", "buque": "", "viaje": "" }',
      '  ]',
      '}',
      '',
      'El estado y las fechas de cada buque (portal del Mariel, ETD, zarpe, ETA) NO van aquí: siguen yendo en el bloque',
      '<pre id="parte-om" hidden> del artefacto, que la app lee con «Actualizar».',
    ].join('\n');
  }

  // Carga inicial de lo ya hecho (una sola vez): BL con CIF, deudas pendientes y contenedores.
  function instruccionCargaInicial() {
    return [
      'Claude, necesito un PAQUETE DE CARGA para mi app de escritorio Om, con todo lo que ya tenemos en mis artefactos.',
      'Om lo importa de una vez para no empezar de cero.',
      '',
      'FUENTES (usa solo lo que conste en ellas):',
      '- «Seguimiento de bookings y BL»: BL, buque, viaje, naviera, booking, contenedores, cliente, expediente.',
      '- El artefacto de cuentas/deudas: las facturas por pagar, separadas por moneda, las ya pagadas y las pendientes.',
      '- «Control por contratos» y «Estado de importaciones»: para completar cliente y factura si faltan.',
      '- Fechas de contenedores (patio, liberación, extracción, devolución) si constan en el seguimiento.',
      '',
      'REGLAS:',
      '1. No inventes nada. Si un dato no consta, omite el campo o déjalo "".',
      '2. "bls": un elemento por cada BL que tengamos (en curso o ya terminado).',
      '3. "deudas": UNA por cada factura, tal como está en el artefacto (pagadas y pendientes), en SU moneda ("USD" o "CUP"):',
      '   "importe" = total de la factura; "pagado" = lo que ya se pagó de ella (igual al importe si está pagada, 0 si está pendiente).',
      '   No calcules ningún porcentaje: copia los importes tal cual. Facturas de un BL: tipo "bl" con su "bl";',
      '   las que no son de un BL (almacenaje, fletes, etc.): tipo "otra" con "concepto" y "acreedor".',
      '4. "pagos": déjalo vacío []. Lo pagado va dentro de cada factura ("pagado"); los pagos nuevos los registro en la app.',
      '5. "bookings": solo los que siguen en seguimiento SIN BL todavía.',
      '6. Fechas en dd/mm/aaaa (y hh:mm si consta). Importes como números, sin símbolo ni separador de miles (ej.: 1627.81). Moneda: "USD" o "CUP" según la factura; nunca las mezcles ni conviertas.',
      '7. Devuelve SOLO el bloque JSON, completo y válido (o guárdalo como archivo .json), y al final dime en 2 o 3 líneas',
      '   cuántos BL, deudas, bookings y contenedores incluiste y qué datos no pudiste confirmar.',
      '',
      'ESTRUCTURA EXACTA (los valores son de ejemplo; sustitúyelos por los reales):',
      '{',
      '  "formato": "om-paquete-1",',
      '  "generado": "AAAA-MM-DD HH:MM",',
      '  "bls": [',
      '    { "bl": "CWPS26282607", "cliente": "Cogru", "naviera": "CROWLEY", "buque": "QUETZAL", "viaje": "CUB6129",',
      '      "booking": "CAT40287311", "embarcador": "", "consignatario": "", "puertoCarga": "", "puertoDescarga": "MARIEL",',
      '      "contenedores": "XXXU9920023 (40RH)", "bultos": "1450 CASES", "descripcion": "CHICKEN DRUMSTICK", "pesoBruto": "29108.36 KG",',
      '      "factura": "100629",',
      '      "expediente": { "numero": "0163", "nombre": "" } }',
      '  ],',
      '  "deudas": [',
      '    { "tipo": "bl", "bl": "CWPS26282607", "factura": "F-1021", "fecha": "10/11/2026", "importe": 1627.81, "pagado": 0, "moneda": "USD", "cliente": "Cogru" },',
      '    { "tipo": "bl", "bl": "CWPS26273709", "factura": "F-0988", "fecha": "02/11/2026", "importe": 98500, "pagado": 98500, "moneda": "CUP" },',
      '    { "tipo": "bl", "bl": "SMLU9315687A", "factura": "F-1030", "importe": 2000, "pagado": 500, "moneda": "USD" },',
      '    { "tipo": "otra", "concepto": "Almacenaje", "acreedor": "Terminal Mariel", "factura": "T-77", "fecha": "18/11/2026", "importe": 420, "pagado": 0, "moneda": "USD" }',
      '  ],',
      '  "pagos": [],',
      '  "bookings": [',
      '    { "numero": "10012389", "naviera": "PUERTO RIO", "cliente": "Lazaro Enterprises", "producto": "Mixto jugos", "buque": "", "viaje": "" }',
      '  ],',
      '  "contenedores": [',
      '    { "bl": "SMLU9269407A", "codigo": "SMLU4638691", "tipo": "40HC",',
      '      "pasos": { "patio": "20/11/2026 08:00", "liberacion": "", "extraccion": "", "devolucion": "21/11/2026 19:38" } }',
      '  ]',
      '}',
    ].join('\n');
  }

  // ¿Es un JSON de seguimiento? Acepta el formato de Om y, por tolerancia, un JSON con bls/bookings/viajes sin "formato".
  function paqueteDeTexto(texto) {
    let t = String(texto || '').trim();
    const cerca = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (cerca) t = cerca[1].trim();
    const ini = t.indexOf('{');
    const fin = t.lastIndexOf('}');
    if (ini < 0 || fin < ini) return null;
    let o;
    try { o = JSON.parse(t.slice(ini, fin + 1)); } catch { return null; }
    if (!o || typeof o !== 'object') return null;
    const tieneListas = ['bls', 'bookings', 'viajes', 'buques'].some((k) => Array.isArray(o[k])) || typeof o.parte === 'string';
    if (o.formato !== FORMATO && !tieneListas) return null;
    if (!o.formato) o.formato = FORMATO;
    if (Array.isArray(o.buques) && !o.viajes) o.viajes = o.buques;
    return o;
  }

  // Convierte los estados y fechas que traiga el JSON al parte por plecas (para aplicar las reglas del calendario).
  function jsonAParte(p) {
    const pleca = '━━━━━━━━━━━━━━━━━━━━';
    const val = (o, ...ks) => { for (const k of ks) if (o && o[k] != null && String(o[k]).trim() !== '') return Array.isArray(o[k]) ? o[k].join('; ') : String(o[k]).trim(); return ''; };
    const conFechas = (o) => !!val(o, 'estadoPortal', 'estado_portal', 'fechaEstado', 'fechaEstadoPortal', 'fecha_estado', 'manifiesto', 'etd', 'zarpe', 'fechaZarpe', 'etaNaviera', 'eta_naviera', 'eta', 'ultimoEvento', 'estado');
    const bloques = [];
    const viajes = [...(p.viajes || []), ...(p.bls || []).filter(conFechas)];
    const vistos = new Set();
    for (const v of viajes) {
      const buque = val(v, 'buque', 'vessel');
      if (!buque || !conFechas(v)) continue;
      const clave = up(buque) + '/' + up(val(v, 'viaje', 'voyage'));
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      bloques.push([
        'Buque: ' + buque, 'Viaje: ' + val(v, 'viaje', 'voyage'),
        'Estado portal: ' + val(v, 'estadoPortal', 'estado_portal', 'estado'),
        'Fecha estado: ' + val(v, 'fechaEstado', 'fechaEstadoPortal', 'fecha_estado', 'etaPortal'),
        'Manifiesto: ' + val(v, 'manifiesto'), 'ETD: ' + val(v, 'etd'), 'Zarpe: ' + val(v, 'zarpe', 'fechaZarpe'),
        'ETA naviera: ' + val(v, 'etaNaviera', 'eta_naviera', 'eta'), 'Fuente: ' + val(v, 'fuente', 'fuentes'),
      ].filter((l) => !/:\s*$/.test(l)).join('\n'));
    }
    for (const b of p.bookings || []) {
      if (!(val(b, 'numero') || val(b, 'bl')) || !(val(b, 'buque') || conFechas(b))) continue;
      bloques.push([
        val(b, 'numero') ? 'Booking: ' + val(b, 'numero') : 'BL: ' + val(b, 'bl'), 'Buque: ' + val(b, 'buque'), 'Viaje: ' + val(b, 'viaje'),
        'Último evento: ' + val(b, 'ultimoEvento', 'estado'), 'ETD: ' + val(b, 'etd'), 'Zarpe: ' + val(b, 'zarpe', 'fechaZarpe'),
        'ETA naviera: ' + val(b, 'etaNaviera', 'eta_naviera', 'eta'), 'Fuente: ' + val(b, 'fuente', 'fuentes'),
      ].filter((l) => !/:\s*$/.test(l)).join('\n'));
    }
    for (const c of p.contenedores || []) {
      const ps = c.pasos || {};
      const l = ['Contenedor: ' + val(c, 'codigo', 'contenedor'), 'BL: ' + val(c, 'bl'),
        'Descarga: ' + (val(c, 'descarga', 'patio') || val(ps, 'patio')),
        'Transferencia: ' + (val(c, 'transferencia', 'liberacion') || val(ps, 'liberacion')), 'Salida: ' + (val(c, 'salida', 'extraccion') || val(ps, 'extraccion')),
        'Entrada: ' + (val(c, 'entrada', 'devolucion') || val(ps, 'devolucion'))].filter((x) => !/:\s*$/.test(x));
      if (/^Contenedor:/.test(l[0]) && l.some((x) => /^(Descarga|Transferencia|Salida|Entrada):/.test(x))) bloques.push(l.join('\n'));
    }
    const texto = bloques.map((b) => pleca + '\n' + b).join('\n') + (bloques.length ? '\n' + pleca : '');
    return (typeof p.parte === 'string' ? p.parte + '\n' : '') + texto;
  }

  const api = { paqueteDeTexto, jsonAParte, FORMATO, leer, planificar, resumenTexto, instruccion, instruccionCargaInicial, fecha };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OmImportar = api;
})(typeof window !== 'undefined' ? window : globalThis);
