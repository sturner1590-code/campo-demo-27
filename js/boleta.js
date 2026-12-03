// =====================================================================
// Boleta simulada: emblemas estilizados (no logotipos oficiales) y
// recuadros con aspecto de boleta electoral. Se marca con el dedo.
// =====================================================================
import { PARTIDOS, ORDEN_BOLETA, ESCENARIOS, nombrePersonaje } from './catalogos.js';
import { candidatosRechazo, FUERA_BOLETA } from './cuestionario.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function emblemaSVG(k, size = 64) {
  const p = PARTIDOS[k];
  if (!p) return '';
  const t = (txt, color, fs, y = 54) => `<text x="50" y="${y}" text-anchor="middle" dominant-baseline="middle"
    font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="${fs}" fill="${color}">${esc(txt)}</text>`;
  let body;
  switch (p.estilo) {
    case 'circulo':
      body = `<rect width="100" height="100" fill="#fff"/><rect x="3" y="3" width="94" height="94" fill="none" stroke="${p.fondo}" stroke-width="6"/>
        <circle cx="50" cy="50" r="34" fill="${p.fondo}"/>${t(p.nombre, p.texto, 26, 52)}`;
      break;
    case 'tricolor':
      body = `<rect width="34" height="100" fill="#00843D"/><rect x="33" width="34" height="100" fill="#fff"/>
        <rect x="66" width="34" height="100" fill="#CE1126"/><circle cx="50" cy="50" r="27" fill="#fff" stroke="#111" stroke-width="2"/>${t(p.nombre, p.texto, 24, 52)}`;
      break;
    case 'estrella':
      body = `<rect width="100" height="100" fill="${p.fondo}"/>
        <polygon points="50,10 58,32 82,32 63,46 70,68 50,55 30,68 37,46 18,32 42,32" fill="${p.texto}"/>${t(p.nombre, p.texto, 26, 84)}`;
      break;
    case 'minus':
      body = `<rect width="100" height="100" fill="${p.fondo}"/>${t(p.nombre, p.texto, 21, 52)}`;
      break;
    default:
      body = `<rect width="100" height="100" fill="${p.fondo}"/>${t(p.nombre, p.texto, p.nombre.length > 3 ? 21 : 34, 52)}`;
  }
  return `<svg class="emblema" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${esc(k)}">${body}</svg>`;
}

const MARCA_X = `<svg class="marca-x" viewBox="0 0 100 100" aria-hidden="true">
  <path d="M14 16 L86 86" /><path d="M86 14 L14 84" /></svg>`;

function encabezado(folio, subtitulo) {
  return `
  <div class="talon"><span>TALÓN · FOLIO</span><b>${esc(folio)}</b><span class="talon-perf"></span></div>
  <div class="boleta-enc">
    <div class="sello" aria-hidden="true"><svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="27" fill="none" stroke="currentColor" stroke-width="2"/>
      <circle cx="30" cy="30" r="21" fill="none" stroke="currentColor" stroke-width="1"/><text x="30" y="34" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor">NL</text></svg></div>
    <div>
      <div class="boleta-tit">BOLETA PARA LA ELECCIÓN DE<br><b>GUBERNATURA DEL ESTADO DE NUEVO LEÓN</b></div>
      <div class="boleta-sub">${esc(subtitulo)}</div>
    </div>
  </div>`;
}

const pie = () => `
  <div class="no-registrado recuadro" data-v="no_registrado">
    <div class="nr-txt">CANDIDATA/O NO REGISTRADA/O</div><div class="nr-lineas"><i></i><i></i></div>${MARCA_X}
  </div>
  <div class="boleta-pie"><span>ENTIDAD FEDERATIVA: NUEVO LEÓN</span><span>BOLETA SIMULADA · ESTUDIO DE OPINIÓN · SIN VALIDEZ OFICIAL</span></div>
  <div class="marca-agua" aria-hidden="true">SIMULACRO</div>`;

const fuera = (ops = FUERA_BOLETA) => `<div class="fuera-boleta">${ops.map((x) =>
  `<button type="button" class="btn-fuera" data-v="${x.v}">${esc(x.t)}</button>`).join('')}</div>`;

/** Boleta con recuadros por partido (D1). */
export function htmlBoletaPartidos(folio) {
  const cajas = ORDEN_BOLETA.map((k) => `
    <button type="button" class="recuadro rec-partido" data-v="${k}" aria-label="${esc(k)}">
      ${emblemaSVG(k, 84)}${MARCA_X}
    </button>`).join('');
  return `<div class="boleta">${encabezado(folio, 'Vote por un solo partido')}
    <div class="boleta-grid g-partidos">${cajas}</div>${pie()}</div>${fuera()}`;
}

/** Boleta con candidatos de un escenario (D2, D3, D4, D6). `sin` excluye a un candidato. */
export function htmlBoletaEscenario(escKey, folio, sin) {
  const recs = ESCENARIOS[escKey].recuadros.filter((r) => r.c !== sin);
  const cajas = recs.map((r) => `
    <button type="button" class="recuadro rec-cand ${r.partidos.length > 1 ? 'coalicion' : ''}" data-v="${r.c}">
      <div class="emblemas">${r.partidos.map((k) => emblemaSVG(k, 70)).join('')}</div>
      <div class="cand-nombre">${esc(nombrePersonaje(r.c).toUpperCase())}</div>
      <div class="cand-partido">${r.partidos.length > 1 ? 'CANDIDATURA COMÚN' : '&nbsp;'}</div>
      ${MARCA_X}
    </button>`).join('');
  return `<div class="boleta">${encabezado(folio, 'Vote marcando un solo recuadro')}
    <div class="boleta-grid g-${recs.length}">${cajas}</div>${pie()}</div>${fuera()}`;
}

/** Tarjeta de rechazo (D7): ¿por cuál nunca votaría? */
export function htmlRechazo() {
  const partidoDe = {};
  Object.values(ESCENARIOS).forEach((e) => e.recuadros.forEach((r) => { if (!partidoDe[r.c]) partidoDe[r.c] = r.partidos; }));
  const cajas = candidatosRechazo().map((c) => `
    <button type="button" class="recuadro rec-rechazo" data-v="${c}">
      <div class="emblemas mini">${(partidoDe[c] || []).map((k) => emblemaSVG(k, 36)).join('')}</div>
      <div class="cand-nombre">${esc(nombrePersonaje(c))}</div>${MARCA_X}
    </button>`).join('');
  return `<div class="tarjeta-secreta rechazo"><div class="tarjeta-tit">Marque al candidato por el que <b>NUNCA</b> votaría</div>
    <div class="boleta-grid g-rechazo">${cajas}</div></div>
    ${fuera([{ v: 'ninguno', t: 'Ninguno / votaría por cualquiera' }, { v: 'no_contesta', t: 'Prefiero no contestar' }])}`;
}

/** Tarjeta simple (D5: seguridad del voto). */
export function htmlSeguridad(paso) {
  return `<div class="tarjeta-secreta"><div class="boleta-grid g-seguridad">${paso.opciones.map((x) =>
    `<button type="button" class="recuadro rec-texto" data-v="${x.v}"><span>${esc(x.t)}</span>${MARCA_X}</button>`).join('')}</div></div>
    ${fuera([{ v: 'no_contesta', t: 'Prefiero no contestar' }])}`;
}

export const URNA_SVG = `<svg class="urna" viewBox="0 0 200 170" aria-hidden="true">
  <rect x="20" y="40" width="160" height="120" rx="6" fill="#e9eef5" stroke="#7a8796" stroke-width="3"/>
  <rect x="10" y="28" width="180" height="20" rx="4" fill="#cfd8e3" stroke="#7a8796" stroke-width="3"/>
  <rect x="65" y="34" width="70" height="7" rx="3" fill="#333"/>
  <text x="100" y="110" text-anchor="middle" font-family="Arial" font-weight="700" font-size="20" fill="#7a8796">URNA</text>
</svg>`;
