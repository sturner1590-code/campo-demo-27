// =====================================================================
// Análisis: ponderación (raking por sexo, edad y región), frecuencias,
// cruces, NSE y exportación a Excel.
// =====================================================================
import { diccionario, etiqueta } from './cuestionario.js';
import { REGIONES, nombrePersonaje } from './catalogos.js';
import { grupoEdad } from './remote.js';

export const DIC = diccionario();

// Variables derivadas que se pueden usar en cruces
export const DERIVADAS = [
  { key: 'sexo', texto: 'Sexo', opciones: [{ v: 'H', t: 'Hombre' }, { v: 'M', t: 'Mujer' }] },
  { key: 'grupo_edad', texto: 'Grupo de edad', opciones: ['18-29', '30-44', '45-59', '60+'].map((v) => ({ v, t: v })) },
  { key: 'region', texto: 'Región', opciones: Object.entries(REGIONES).map(([v, t]) => ({ v, t })) },
  { key: 'nse', texto: 'Nivel socioeconómico (AMAI)', opciones: ['A/B', 'C+', 'C', 'C-', 'D+', 'D', 'E'].map((v) => ({ v, t: v })) },
];

// Valores por defecto de ponderación: REEMPLAZAR con la lista nominal del INE
export const PONDERACION_DEFECTO = {
  _nota: 'Valores aproximados de trabajo. Sustituir por la distribución de la lista nominal INE de Nuevo León.',
  sexo: { H: 49.4, M: 50.6 },
  grupo_edad: { '18-29': 26, '30-44': 31, '45-59': 25, '60+': 18 },
  region: { amm: 86, periferia: 7, norte: 2, sur: 5 },
};

// Tabla de puntos AMAI: no se incluye porque es material de la AMAI.
// Formato esperado (capturar desde el documento oficial vigente):
// { NSE_esc: {sin:0, preescolar:0, ...}, NSE_banos: {"0":0,"1":..,"2":..},
//   NSE_autos: {...}, NSE_internet: {no:0, si:..}, NSE_trabajan: {...}, NSE_cuartos: {...},
//   cortes: [{nivel:"A/B", min: 000}, {nivel:"C+", min:...}, ..., {nivel:"E", min:0}] }
export const NSE_PLANTILLA = {
  NSE_esc: { sin: null, preescolar: null, prim_inc: null, prim: null, sec_inc: null, sec: null, prepa_inc: null, prepa: null, lic_inc: null, lic: null, posgrado: null },
  NSE_banos: { 0: null, 1: null, 2: null }, NSE_autos: { 0: null, 1: null, 2: null }, NSE_internet: { no: null, si: null },
  NSE_trabajan: { 0: null, 1: null, 2: null, 3: null, 4: null }, NSE_cuartos: { 0: null, 1: null, 2: null, 3: null, 4: null },
  cortes: [{ nivel: 'A/B', min: null }, { nivel: 'C+', min: null }, { nivel: 'C', min: null }, { nivel: 'C-', min: null },
    { nivel: 'D+', min: null }, { nivel: 'D', min: null }, { nivel: 'E', min: 0 }],
};

export function calcularNSE(r, tabla) {
  if (!tabla || !tabla.cortes || tabla.cortes.some((c) => c.min === null)) return null;
  let pts = 0;
  for (const k of ['NSE_esc', 'NSE_banos', 'NSE_autos', 'NSE_internet', 'NSE_trabajan', 'NSE_cuartos']) {
    const v = r[k]; if (v === undefined || v === 'ns') return null;
    const p = tabla[k] && tabla[k][v]; if (p === null || p === undefined) return null;
    pts += Number(p);
  }
  const c = [...tabla.cortes].sort((a, b) => b.min - a.min).find((x) => pts >= x.min);
  return c ? c.nivel : null;
}

/** Valor de una variable en un registro (respuestas, voto o derivada). */
export function valor(reg, key) {
  if (key === 'sexo') return reg.sexo;
  if (key === 'grupo_edad') return reg.edad ? grupoEdad(reg.edad) : undefined;
  if (key === 'region') return reg.region;
  if (key === 'nse') return reg._nse;
  if (/^D\d$/.test(key)) return reg.voto ? reg.voto[key] : undefined;
  return reg.respuestas ? reg.respuestas[key] : undefined;
}

/** Modo de levantamiento de un registro (los viejos no traen el campo: son de campo). */
export const modoDe = (r) => r.modo || 'campo';
/** Autollenado que no pasa los filtros de calidad (atención, tiempo mínimo, nombre ficticio). */
export const excluidaAuto = (r) => modoDe(r) === 'autollenado' && !!(r.calidad && r.calidad.excluir);

/**
 * Prepara registros: NSE y pesos. Solo completas, no anuladas y (en autollenado) que pasan
 * los filtros de calidad. Se pondera POR SEPARADO cada modo: nunca se mezclan campo y liga.
 */
export function preparar(encuestas, config, modo = null) {
  const tabla = config.nse_puntos;
  const validas = encuestas.filter((r) => r.estado === 'completa' && r.revision !== 'anulada' && !excluidaAuto(r)
    && (!modo || modoDe(r) === modo));
  validas.forEach((r) => { r._nse = calcularNSE(r.respuestas || {}, tabla); r._w = 1; });
  rake(validas, config.ponderacion || PONDERACION_DEFECTO);
  return validas;
}

/** Raking (ajuste proporcional iterativo) sobre las marginales disponibles. */
export function rake(rows, targets, iter = 30) {
  const dims = ['sexo', 'grupo_edad', 'region'].filter((d) => targets[d]);
  if (!rows.length) return;
  for (let it = 0; it < iter; it++) {
    for (const d of dims) {
      const t = targets[d]; const totT = Object.values(t).reduce((a, b) => a + Number(b), 0);
      const sumW = {}; let tot = 0;
      rows.forEach((r) => { const v = valor(r, d); if (t[v] === undefined) return; sumW[v] = (sumW[v] || 0) + r._w; tot += r._w; });
      rows.forEach((r) => {
        const v = valor(r, d); if (t[v] === undefined || !sumW[v]) return;
        r._w *= (Number(t[v]) / totT) * tot / sumW[v];
      });
    }
  }
  const media = rows.reduce((a, r) => a + r._w, 0) / rows.length;
  rows.forEach((r) => { r._w /= media; });
}

export function opcionesDe(key) {
  const d = DIC.find((x) => x.key === key) || DERIVADAS.find((x) => x.key === key);
  if (!d) return [];
  return d.opciones ? d.opciones : [];
}
export function textoDe(key) {
  const d = DIC.find((x) => x.key === key) || DERIVADAS.find((x) => x.key === key);
  return d ? d.texto : key;
}
export function etiquetaValor(key, v) {
  const op = opcionesDe(key).find((x) => x.v === String(v));
  if (op) return op.t;
  if (v === 'ns') return 'NS/NC';
  if (v === 'ninguna') return 'Ninguna';
  return String(v);
}

/** Frecuencias de una variable. */
export function frecuencias(rows, key, ponderado) {
  const cont = new Map(); let base = 0; let n = 0;
  rows.forEach((r) => {
    const v = valor(r, key);
    if (v === undefined || v === null || v === '') return;
    const w = ponderado ? r._w : 1;
    base += w; n++;
    (Array.isArray(v) ? v : [v]).forEach((x) => cont.set(String(x), (cont.get(String(x)) || 0) + w));
  });
  const orden = opcionesDe(key).map((o) => o.v);
  const filas = [...cont.entries()].map(([v, w]) => ({ v, t: etiquetaValor(key, v), w, pct: base ? (100 * w) / base : 0 }));
  filas.sort((a, b) => {
    const ia = orden.indexOf(a.v); const ib = orden.indexOf(b.v);
    if (ia === -1 && ib === -1) return b.w - a.w;
    if (ia === -1) return 1; if (ib === -1) return -1; return ia - ib;
  });
  return { filas, n, base };
}

/** Cruce: % por columna. */
export function cruce(rows, keyFila, keyCol, ponderado) {
  const cols = opcionesDe(keyCol).map((o) => o.v);
  const colTot = {}; const celdas = {}; const filasVals = new Set();
  rows.forEach((r) => {
    const c = valor(r, keyCol); const f = valor(r, keyFila);
    if (c === undefined || c === null || f === undefined || f === null || f === '') return;
    const w = ponderado ? r._w : 1;
    colTot[c] = (colTot[c] || 0) + w; colTot._tot = (colTot._tot || 0) + w;
    (Array.isArray(f) ? f : [f]).forEach((x) => {
      filasVals.add(String(x));
      celdas[`${x}|${c}`] = (celdas[`${x}|${c}`] || 0) + w;
      celdas[`${x}|_tot`] = (celdas[`${x}|_tot`] || 0) + w;
    });
  });
  const ordenF = opcionesDe(keyFila).map((o) => o.v);
  const filas = [...filasVals].sort((a, b) => {
    const ia = ordenF.indexOf(a); const ib = ordenF.indexOf(b);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });
  const colsUsadas = [...cols.filter((c) => colTot[c]), ...Object.keys(colTot).filter((c) => c !== '_tot' && !cols.includes(c))];
  return {
    cols: colsUsadas.map((c) => ({ v: c, t: etiquetaValor(keyCol, c), base: colTot[c] })),
    total: colTot._tot || 0,
    filas: filas.map((f) => ({ v: f, t: etiquetaValor(keyFila, f),
      celdas: colsUsadas.map((c) => (colTot[c] ? (100 * (celdas[`${f}|${c}`] || 0)) / colTot[c] : 0)),
      total: colTot._tot ? (100 * (celdas[`${f}|_tot`] || 0)) / colTot._tot : 0 })),
  };
}

/** Margen de error aproximado (95%) para una base n, con efecto de diseño. */
export const margen = (n, deff = 1.5) => (n ? 1.96 * Math.sqrt((0.25 * deff) / n) * 100 : null);

// ------------------------------------------------------------ exportación
const META_COLS = ['folio', 'modo', 'origen', 'excluida_calidad', 'estado', 'revision', 'encuestador', 'seccion', 'municipio', 'region', 'sexo', 'edad',
  'grupo_edad', 'nse', 'inicio', 'fin', 'duracion_min', 'lat', 'lng', 'gps_precision', 'peso',
  'seg_por_pregunta', 'pct_primera_opcion', 'pct_pantallas_rapidas', 'boleta_seg', 'verificacion'];

export function exportarExcel(encuestas, encuestadores, config, verVotos) {
  const XLSX = window.XLSX;
  const nombre = (id) => { if (!id || id === 'autollenado') return 'autollenado'; const e = encuestadores.find((x) => x.id === id); return e ? e.usuario : id; };
  // pesos calculados por separado en cada modo (campo y autollenado)
  const copia = encuestas.map((r) => ({ ...r }));
  const validas = [...preparar(copia, config, 'campo'), ...preparar(copia, config, 'autollenado')];
  const pesos = new Map(validas.map((r) => [r.id, r._w]));
  const vars = DIC.filter((d) => verVotos || !d.secreto).map((d) => d.key);
  const extra = ['F5_difiere', 'motivo', 'abandono_en', 'D_estado', 'D_seg', 'ATN', 'UBI', 'UBI_m'];

  const fila = (r, etiquetas) => {
    const o = {
      folio: r.folio, modo: modoDe(r), origen: r.origen || '', excluida_calidad: excluidaAuto(r) ? (r.calidad.motivos || []).join('; ') : '',
      estado: r.estado, revision: r.revision, encuestador: nombre(r.encuestador_id), seccion: r.seccion,
      municipio: r.municipio, region: r.region, sexo: r.sexo, edad: r.edad, grupo_edad: r.edad ? grupoEdad(r.edad) : '',
      nse: calcularNSE(r.respuestas || {}, config.nse_puntos) || '', inicio: r.inicio, fin: r.fin,
      duracion_min: r.duracion_seg ? +(r.duracion_seg / 60).toFixed(1) : '', lat: r.lat, lng: r.lng,
      gps_precision: r.gps_precision, peso: pesos.has(r.id) ? +pesos.get(r.id).toFixed(4) : '',
      seg_por_pregunta: r.calidad?.seg_por_pregunta ?? '', pct_primera_opcion: r.calidad?.pct_primera ?? '',
      pct_pantallas_rapidas: r.calidad?.pct_rapidas ?? '', boleta_seg: r.respuestas?.D_seg ?? '',
      verificacion: r.contacto ? (r.contacto.resultado || 'pendiente') : 'sin_telefono',
    };
    vars.forEach((k) => {
      const v = valor(r, k);
      o[k] = v === undefined ? '' : etiquetas ? etiqueta(DIC, k, v) : Array.isArray(v) ? v.join('|') : v;
    });
    extra.forEach((k) => { o[k] = r.respuestas ? (r.respuestas[k] ?? '') : ''; });
    o.rotacion_B = (r.rotaciones?.B || []).join('|');
    o.rotacion_frases = (r.rotaciones?.T3 || []).join('|');
    return o;
  };

  const wb = XLSX.utils.book_new();
  const ordenadas = [...encuestas].sort((a, b) => String(a.fin).localeCompare(String(b.fin)));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ordenadas.map((r) => fila(r, false)), { header: [...META_COLS, ...vars] }), 'datos_codigos');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ordenadas.map((r) => fila(r, true)), { header: [...META_COLS, ...vars] }), 'datos_etiquetas');

  const abiertas = [];
  ordenadas.forEach((r) => {
    const R = r.respuestas || {};
    Object.keys(R).filter((k) => k.endsWith('_otro') || ['T1', 'G3'].includes(k)).forEach((k) => {
      if (R[k] && !['ns', 'no'].includes(R[k])) abiertas.push({ folio: r.folio, pregunta: k, texto_pregunta: textoDe(k.replace('_otro', '')), respuesta: R[k] });
    });
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(abiertas.length ? abiertas : [{ folio: '', pregunta: '', respuesta: '' }]), 'abiertas');

  const dic = [
    ...META_COLS.map((k) => ({ variable: k, bloque: 'meta', pregunta: k, codigos: '' })),
    ...DIC.filter((d) => verVotos || !d.secreto).map((d) => ({ variable: d.key, bloque: d.bloque, pregunta: d.texto,
      codigos: (d.opciones || []).map((x) => `${x.v}=${x.t}`).join('; ') })),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dic), 'diccionario');

  const resumen = [{ concepto: 'Generado', valor: new Date().toLocaleString('es-MX') },
    { concepto: 'Registros totales', valor: encuestas.length },
    { concepto: 'Completas válidas', valor: validas.length },
    { concepto: 'Ponderación', valor: JSON.stringify(config.ponderacion || PONDERACION_DEFECTO) },
    { concepto: 'Incluye voto secreto', valor: verVotos ? 'Sí' : 'No (solo admin)' }];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumen), 'resumen');

  const f = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  XLSX.writeFile(wb, `encuesta_nl2027_${f}.xlsx`);
}

export { nombrePersonaje };
