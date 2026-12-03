// =====================================================================
// Asignación automática de sección electoral (sin conexión):
//  1) Por GPS: el punto cae dentro del polígono de la sección (INE).
//  2) Por colonia: catálogo colonia -> secciones del INE.
// Datos: data/secciones_nl.json y data/colonias_nl.json (scripts/construir_geo.py).
// =====================================================================
let _sec = null;   // [{ s: seccion, m: municipio, bb: [minX,minY,maxX,maxY], polys: [[ring,...],...] }]
let _col = null;   // { municipio: [[colonia, [secciones], [cps]], ...] }
let _cargando = null;

const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

function decodificarTopo(topo) {
  const { scale, translate } = topo.transform;
  const arcs = topo.arcs.map((arc) => {
    let x = 0; let y = 0;
    return arc.map(([dx, dy]) => { x += dx; y += dy; return [x * scale[0] + translate[0], y * scale[1] + translate[1]]; });
  });
  const anillo = (idxs) => {
    const pts = [];
    idxs.forEach((i, k) => {
      const a = i >= 0 ? arcs[i] : [...arcs[~i]].reverse();
      a.forEach((p, j) => { if (k > 0 && j === 0) return; pts.push(p); });
    });
    return pts;
  };
  const out = [];
  Object.entries(topo.objects).forEach(([mun, obj]) => {
    obj.geometries.forEach((g) => {
      if (!g.arcs) return;
      const polys = g.type === 'Polygon' ? [g.arcs.map(anillo)] : g.arcs.map((p) => p.map(anillo));
      let bb = [Infinity, Infinity, -Infinity, -Infinity];
      polys.forEach((p) => p[0].forEach(([x, y]) => { bb = [Math.min(bb[0], x), Math.min(bb[1], y), Math.max(bb[2], x), Math.max(bb[3], y)]; }));
      out.push({ s: Number(g.properties.seccion), m: mun, bb, polys });
    });
  });
  return out;
}

export function cargarGeo() {
  if (_sec && _col) return Promise.resolve(true);
  if (!_cargando) {
    _cargando = Promise.all([
      fetch('data/secciones_nl.json').then((r) => r.json()),
      fetch('data/colonias_nl.json').then((r) => r.json()),
    ]).then(([topo, col]) => { _sec = decodificarTopo(topo); _col = col; return true; })
      .catch((e) => { _cargando = null; console.warn('No se pudo cargar la cartografía', e); return false; });
  }
  return _cargando;
}

function dentro([x, y], ring) {
  let ok = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}

/** Sección que contiene el punto, o null. */
export function seccionPorPunto(lat, lng) {
  if (!_sec || lat == null || lng == null) return null;
  const p = [lng, lat];
  for (const s of _sec) {
    if (p[0] < s.bb[0] || p[0] > s.bb[2] || p[1] < s.bb[1] || p[1] > s.bb[3]) continue;
    for (const poly of s.polys) {
      if (dentro(p, poly[0]) && !poly.slice(1).some((h) => dentro(p, h))) return { seccion: s.s, municipio: s.m };
    }
  }
  return null;
}

export const municipioDeSeccion = (seccion) => (_sec ? (_sec.find((s) => s.s === Number(seccion)) || {}).m || null : null);
export const existeSeccion = (seccion) => !!(_sec && _sec.some((s) => s.s === Number(seccion)));

/** Colonias de un municipio: [{ nombre, secciones, cps }] */
export function coloniasDe(municipio) {
  if (!_col || !_col[municipio]) return [];
  return _col[municipio].map(([nombre, secciones, cps]) => ({ nombre, secciones, cps }));
}

/** Busca una colonia (tolerante a acentos y mayúsculas). */
export function buscarColonia(municipio, texto) {
  const t = norm(texto);
  if (!t) return null;
  return coloniasDe(municipio).find((c) => norm(c.nombre) === t) || null;
}

/** Colonias del municipio que caen en una sección (para sugerir al encuestador). */
export function coloniasDeSeccion(municipio, seccion) {
  return coloniasDe(municipio).filter((c) => c.secciones.includes(Number(seccion))).map((c) => c.nombre);
}

/**
 * Decide la sección de una entrevista.
 *  gps: {lat,lng,precision}; colonia: objeto de buscarColonia; punto: sección de la zona de trabajo.
 * Devuelve { seccion, origen, candidatas, gps_seccion, aviso }
 */
export function resolverSeccion({ gps, colonia, punto }) {
  const PREC_MAX = 250;
  const g = gps && gps.precision != null && gps.precision <= PREC_MAX ? seccionPorPunto(gps.lat, gps.lng) : null;
  const cands = colonia ? colonia.secciones : [];
  if (g) {
    const aviso = cands.length && !cands.includes(g.seccion)
      ? `El GPS indica la sección ${g.seccion}, pero la colonia está en ${cands.join(', ')}` : '';
    return { seccion: g.seccion, origen: 'gps', candidatas: cands, gps_seccion: g.seccion, aviso };
  }
  if (cands.length === 1) return { seccion: cands[0], origen: 'colonia', candidatas: cands, gps_seccion: null, aviso: '' };
  if (cands.length > 1) {
    if (cands.includes(Number(punto))) return { seccion: Number(punto), origen: 'colonia+zona', candidatas: cands, gps_seccion: null, aviso: '' };
    return { seccion: cands[0], origen: 'colonia_ambigua', candidatas: cands, gps_seccion: null,
      aviso: `Sin GPS y la colonia abarca ${cands.length} secciones (${cands.join(', ')}); se tomó la ${cands[0]}` };
  }
  return { seccion: punto ? Number(punto) : null, origen: punto ? 'zona' : 'pendiente', candidatas: [], gps_seccion: null,
    aviso: 'Colonia no encontrada en el catálogo del INE; se usó la sección de la zona de trabajo' };
}
