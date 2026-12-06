// =====================================================================
// Panel de análisis y CRM (supervisor / admin).
// Supervisor: avance, supervisión, encuestas y resultados SIN voto.
// Admin: todo, incluido el voto secreto, configuración y exportación.
// =====================================================================
import { META_TOTAL, MODO_PRACTICA, DURACION_MINIMA_MIN, GPS_PRECISION_MAX_M, ENTREVISTAS_POR_SECCION,
  SEG_POR_PREGUNTA_MIN, PCT_PRIMERA_MAX, BOLETA_SEG_MIN, MIN_ENTRE_ENTREVISTAS, PCT_VERIFICAR } from './config.js';
import { REGIONES, ESCENARIOS, nombrePersonaje } from './catalogos.js';
import { BLOQUES } from './cuestionario.js';
import * as remote from './remote.js';
import * as A from './analisis.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n, d = 0) => (n === null || n === undefined || Number.isNaN(n) ? '—' : Number(n).toLocaleString('es-MX', { maximumFractionDigits: d, minimumFractionDigits: d }));
const fecha = (iso) => (iso ? new Date(iso).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : '');

let perfil = null;
let D = null;          // datos cargados
let validas = [];      // completas no anuladas, con NSE y pesos
let tab = 'resumen';
const F = { region: '', sexo: '', grupo_edad: '', ponderado: true, efectivo: false, modo: '', origen: '' };
let mapa = null;

// ------------------------------------------------------------ tooltip
const tip = document.getElementById('tip');
document.addEventListener('mousemove', (e) => {
  const t = e.target.closest('[data-tip]');
  if (!t) { tip.hidden = true; return; }
  tip.innerHTML = t.dataset.tip; tip.hidden = false;
  tip.style.left = `${Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 8)}px`;
  tip.style.top = `${e.clientY + 14}px`;
});

// ------------------------------------------------------------ login
function vistaLogin(err = '') {
  $app.innerHTML = `<main class="centro"><form class="card login" id="f"><h1>Panel de la encuesta</h1>
    <p class="nota">Acceso para supervisores y administradores.</p>
    <label>Usuario<input name="u" required autocapitalize="none"></label>
    <label>Contraseña<input name="p" type="password" required></label>
    ${err ? `<p class="error">${esc(err)}</p>` : ''}<button class="btn primario grande">Entrar</button>
    <p class="nota"><a href="index.html">Ir a la app del encuestador</a></p></form></main>`;
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    try {
      const p = await remote.login(f.get('u'), f.get('p'));
      if (!['supervisor', 'admin'].includes(p.rol)) { await remote.logout(); throw new Error('Tu usuario no tiene acceso al panel.'); }
      perfil = p; cargar();
    } catch (x) { vistaLogin(x.message); }
  };
}

async function cargar() {
  $app.innerHTML = '<p style="padding:24px">Cargando datos…</p>';
  try { D = await remote.cargarPanel(perfil); } catch (e) { $app.innerHTML = `<p class="error" style="padding:24px">Error al cargar: ${esc(e.message)}</p>`; return; }
  // Demostración: si el dispositivo no tiene datos, se llenan 300 entrevistas ficticias una sola vez.
  const VER_DEMO = '3';   // subir cuando cambie el formato de los datos de prueba
  if (MODO_PRACTICA && localStorage.getItem('enl27_demo_generado') !== VER_DEMO
      && (D.encuestas.length < 20 || D.encuestas.some((r) => r.prueba))) {
    $app.innerHTML = '<p style="padding:24px">Preparando datos de demostración…</p>';
    const { regenerarPrueba } = await import('./demo.js');
    await regenerarPrueba(300);
    localStorage.setItem('enl27_demo_generado', VER_DEMO);
    D = await remote.cargarPanel(perfil);
  }
  // Campo y autollenado se analizan por separado. Por omisión: campo si ya hay entrevistas de campo.
  if (!F.modo) F.modo = D.encuestas.some((r) => A.modoDe(r) === 'campo') || !D.encuestas.some((r) => A.modoDe(r) === 'autollenado') ? 'campo' : 'autollenado';
  recalcular();
  pintar();
}

const deOrigen = (r) => !F.origen || (F.origen === '_anuncios' ? !['compartido', 'directo'].includes(r.origen || 'directo') : (r.origen || 'directo') === F.origen);
function recalcular() {
  validas = A.preparar(D.encuestas.filter((r) => F.modo !== 'autollenado' || deOrigen(r)), D.config, F.modo);
}
const esAuto = (r) => A.modoDe(r) === 'autollenado';
const origenes = () => [...new Set(D.encuestas.filter(esAuto).map((r) => r.origen || 'directo'))].sort();
const filtradas = () => validas.filter((r) => (!F.region || r.region === F.region) && (!F.sexo || r.sexo === F.sexo)
  && (!F.grupo_edad || A.valor(r, 'grupo_edad') === F.grupo_edad));
const nomEnc = (id) => { if (!id || id === 'autollenado') return 'Autollenado (liga)'; const e = D.encuestadores.find((x) => x.id === id); return e ? e.nombre : id; };
const esAdmin = () => perfil.rol === 'admin';

// ------------------------------------------------------------ alertas de calidad
// [registro, texto, tipo]. tipo 'calidad' = señal de entrevista posiblemente inventada.
function calcularAlertas() {
  const E = D.encuestas; const out = [];
  const add = (r, t, tipo = 'campo') => out.push([r, t, tipo]);
  E.forEach((r) => {
    const R = r.respuestas || {}; const q = r.calidad || {};
    const comp = r.estado === 'completa';
    if (esAuto(r)) {   // autollenado: otras señales (no hay encuestador ni GPS)
      if (comp && q.excluir) add(r, `No cuenta: ${(q.motivos || []).join('; ')}`, 'calidad');
      if (comp && q.misma_huella_24h >= 3) add(r, `Mismo navegador/modelo ${q.misma_huella_24h} veces en 24 h (posible repetición)`, 'calidad');
      if (comp && q.misma_red_24h >= 10) add(r, `${q.misma_red_24h} respuestas desde la misma red en 24 h`);
      if (comp && q.pct_rapidas != null && q.pct_rapidas >= 50) add(r, `${q.pct_rapidas}% de las pantallas en menos de 1.2 s`, 'calidad');
      if (comp && q.conoce_ficticio) add(r, 'Dijo conocer al nombre ficticio (revisar atención)');
      if (comp && R.UBI === 'otro_municipio') add(r, `Su ubicación no está en ${R.F5}, el municipio que declaró`);
      if (comp && R.UBI === 'fuera_nl') add(r, 'Su ubicación está fuera de Nuevo León');
      return;
    }
    if (comp && r.duracion_seg && r.duracion_seg < DURACION_MINIMA_MIN * 60) add(r, `Duró ${fmt(r.duracion_seg / 60, 1)} min (menos de ${DURACION_MINIMA_MIN})`, 'calidad');
    if (comp && q.seg_por_pregunta != null && q.seg_por_pregunta < SEG_POR_PREGUNTA_MIN) add(r, `Muy rápida: ${fmt(q.seg_por_pregunta, 1)} s por pregunta`, 'calidad');
    if (comp && q.pct_rapidas != null && q.pct_rapidas >= 40) add(r, `${q.pct_rapidas}% de las pantallas se contestaron en menos de 1.5 s`, 'calidad');
    if (comp && q.pct_primera != null && q.pct_primera > PCT_PRIMERA_MAX) add(r, `${q.pct_primera}% de respuestas son la primera opción`, 'calidad');
    if (comp && R.D_estado === 'completo' && R.D_seg != null && R.D_seg < BOLETA_SEG_MIN) add(r, `Boletas llenadas en ${R.D_seg} s (todas)`, 'calidad');
    if (comp && !r.lat) add(r, 'Sin GPS', 'calidad');
    if (r.lat && r.gps_precision > GPS_PRECISION_MAX_M) add(r, `GPS impreciso (±${r.gps_precision} m)`);
    if (R.F5_difiere) add(r, `Vive en ${R.F5}, distinto a la zona`);
    if (R.B1_control === 'si') add(r, 'Dijo conocer al nombre ficticio (revisar atención)');
    if (R.seccion_aviso) add(r, R.seccion_aviso);
    if (comp && ['zona', 'pendiente'].includes(R.seccion_origen)) add(r, 'Sección sin confirmar (ni GPS ni colonia)');
    const v = r.contacto;
    if (v && ['no_reconoce', 'numero_falso'].includes(v.resultado)) add(r, v.resultado === 'no_reconoce' ? 'Verificación: no reconoce la entrevista' : 'Verificación: número falso', 'calidad');
  });
  // por encuestador: entrevistas encimadas y tiempo entre entrevistas
  const porEnc = {};
  E.filter((r) => r.inicio && r.fin && !esAuto(r)).forEach((r) => (porEnc[r.encuestador_id] = porEnc[r.encuestador_id] || []).push(r));
  Object.values(porEnc).forEach((l) => {
    l.sort((a, b) => a.inicio.localeCompare(b.inicio));
    for (let i = 1; i < l.length; i++) {
      const prev = l[i - 1]; const cur = l[i];
      if (cur.inicio < prev.fin) { add(cur, `Se encima con ${prev.folio}`, 'calidad'); continue; }
      const min = (new Date(cur.inicio) - new Date(prev.fin)) / 60000;
      // solo cuenta si ambas son entrevistas reales (no rechazos de puerta rápidos)
      if (min < MIN_ENTRE_ENTREVISTAS && cur.estado === 'completa' && prev.estado === 'completa') {
        const lejos = prev.lat && cur.lat ? distanciaM(prev, cur) : null;
        add(cur, `Empezó ${fmt(min, 1)} min después de terminar ${prev.folio}${lejos != null ? ` (a ${Math.round(lejos)} m)` : ''}`, 'calidad');
      }
    }
  });
  return out;
}

function distanciaM(a, b) {
  const R = 6371000; const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat); const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Muestra estable para verificar: por encuestador, PCT_VERIFICAR% de sus completas,
// elegidas al azar (pero siempre las mismas) entre las que dieron teléfono.
const hashId = (id) => { let h = 2166136261; for (const c of String(id)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
function muestraVerificacion() {
  const porEnc = {};
  D.encuestas.filter((r) => r.estado === 'completa' && !esAuto(r)).forEach((r) => (porEnc[r.encuestador_id] = porEnc[r.encuestador_id] || []).push(r));
  const sel = new Set();
  Object.values(porEnc).forEach((l) => {
    const meta = Math.ceil((l.length * PCT_VERIFICAR) / 100);
    l.filter((r) => r.contacto).sort((a, b) => hashId(a.id) - hashId(b.id)).slice(0, meta).forEach((r) => sel.add(r.id));
  });
  return sel;
}

// ------------------------------------------------------------ layout
const TABS = [['resumen', 'Resumen'], ['resultados', 'Resultados'], ['cruces', 'Cruces'], ['encuestas', 'Encuestas'],
  ['supervision', 'Supervisión'], ['verificacion', 'Verificación'], ['encuestadores', 'Encuestadores'], ['config', 'Configuración']];

function pintar() {
  $app.innerHTML = `<header class="top"><div class="top-tit">Encuesta NL 2027 · Panel ${MODO_PRACTICA ? '<span class="badge practica">MODO PRÁCTICA</span>' : ''}</div>
    <div class="top-der"><span>${esc(perfil.nombre)} · ${esc(perfil.rol)}</span>
    <button class="btn chico" id="b-recargar">Actualizar</button>
    <button class="btn chico" id="b-excel">Exportar Excel</button>
    <a class="btn-link" href="index.html">App</a><button class="btn-link" id="b-salir">Salir</button></div></header>
    <nav class="tabs">${TABS.filter(([k]) => k !== 'config' || esAdmin()).map(([k, t]) => `<button data-t="${k}" class="${tab === k ? 'act' : ''}">${t}</button>`).join('')}</nav>
    ${MODO_PRACTICA ? '<div class="demo-aviso"><b>Demostración.</b> Las cifras son de entrevistas <b>ficticias generadas al azar</b> para mostrar cómo funciona el panel. No son resultados reales.</div>' : ''}
    <main class="panel-main" id="main"></main>`;
  document.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => { tab = b.dataset.t; pintar(); });
  document.getElementById('b-recargar').onclick = cargar;
  document.getElementById('b-salir').onclick = async () => { await remote.logout(); location.href = 'index.html'; };
  document.getElementById('b-excel').onclick = () => {
    if (!window.XLSX) return alert('La librería de Excel aún no carga; intenta en un momento.');
    A.exportarExcel(D.encuestas, D.encuestadores, D.config, D.verVotos);
  };
  VISTAS[tab](document.getElementById('main'));
}

// ------------------------------------------------------------ componentes
function barras(filas, { color = () => 'var(--serie)', base, n } = {}) {
  if (!filas.length) return '<p class="nota">Sin datos con los filtros actuales.</p>';
  const max = Math.max(...filas.map((f) => f.pct), 1);
  return `<div class="barras">${filas.map((f) => `
    <div class="barra-fila" data-tip="<b>${esc(f.t)}</b><br>${fmt(f.pct, 1)}% · ${fmt(f.w, F.ponderado ? 1 : 0)} casos${F.ponderado ? ' (ponderados)' : ''}">
      <div class="barra-et">${esc(f.t)}</div>
      <div class="barra-pista"><i style="width:${(100 * f.pct) / max}%;background:${color(f.v)}"></i></div>
      <div class="barra-val">${fmt(f.pct, 1)}%</div>
    </div>`).join('')}</div>
    <div class="base">Base: ${fmt(n)} entrevistas${base !== undefined && F.ponderado ? ` · ponderada ${fmt(base, 0)}` : ''}${n ? ` · margen ±${fmt(A.margen(n), 1)} pts (95%, efecto de diseño 1.5)` : ''}</div>`;
}

const tarjeta = (titulo, cuerpo, extra = '') => `<section class="card graf"><div class="graf-tit"><h3>${titulo}</h3>${extra}</div>${cuerpo}</section>`;

function filtrosHTML(conEfectivo = false) {
  const sel = (k, ops, t) => `<label class="filtro">${t}<select data-f="${k}"><option value="">Todos</option>${ops.map(([v, l]) => `<option value="${esc(v)}" ${F[k] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const hayAuto = D.encuestas.some(esAuto);
  const origs = origenes();
  return `<div class="filtros">
    ${hayAuto ? `<label class="filtro">Levantamiento<select data-f="modo"><option value="campo" ${F.modo === 'campo' ? 'selected' : ''}>En campo (encuestadores)</option>
      <option value="autollenado" ${F.modo === 'autollenado' ? 'selected' : ''}>Por liga (autollenado)</option></select></label>` : ''}
    ${hayAuto && F.modo === 'autollenado' ? `<label class="filtro">Origen<select data-f="origen"><option value="">Todos</option>
      <option value="_anuncios" ${F.origen === '_anuncios' ? 'selected' : ''}>Solo anuncios (sin compartidos ni directos)</option>
      ${origs.map((o) => `<option value="${esc(o)}" ${F.origen === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>` : ''}
    ${sel('region', Object.entries(REGIONES), 'Región')}
    ${sel('sexo', [['H', 'Hombres'], ['M', 'Mujeres']], 'Sexo')}
    ${sel('grupo_edad', ['18-29', '30-44', '45-59', '60+'].map((x) => [x, x]), 'Edad')}
    <label class="chk"><input type="checkbox" data-f="ponderado" ${F.ponderado ? 'checked' : ''}> Ponderado</label>
    ${conEfectivo ? `<label class="chk"><input type="checkbox" data-f="efectivo" ${F.efectivo ? 'checked' : ''}> Voto efectivo (sin indecisos ni NS)</label>` : ''}
    <span class="nota">${fmt(filtradas().length)} entrevistas válidas</span></div>`;
}
function enlazarFiltros(el, repintar) {
  el.querySelectorAll('[data-f]').forEach((i) => i.onchange = () => {
    F[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value;
    if (i.dataset.f === 'modo') F.origen = '';
    if (['modo', 'origen'].includes(i.dataset.f)) recalcular();
    repintar(el);
  });
}

// colores de identidad para resultados de voto (siempre con nombre escrito)
const COLOR_PARTIDO = { PAN: '#0B4EA2', PRI: '#C8102E', PVEM: '#3DA944', PT: '#E2A400', MC: '#FF7A00', MORENA: '#8C1D40', SOMOS: '#E6007E' };
function colorVoto(v, escKey) {
  if (COLOR_PARTIDO[v]) return COLOR_PARTIDO[v];
  const lista = escKey && ESCENARIOS[escKey] ? [ESCENARIOS[escKey], ...Object.values(ESCENARIOS)] : Object.values(ESCENARIOS);
  for (const e of lista) {
    const r = e.recuadros.find((x) => x.c === v);
    if (r) return r.partidos.length > 1 ? 'linear-gradient(90deg,#0B4EA2 50%,#C8102E 50%)' : COLOR_PARTIDO[r.partidos[0]];
  }
  return '#9aa5b1';
}
const NO_EFECTIVO = ['no_decide', 'no_contesta', 'ns', 'no_votaria'];

function enlazarModo(el) {
  const s = el.querySelector('#sel-modo');
  if (s) s.onchange = () => { F.modo = s.value; F.origen = ''; recalcular(); VISTAS.resumen(el); };
}

// Resumen del levantamiento por liga: completas válidas, descartes por calidad y origen de las respuestas.
function resumenAuto(el, E, selModo) {
  const comp = E.filter((r) => r.estado === 'completa');
  const excl = comp.filter(A.excluidaAuto);
  const cuota = E.filter((r) => r.respuestas?.motivo === 'cuota_llena');
  const noel = E.filter((r) => r.estado === 'no_elegible' && r.respuestas?.motivo !== 'cuota_llena');
  const durs = comp.filter((r) => r.duracion_seg).map((r) => r.duracion_seg / 60).sort((a, b) => a - b);
  const porOrigen = {};
  E.forEach((r) => {
    const o = r.origen || 'directo'; const x = porOrigen[o] = porOrigen[o] || { o, comp: 0, val: 0, excl: 0, cuota: 0, noel: 0 };
    if (r.estado === 'completa') { x.comp++; if (A.excluidaAuto(r)) x.excl++; else if (r.revision !== 'anulada') x.val++; }
    if (r.respuestas?.motivo === 'cuota_llena') x.cuota++; else if (r.estado === 'no_elegible') x.noel++;
  });
  const filas = Object.values(porOrigen).sort((a, b) => b.comp - a.comp);
  const dias = {}; comp.forEach((r) => { const d = (r.fin || '').slice(0, 10); dias[d] = (dias[d] || 0) + 1; });
  const serie = Object.entries(dias).sort(); const maxD = Math.max(...serie.map((x) => x[1]), 1);
  const base = filas.filter((x) => ['compartido', 'directo'].includes(x.o)).reduce((s, x) => s + x.val, 0);
  // confirmación opcional del municipio con la ubicación del teléfono
  const ubi = {}; comp.forEach((r) => { const v = r.respuestas?.UBI || 'sin_dato'; ubi[v] = (ubi[v] || 0) + 1; });
  const compartieron = (ubi.coincide || 0) + (ubi.otro_municipio || 0) + (ubi.fuera_nl || 0);
  const ETQ_UBI = { coincide: 'Coincide con el municipio declarado', otro_municipio: 'Está en otro municipio de NL', fuera_nl: 'Fuera de Nuevo León',
    imprecisa: 'Ubicación imprecisa (no se pudo confirmar)', negado: 'Negó el permiso', no_compartio: 'Prefirió no compartirla', sin_gps: 'Sin GPS disponible', sin_dato: 'Sin dato' };
  el.innerHTML = `${selModo}
    <div class="kpi-fila">
      <div class="kpi grande"><small>Válidas (pasan calidad)</small><b>${fmt(validas.length)}</b><span>${F.origen ? 'con el origen elegido' : 'todos los orígenes'}</span></div>
      <div class="kpi"><small>No cuentan por calidad</small><b>${fmt(excl.length)}</b><span>${fmt(comp.length ? (100 * excl.length) / comp.length : 0, 0)}% de las completas</span></div>
      <div class="kpi"><small>Cuota llena</small><b>${fmt(cuota.length)}</b><span>se les agradeció sin contar</span></div>
      <div class="kpi"><small>No elegibles</small><b>${fmt(noel.length)}</b><span>menores o sin credencial de NL</span></div>
      <div class="kpi"><small>Duración mediana</small><b>${fmt(durs.length ? durs[Math.floor(durs.length / 2)] : null, 1)}</b><span>minutos</span></div>
    </div>
    <div class="grid2">
      ${tarjeta('Respuestas por origen de la liga', `<table class="tabla"><thead><tr><th>Origen</th><th class="num">Completas</th><th class="num">Válidas</th><th class="num">No cuentan</th><th class="num">Cuota llena</th><th class="num">No elegibles</th></tr></thead><tbody>
        ${filas.map((x) => `<tr><td>${esc(x.o)}</td><td class="num">${x.comp}</td><td class="num"><b>${x.val}</b></td><td class="num">${x.excl}</td><td class="num">${x.cuota}</td><td class="num">${x.noel}</td></tr>`).join('') || '<tr><td colspan="6">Aún no hay respuestas.</td></tr>'}</tbody></table>
        <p class="nota">«compartido» = llegó por la liga que comparten quienes ya contestaron; «directo» = sin etiqueta. Pueden venir de la red del candidato:
        úselas para temas, no para medir intención de voto (${fmt(base)} válidas). Para medir, filtre «Solo anuncios».</p>`)}
      ${tarjeta('Completas por día', serie.length ? `<div class="columnas">${serie.map(([d, n]) => `
        <div class="col" data-tip="<b>${esc(d)}</b><br>${n} completas"><span class="col-val">${n}</span><i style="height:${(100 * n) / maxD}%"></i><small>${esc(d.slice(5))}</small></div>`).join('')}</div>` : '<p class="nota">Aún no hay respuestas.</p>')}
      ${tarjeta(`Municipio confirmado con ubicación <small>(opcional para quien contesta)</small>`, `<table class="tabla"><tbody>
        ${Object.entries(ubi).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<tr><td>${esc(ETQ_UBI[k] || k)}</td><td class="num">${n}</td><td class="num">${fmt(comp.length ? (100 * n) / comp.length : 0, 0)}%</td></tr>`).join('') || '<tr><td>Sin respuestas.</td></tr>'}</tbody></table>
        <p class="nota">De quienes la compartieron (${fmt(compartieron)}), ${fmt(compartieron ? (100 * (ubi.coincide || 0)) / compartieron : 0, 0)}% está en el municipio que declaró.
        Sirve para saber qué tan confiable es lo declarado; no se guarda ninguna ubicación, solo el resultado.</p>`)}
    </div>
    <p class="nota">Encuesta por liga, no probabilística: los resultados se ajustan (ponderan) a la lista nominal por sexo, edad y región, pero su margen real es mayor
    que el de una encuesta en campo. Úsela para tendencias y para comparar entre semanas y municipios.</p>`;
  enlazarModo(el);
}

// ------------------------------------------------------------ vistas
const VISTAS = {
  resumen(el) {
    const E = D.encuestas.filter((r) => A.modoDe(r) === F.modo);
    const hayAuto = D.encuestas.some(esAuto);
    const selModo = hayAuto ? `<div class="filtros"><label class="filtro">Levantamiento<select id="sel-modo">
      <option value="campo" ${F.modo === 'campo' ? 'selected' : ''}>En campo (encuestadores)</option>
      <option value="autollenado" ${F.modo === 'autollenado' ? 'selected' : ''}>Por liga (autollenado)</option></select></label></div>` : '';
    if (F.modo === 'autollenado') return resumenAuto(el, E, selModo);
    const c = (e) => E.filter((r) => r.estado === e).length;
    const comp = c('completa'); const rech = c('rechazo'); const noel = c('no_elegible'); const inc = c('incompleta');
    const anul = E.filter((r) => r.revision === 'anulada').length;
    const durs = E.filter((r) => r.estado === 'completa' && r.duracion_seg).map((r) => r.duracion_seg / 60).sort((a, b) => a - b);
    const mediana = durs.length ? durs[Math.floor(durs.length / 2)] : null;
    const verif = E.filter((r) => r.estado === 'completa' && r.revision === 'verificada').length;
    const tasaRech = comp + rech ? (100 * rech) / (comp + rech) : null;

    // por día
    const dias = {}; E.filter((r) => r.estado === 'completa').forEach((r) => { const d = (r.fin || '').slice(0, 10); dias[d] = (dias[d] || 0) + 1; });
    const serie = Object.entries(dias).sort();
    const maxD = Math.max(...serie.map((x) => x[1]), 1);

    // por región
    const metaReg = A.PONDERACION_DEFECTO.region;
    const reg = Object.keys(REGIONES).map((k) => ({ k, n: validas.filter((r) => r.region === k).length, esperado: Math.round((META_TOTAL * (D.config.ponderacion?.region?.[k] ?? metaReg[k])) / 100) }));

    el.innerHTML = `${selModo}
    <div class="kpi-fila">
      <div class="kpi grande"><small>Completas válidas</small><b>${fmt(validas.length)}</b><span>de ${fmt(META_TOTAL)} · ${fmt((100 * validas.length) / META_TOTAL, 0)}%</span>
        <div class="avance"><i style="width:${Math.min(100, (100 * validas.length) / META_TOTAL)}%"></i></div></div>
      <div class="kpi"><small>Margen de error actual</small><b>±${fmt(A.margen(validas.length, 1), 1)}</b><span>puntos, 95% (sin efecto de diseño)</span></div>
      <div class="kpi"><small>Tasa de rechazo</small><b>${fmt(tasaRech, 0)}%</b><span>${fmt(rech)} rechazos</span></div>
      <div class="kpi"><small>Duración mediana</small><b>${fmt(mediana, 1)}</b><span>minutos</span></div>
      <div class="kpi"><small>Verificadas</small><b>${fmt(comp ? (100 * verif) / comp : 0, 0)}%</b><span>${fmt(verif)} de ${fmt(comp)} (meta 20%)</span></div>
      <div class="kpi"><small>Otros registros</small><b>${fmt(noel + inc)}</b><span>${fmt(noel)} no elegibles · ${fmt(inc)} incompletas · ${fmt(anul)} anuladas</span></div>
    </div>
    <div class="grid2">
      ${tarjeta('Entrevistas completas por día', serie.length ? `<div class="columnas">${serie.map(([d, n]) => `
        <div class="col" data-tip="<b>${esc(d)}</b><br>${n} completas"><span class="col-val">${n}</span><i style="height:${(100 * n) / maxD}%"></i><small>${esc(d.slice(5))}</small></div>`).join('')}</div>` : '<p class="nota">Aún no hay entrevistas.</p>')}
      ${tarjeta('Avance por región vs. meta proporcional', `<table class="tabla"><thead><tr><th>Región</th><th class="num">Completas</th><th class="num">Meta</th><th>Avance</th></tr></thead><tbody>
        ${reg.map((x) => `<tr><td>${esc(REGIONES[x.k])}</td><td class="num">${x.n}</td><td class="num">${x.esperado}</td>
        <td><div class="mini-av"><i style="width:${Math.min(100, x.esperado ? (100 * x.n) / x.esperado : 0)}%"></i></div></td></tr>`).join('')}</tbody></table>`)}
    </div>
    ${esAdmin() && validas.length ? tarjeta('Escenario 1 · vista rápida', barras(A.frecuencias(validas, 'D2', true).filas, { color: colorVoto, n: validas.length }), '<span class="nota">ponderado</span>') : ''}`;
    enlazarModo(el);
  },

  resultados(el) {
    const rows = filtradas();
    const fr = (key) => {
      let f = A.frecuencias(rows, key, F.ponderado);
      if (F.efectivo && /^D[1-46]$/.test(key)) {
        const filas = f.filas.filter((x) => !NO_EFECTIVO.includes(x.v));
        const tot = filas.reduce((s, x) => s + x.w, 0);
        f = { ...f, filas: filas.map((x) => ({ ...x, pct: tot ? (100 * x.w) / tot : 0 })), base: tot };
      }
      return f;
    };
    let html = filtrosHTML(esAdmin());
    if (esAdmin()) {
      html += '<h2 class="sec-tit">Intención de voto (boleta secreta)</h2><div class="grid2">';
      ['D1', 'D2', 'D3', 'D4', 'D6', 'D7', 'D5'].forEach((k) => {
        const f = fr(k);
        const tit = { D1: 'D1 · Voto por partido', D2: `D2 · ${ESCENARIOS.D2.titulo}`, D3: `D3 · ${ESCENARIOS.D3.titulo}`,
          D4: `D4 · ${ESCENARIOS.D4.titulo}`, D5: 'D5 · Seguridad del voto (escenario 1)', D6: 'D6 · Segunda opción (escenario 1)', D7: 'D7 · Rechazo: nunca votaría por…' }[k];
        const escK = k === 'D6' ? 'D2' : k;
        html += tarjeta(tit, barras(f.filas, { color: k === 'D5' ? () => 'var(--serie)' : (v) => colorVoto(v, escK), base: f.base, n: f.n }));
      });
      html += '</div>';
    } else {
      html += '<p class="aviso">La intención de voto solo la ve el administrador.</p>';
    }
    // Conocimiento y opinión de personajes (tabla resumen)
    const pers = ['clara', 'waldo', 'mijes', 'tatiana', 'mariana', 'miguel', 'adrian', 'carlos', 'annia', 'ildefonso', 'turner', 'control'];
    const filasB = pers.map((k) => {
      const c = A.frecuencias(rows, `B1_${k}`, F.ponderado);
      const conoce = (c.filas.find((x) => x.v === 'si') || {}).pct || 0;
      const o = A.frecuencias(rows, `B2_${k}`, F.ponderado);
      const p = (v) => (o.filas.find((x) => x.v === v) || {}).pct || 0;
      const pos = p('muy_buena') + p('algo_buena'); const neg = p('muy_mala') + p('algo_mala');
      return { k, conoce, pos, neg, saldo: pos - neg, n: o.n };
    }).sort((a, b) => b.conoce - a.conoce);
    const control = filasB.find((x) => x.k === 'control');
    html += `<h2 class="sec-tit">Conocimiento y opinión de personajes</h2>${tarjeta('B1–B2 · Conocimiento y saldo de opinión',
      `<table class="tabla"><thead><tr><th>Personaje</th><th>Lo conoce</th><th class="num">Conocimiento neto*</th><th class="num">Opinión positiva</th><th class="num">Negativa</th><th class="num">Saldo</th><th class="num">Base opinión</th></tr></thead><tbody>
      ${filasB.map((x) => `<tr class="${x.k === 'control' ? 'control' : ''}"><td>${esc(nombrePersonaje(x.k))}${x.k === 'control' ? ' <small>(nombre ficticio de control)</small>' : ''}</td>
        <td><div class="mini-av" data-tip="${fmt(x.conoce, 1)}%"><i style="width:${x.conoce}%"></i></div> ${fmt(x.conoce, 0)}%</td>
        <td class="num">${x.k === 'control' ? '—' : `${fmt(Math.max(0, x.conoce - (control ? control.conoce : 0)), 0)}%`}</td>
        <td class="num">${fmt(x.pos, 0)}%</td><td class="num">${fmt(x.neg, 0)}%</td>
        <td class="num ${x.saldo >= 0 ? 'pos' : 'neg'}">${x.saldo >= 0 ? '+' : ''}${fmt(x.saldo, 0)}</td><td class="num">${fmt(x.n)}</td></tr>`).join('')}</tbody></table>
      <p class="nota">* Conocimiento neto = conocimiento menos el % que dijo conocer al nombre ficticio. Opinión: % entre quienes lo conocen.</p>`)}`;

    // Resto de preguntas por bloque
    const omitir = (k) => /^B[12]_/.test(k) || /^D\d/.test(k) || ['T1', 'G3', 'F2'].includes(k) || k.endsWith('_otro');
    const porBloque = {};
    A.DIC.filter((d) => !omitir(d.key)).forEach((d) => { (porBloque[d.bloque] = porBloque[d.bloque] || []).push(d); });
    Object.entries(porBloque).forEach(([b, ds]) => {
      html += `<h2 class="sec-tit">${esc(BLOQUES[b] || b)}</h2><div class="grid2">`;
      ds.forEach((d) => { const f = fr(d.key); html += tarjeta(`${esc(d.key)} · ${esc(d.texto)}`, barras(f.filas, { base: f.base, n: f.n })); });
      html += '</div>';
    });
    el.innerHTML = html;
    enlazarFiltros(el, VISTAS.resultados);
  },

  cruces(el) {
    const vars = A.DIC.filter((d) => (esAdmin() || !d.secreto) && d.opciones && !d.key.endsWith('_otro'));
    const opcionesVar = (sel) => vars.map((d) => `<option value="${esc(d.key)}" ${sel === d.key ? 'selected' : ''}>${esc(d.key)} · ${esc(d.texto.slice(0, 70))}</option>`).join('');
    const colsVars = [...A.DERIVADAS, ...['H1', 'C1', 'C5', 'C6', 'A1', 'H4', ...(esAdmin() ? ['D2'] : [])].map((k) => A.DIC.find((d) => d.key === k)).filter(Boolean)];
    F.cf = F.cf || (esAdmin() ? 'D2' : 'A1'); F.cc = F.cc || 'region';
    const cr = A.cruce(filtradas(), F.cf, F.cc, F.ponderado);
    const maxC = Math.max(...cr.filas.flatMap((f) => f.celdas), 1);
    el.innerHTML = `${filtrosHTML()}
      <div class="filtros"><label class="filtro ancho">Pregunta (filas)<select id="cf">${opcionesVar(F.cf)}</select></label>
      <label class="filtro">Cruzar por (columnas)<select id="cc">${colsVars.map((d) => `<option value="${d.key}" ${F.cc === d.key ? 'selected' : ''}>${esc(d.texto.slice(0, 50))}</option>`).join('')}</select></label></div>
      ${tarjeta(`${esc(A.textoDe(F.cf))} <small>× ${esc(A.textoDe(F.cc))}</small>`, cr.filas.length ? `<div class="scroll-x"><table class="tabla cruce">
        <thead><tr><th></th><th class="num">Total</th>${cr.cols.map((c) => `<th class="num">${esc(c.t)}</th>`).join('')}</tr></thead>
        <tbody>${cr.filas.map((f) => `<tr><td>${esc(f.t)}</td><td class="num tot">${fmt(f.total, 1)}%</td>${f.celdas.map((v, i) =>
          `<td class="num" style="background:rgba(31,79,163,${(0.55 * v) / maxC})" data-tip="${esc(f.t)} · ${esc(cr.cols[i].t)}: ${fmt(v, 1)}%">${fmt(v, 1)}%</td>`).join('')}</tr>`).join('')}</tbody>
        <tfoot><tr><td>Base</td><td class="num">${fmt(cr.total, 0)}</td>${cr.cols.map((c) => `<td class="num">${fmt(c.base, 0)}</td>`).join('')}</tr></tfoot></table></div>
        <p class="nota">Porcentajes por columna${F.ponderado ? ' ponderados' : ''}. Bases menores a 100 casos tienen margen de error mayor a ±10 puntos.</p>` : '<p class="nota">Sin datos.</p>')}`;
    enlazarFiltros(el, VISTAS.cruces);
    el.querySelector('#cf').onchange = (e) => { F.cf = e.target.value; VISTAS.cruces(el); };
    el.querySelector('#cc').onchange = (e) => { F.cc = e.target.value; VISTAS.cruces(el); };
  },

  encuestas(el) {
    F.q = F.q ?? ''; F.est = F.est ?? ''; F.rev = F.rev ?? ''; F.enc = F.enc ?? ''; F.pag = F.pag || 0;
    const lista = D.encuestas.filter((r) => (!F.est || r.estado === F.est) && (!F.rev || r.revision === F.rev)
      && (!F.enc || r.encuestador_id === F.enc)
      && (!F.q || `${r.folio} ${r.seccion} ${r.municipio}`.toLowerCase().includes(F.q.toLowerCase())))
      .sort((a, b) => String(b.fin).localeCompare(String(a.fin)));
    const POR = 50; const pags = Math.max(1, Math.ceil(lista.length / POR)); F.pag = Math.min(F.pag, pags - 1);
    const vista = lista.slice(F.pag * POR, F.pag * POR + POR);
    const opt = (ops, v) => ops.map(([k, t]) => `<option value="${esc(k)}" ${v === k ? 'selected' : ''}>${esc(t)}</option>`).join('');
    el.innerHTML = `<div class="filtros">
      <label class="filtro">Buscar<input id="q" value="${esc(F.q)}" placeholder="Folio, sección o municipio"></label>
      <label class="filtro">Estado<select id="est"><option value="">Todos</option>${opt([['completa', 'Completa'], ['rechazo', 'Rechazo'], ['no_elegible', 'No elegible'], ['incompleta', 'Incompleta']], F.est)}</select></label>
      <label class="filtro">Revisión<select id="rev"><option value="">Todas</option>${opt([['pendiente', 'Pendiente'], ['verificada', 'Verificada'], ['anulada', 'Anulada']], F.rev)}</select></label>
      <label class="filtro">Encuestador<select id="enc"><option value="">Todos</option>${opt(D.encuestadores.map((e) => [e.id, e.nombre]), F.enc)}</select></label>
      <span class="nota">${fmt(lista.length)} registros</span></div>
      <section class="card"><div class="scroll-x"><table class="tabla clic"><thead><tr><th>Folio</th><th>Fecha</th><th>Encuestador</th><th class="num">Sección</th><th>Municipio</th><th>Estado</th><th>Sexo</th><th class="num">Edad</th><th class="num">Min</th><th>GPS</th><th>Revisión</th></tr></thead>
      <tbody>${vista.map((r) => `<tr data-id="${r.id}"><td><b>${esc(r.folio)}</b></td><td>${fecha(r.fin)}</td><td>${esc(nomEnc(r.encuestador_id))}</td><td class="num">${esc(r.seccion)}</td><td>${esc(r.municipio)}</td>
        <td><span class="est ${r.estado}">${esc(r.estado.replace('_', ' '))}</span></td><td>${esc(r.sexo || '')}</td><td class="num">${esc(r.edad ?? '')}</td>
        <td class="num ${r.estado === 'completa' && r.duracion_seg < DURACION_MINIMA_MIN * 60 ? 'neg' : ''}">${r.duracion_seg ? fmt(r.duracion_seg / 60, 1) : ''}</td>
        <td>${r.lat ? (r.gps_precision > GPS_PRECISION_MAX_M ? '<span class="neg">impreciso</span>' : '✓') : '<span class="neg">sin GPS</span>'}</td>
        <td><span class="rev ${r.revision}">${esc(r.revision)}</span></td></tr>`).join('')}</tbody></table></div>
      <div class="paginas"><button class="btn chico" id="ant" ${F.pag ? '' : 'disabled'}>←</button> Página ${F.pag + 1} de ${pags} <button class="btn chico" id="sig" ${F.pag < pags - 1 ? '' : 'disabled'}>→</button></div></section>`;
    const re = () => VISTAS.encuestas(el);
    el.querySelector('#q').oninput = (e) => { F.q = e.target.value; F.pag = 0; clearTimeout(F._t); F._t = setTimeout(() => { re(); const q = el.querySelector('#q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 300); };
    ['est', 'rev', 'enc'].forEach((k) => { el.querySelector(`#${k}`).onchange = (e) => { F[k] = e.target.value; F.pag = 0; re(); }; });
    el.querySelector('#ant').onclick = () => { F.pag--; re(); };
    el.querySelector('#sig').onclick = () => { F.pag++; re(); };
    el.querySelectorAll('tr[data-id]').forEach((tr) => tr.onclick = () => detalle(tr.dataset.id, re));
  },

  supervision(el) {
    const E = D.encuestas;
    const alertas = calcularAlertas();

    const secs = {};
    E.filter((r) => r.estado === 'completa' && r.revision !== 'anulada').forEach((r) => { const s = secs[r.seccion] = secs[r.seccion] || { seccion: r.seccion, municipio: r.municipio, n: 0, H: 0, M: 0 }; s.n++; s[r.sexo] = (s[r.sexo] || 0) + 1; });
    D.secciones.forEach((s) => { if (!secs[s.seccion]) secs[s.seccion] = { seccion: s.seccion, municipio: s.municipio, n: 0, H: 0, M: 0 }; });
    const metaDe = (sec) => (D.secciones.find((s) => s.seccion === sec) || {}).meta || ENTREVISTAS_POR_SECCION;
    const listaSec = Object.values(secs).sort((a, b) => a.n / metaDe(a.seccion) - b.n / metaDe(b.seccion));

    el.innerHTML = `<div class="grid2">
      ${tarjeta('Mapa de entrevistas', '<div id="mapa" class="mapa"></div><p class="nota">Cada punto es una entrevista; color por estado. Requiere internet para el mapa base.</p>')}
      ${tarjeta(`Alertas <small>(${alertas.filter((a) => a[2] === 'calidad').length} posibles inventadas · ${alertas.filter((a) => a[2] !== 'calidad').length} de campo)</small>`, `<div class="scroll-y"><table class="tabla clic"><thead><tr><th>Folio</th><th>Encuestador</th><th>Alerta</th><th>Revisión</th></tr></thead><tbody>
        ${[...alertas].sort((a, b) => (a[2] === 'calidad' ? 0 : 1) - (b[2] === 'calidad' ? 0 : 1)).map(([r, t, tipo]) => `<tr data-id="${r.id}"><td>${esc(r.folio)}</td><td>${esc(nomEnc(r.encuestador_id))}</td><td>${tipo === 'calidad' ? '<span class="tag-cal">⚠ calidad</span> ' : ''}${esc(t)}</td><td><span class="rev ${r.revision}">${esc(r.revision)}</span></td></tr>`).join('') || '<tr><td colspan="4">Sin alertas.</td></tr>'}</tbody></table></div>
        <p class="nota">«Calidad» = señales de entrevista posiblemente inventada o llenada sin preguntar: muy rápida, siempre la primera opción, boleta en segundos, encimada o demasiado pegada a la anterior, sin GPS, o que no se confirmó al llamar. Revise el detalle y verifique o anule.</p>`)}
    </div>
    ${tarjeta(`Avance por sección <small>(${listaSec.length} secciones)</small>`, `<div class="scroll-y"><table class="tabla"><thead><tr><th class="num">Sección</th><th>Municipio</th><th class="num">Completas</th><th class="num">Meta</th><th class="num">H</th><th class="num">M</th><th>Avance</th></tr></thead><tbody>
      ${listaSec.map((s) => `<tr><td class="num">${esc(s.seccion)}</td><td>${esc(s.municipio)}</td><td class="num">${s.n}</td><td class="num">${metaDe(s.seccion)}</td><td class="num">${s.H || 0}</td><td class="num">${s.M || 0}</td>
      <td><div class="mini-av"><i style="width:${Math.min(100, (100 * s.n) / metaDe(s.seccion))}%"></i></div></td></tr>`).join('')}</tbody></table></div>`)}`;
    el.querySelectorAll('tr[data-id]').forEach((tr) => tr.onclick = () => detalle(tr.dataset.id, () => VISTAS.supervision(el)));
    setTimeout(() => pintarMapa(E), 50);
  },

  encuestadores(el) {
    const conAlerta = new Set(calcularAlertas().filter((a) => a[2] === 'calidad').map((a) => a[0].id));
    const st = D.encuestadores.map((e) => {
      const l = D.encuestas.filter((r) => r.encuestador_id === e.id);
      const comp = l.filter((r) => r.estado === 'completa');
      const durs = comp.map((r) => r.duracion_seg / 60).filter(Boolean).sort((a, b) => a - b);
      const rech = l.filter((r) => r.estado === 'rechazo').length;
      const spp = comp.map((r) => r.calidad?.seg_por_pregunta).filter((x) => x != null).sort((a, b) => a - b);
      const ver = comp.filter((r) => r.contacto && r.contacto.resultado && r.contacto.resultado !== 'pendiente' && r.contacto.resultado !== 'no_contesto');
      return { e, comp: comp.length, rech, tasa: comp.length + rech ? (100 * rech) / (comp.length + rech) : null,
        dur: durs.length ? durs[Math.floor(durs.length / 2)] : null,
        spp: spp.length ? spp[Math.floor(spp.length / 2)] : null,
        alertas: comp.filter((r) => conAlerta.has(r.id)).length,
        contacto: comp.length ? (100 * comp.filter((r) => r.contacto).length) / comp.length : null,
        verOk: ver.filter((r) => r.contacto.resultado === 'confirmada').length,
        verMal: ver.filter((r) => r.contacto.resultado !== 'confirmada').length,
        anul: l.filter((r) => r.revision === 'anulada').length, ult: l.map((r) => r.fin).sort().pop() };
    }).sort((a, b) => b.comp - a.comp);
    el.innerHTML = tarjeta('Desempeño y confiabilidad por encuestador', `<div class="scroll-x"><table class="tabla"><thead><tr><th>Nombre</th><th>Usuario</th>
      <th class="num">Completas</th><th class="num">% rechazo</th><th class="num">Min. mediana</th><th class="num">Seg/pregunta</th>
      <th class="num">Con alerta de calidad</th><th class="num">% dio teléfono</th><th class="num">Verificadas ✓</th><th class="num">Verif. fallidas</th><th class="num">Anuladas</th><th>Última</th><th>Activo</th></tr></thead><tbody>
      ${st.map((x) => `<tr><td>${esc(x.e.nombre)}</td><td>${esc(x.e.usuario)}</td><td class="num">${x.comp}</td>
        <td class="num ${x.tasa !== null && x.tasa < 5 && x.comp >= 10 ? 'neg' : ''}">${fmt(x.tasa, 0)}%</td><td class="num">${fmt(x.dur, 1)}</td>
        <td class="num ${x.spp !== null && x.spp < SEG_POR_PREGUNTA_MIN ? 'neg' : ''}">${fmt(x.spp, 1)}</td>
        <td class="num ${x.comp && x.alertas / x.comp > 0.15 ? 'neg' : ''}">${x.alertas}${x.comp ? ` <small>(${fmt((100 * x.alertas) / x.comp, 0)}%)</small>` : ''}</td>
        <td class="num">${fmt(x.contacto, 0)}%</td><td class="num">${x.verOk}</td><td class="num ${x.verMal ? 'neg' : ''}">${x.verMal}</td>
        <td class="num">${x.anul}</td><td>${fecha(x.ult)}</td>
        <td>${esAdmin() && !MODO_PRACTICA ? `<input type="checkbox" data-act="${x.e.id}" ${x.e.activo ? 'checked' : ''}>` : (x.e.activo ? 'Sí' : 'No')}</td></tr>`).join('')}</tbody></table></div>
      <p class="nota">En rojo: % de rechazo casi nulo (sospechoso con 10+ entrevistas), segundos por pregunta bajo el mínimo, más de 15% de entrevistas con alerta de calidad, o verificaciones fallidas. Un encuestador con una sola verificación fallida (no reconocen la visita o número falso) amerita revisar todas sus entrevistas.</p>
      <p class="nota">Los usuarios nuevos se crean con <code>scripts/crear_encuestadores.py</code> (ver README).</p>`);
    el.querySelectorAll('[data-act]').forEach((c) => c.onchange = async () => {
      try { await remote.activarEncuestador(c.dataset.act, c.checked); D.encuestadores.find((x) => x.id === c.dataset.act).activo = c.checked; } catch (e) { alert(e.message); c.checked = !c.checked; }
    });
  },

  verificacion(el) {
    const muestra = muestraVerificacion();
    const comp = D.encuestas.filter((r) => r.estado === 'completa');
    const meta = Math.ceil((comp.length * PCT_VERIFICAR) / 100);
    const conTel = comp.filter((r) => r.contacto);
    const res = (r) => (r.contacto && r.contacto.resultado) || 'pendiente';
    const hechas = comp.filter((r) => r.contacto && !['pendiente', 'no_contesto'].includes(res(r)));
    F.vf = F.vf ?? 'muestra';
    let lista = F.vf === 'muestra' ? comp.filter((r) => muestra.has(r.id) && ['pendiente', 'no_contesto'].includes(res(r)))
      : F.vf === 'todas' ? conTel : hechas;
    lista = [...lista].sort((a, b) => (res(a) === 'no_contesto' ? 1 : 0) - (res(b) === 'no_contesto' ? 1 : 0) || String(a.fin).localeCompare(String(b.fin)));
    const ETQ = { pendiente: 'Pendiente', no_contesto: 'No contestó', confirmada: 'Confirmada ✓', no_reconoce: 'No reconoce la visita', numero_falso: 'Número falso' };
    el.innerHTML = `<div class="kpi-fila v">
      <div class="kpi"><small>Meta de verificación</small><b>${fmt(hechas.length)} / ${fmt(meta)}</b><span>${PCT_VERIFICAR}% de ${fmt(comp.length)} completas</span>
        <div class="avance"><i style="width:${meta ? Math.min(100, (100 * hechas.length) / meta) : 0}%"></i></div></div>
      <div class="kpi"><small>Dieron teléfono</small><b>${fmt(comp.length ? (100 * conTel.length) / comp.length : 0, 0)}%</b><span>${fmt(conTel.length)} entrevistas</span></div>
      <div class="kpi"><small>Confirmadas</small><b>${fmt(hechas.filter((r) => res(r) === 'confirmada').length)}</b><span>la persona confirmó la visita</span></div>
      <div class="kpi"><small>Fallidas</small><b class="${hechas.some((r) => res(r) !== 'confirmada') ? 'neg' : ''}">${fmt(hechas.filter((r) => res(r) !== 'confirmada').length)}</b><span>no reconoce o número falso</span></div>
    </div>
    <div class="filtros"><label class="filtro">Ver<select id="vf">
      <option value="muestra" ${F.vf === 'muestra' ? 'selected' : ''}>Por llamar (muestra del ${PCT_VERIFICAR}%)</option>
      <option value="todas" ${F.vf === 'todas' ? 'selected' : ''}>Todas las que dieron teléfono</option>
      <option value="hechas" ${F.vf === 'hechas' ? 'selected' : ''}>Ya verificadas</option></select></label>
      <span class="nota">${fmt(lista.length)} en la lista</span></div>
    <section class="card"><p class="instr">Guion: «Buenas tardes, ¿hablo con <b>[nombre]</b>? Le llamo de la empresa de investigación para confirmar que hace unos días le hicieron una encuesta en su casa sobre la situación de Nuevo León. ¿Es correcto? ¿Más o menos cuánto duró? ¿Me confirma su edad?» No pregunte por sus respuestas ni por su voto.</p>
    <div class="scroll-x"><table class="tabla"><thead><tr><th>Folio</th><th>Encuestador</th><th>Fecha</th><th>Nombre</th><th>Teléfono</th><th>Para confirmar</th><th>Estado</th><th>Resultado</th></tr></thead><tbody>
    ${lista.map((r) => `<tr data-id="${r.id}"><td><b>${esc(r.folio)}</b></td><td>${esc(nomEnc(r.encuestador_id))}</td><td>${fecha(r.fin)}</td>
      <td>${esc(r.contacto.nombre || '—')}</td>
      <td>${r.contacto.telefono ? `<a class="tel" href="tel:${esc(r.contacto.telefono)}">📞 ${esc(r.contacto.telefono.replace(/(\d{2})(\d{4})(\d{4})/, '$1 $2 $3'))}</a>` : '<small>borrado</small>'}</td>
      <td><small>${r.sexo === 'H' ? 'Hombre' : 'Mujer'}, ${esc(r.edad)} años · ${r.duracion_seg ? fmt(r.duracion_seg / 60, 0) + ' min' : ''} · ${esc(r.respuestas?.F6_colonia && r.respuestas.F6_colonia !== 'ns' ? r.respuestas.F6_colonia : r.municipio)}</small></td>
      <td><span class="vres ${res(r)}">${ETQ[res(r)]}</span>${r.contacto.intentos ? ` <small>(${r.contacto.intentos} intento${r.contacto.intentos > 1 ? 's' : ''})</small>` : ''}</td>
      <td>${['pendiente', 'no_contesto'].includes(res(r)) ? `<div class="vbtns">
        <button class="btn chico ok" data-v="confirmada">✓ Confirmó</button><button class="btn chico" data-v="no_contesto">No contestó</button>
        <button class="btn chico mal" data-v="no_reconoce">No la reconoce</button><button class="btn chico mal" data-v="numero_falso">Número falso</button></div>`
        : `<small>${esc(r.contacto.nota || '')}</small>`}</td></tr>`).join('') || '<tr><td colspan="8">Nada pendiente en esta lista.</td></tr>'}
    </tbody></table></div>
    <p class="nota">La muestra toma ${PCT_VERIFICAR}% de las completas de <b>cada</b> encuestador, al azar, entre quienes dieron teléfono. Al registrar un resultado final se <b>borran el nombre y el teléfono</b>. «Confirmó» marca la entrevista como verificada; «No la reconoce» y «Número falso» la anulan.</p></section>`;
    el.querySelector('#vf').onchange = (e) => { F.vf = e.target.value; VISTAS.verificacion(el); };
    el.querySelectorAll('tr[data-id] [data-v]').forEach((b) => b.onclick = async () => {
      const r = D.encuestas.find((x) => x.id === b.closest('tr').dataset.id);
      const v = b.dataset.v;
      let nota = '';
      if (v !== 'no_contesto') nota = prompt(v === 'confirmada' ? 'Nota (opcional): ¿qué confirmó?' : 'Describe qué pasó en la llamada (obligatorio):', '') ?? null;
      if (nota === null) return;
      if (['no_reconoce', 'numero_falso'].includes(v) && !nota.trim()) return alert('Escribe qué pasó en la llamada.');
      try {
        const cambios = await remote.registrarLlamada(r.id, v, nota, perfil, r.contacto.intentos || 0);
        Object.assign(r.contacto, cambios);
        if (v === 'confirmada') { await remote.revisar(r.id, 'verificada', `Verificada por teléfono. ${nota}`.trim(), perfil); r.revision = 'verificada'; }
        if (['no_reconoce', 'numero_falso'].includes(v)) { await remote.revisar(r.id, 'anulada', `Verificación fallida (${ETQ[v]}): ${nota}`, perfil); r.revision = 'anulada'; }
        recalcular(); VISTAS.verificacion(el);
      } catch (e) { alert(e.message); }
    });
  },

  config(el) {
    const pond = D.config.ponderacion || A.PONDERACION_DEFECTO;
    const nse = D.config.nse_puntos || A.NSE_PLANTILLA;
    el.innerHTML = `<div class="grid2">
      ${tarjeta('Ponderación (porcentajes de la lista nominal)', `<textarea id="t-pond" rows="12" class="json">${esc(JSON.stringify(pond, null, 2))}</textarea>
        <p class="nota">Raking por sexo, grupo de edad y región. Sustituir por la distribución oficial de la lista nominal del INE en Nuevo León.</p>
        <button class="btn primario" id="g-pond">Guardar ponderación</button>`)}
      ${tarjeta('Tabla de puntos NSE (AMAI)', `<textarea id="t-nse" rows="12" class="json">${esc(JSON.stringify(nse, null, 2))}</textarea>
        <p class="nota">La app captura las 6 variables de la regla AMAI. Para calcular el nivel, captura aquí los puntos y cortes del documento oficial vigente de la AMAI (los valores <code>null</code> dejan el NSE sin calcular).</p>
        <button class="btn primario" id="g-nse">Guardar tabla NSE</button>`)}
      ${tarjeta('Secciones de la muestra', `<p class="nota">CSV con encabezados: <code>seccion,municipio,meta,H,M,18-29,30-44,45-59,60+</code> (los de cuota son opcionales). La región se asigna sola por municipio.</p>
        <input type="file" id="f-secs" accept=".csv,text/csv"><p class="nota">${D.secciones.length} secciones cargadas.</p>`)}
      ${tarjeta('Autollenado por liga · «Opinión Nuevo León 2027»', `
        <label class="chk"><input type="checkbox" id="c-auto" ${D.config.auto_activo === true ? 'checked' : ''}> Encuesta abierta (recibe respuestas)</label>
        <p class="nota">Cerrada, la liga muestra «La encuesta está cerrada por ahora».${MODO_PRACTICA ? ' (En la demostración siempre acepta respuestas.)' : ''}</p>
        <h4>Cuotas</h4>
        <textarea id="t-cuo" rows="9" class="json">${esc(JSON.stringify(D.config.cuotas_auto || { meta: 1200, sexo: pond.sexo, grupo_edad: pond.grupo_edad, region: pond.region }, null, 2))}</textarea>
        <p class="nota">Meta total y % de la lista nominal por sexo, edad y región. Cuando una celda llega a meta × % (+10%), a esas personas se les agradece y no cuentan.</p>
        <button class="btn primario" id="g-cuo">Guardar cuotas</button>
        <h4>Ligas con origen</h4>
        <p class="nota">Use una liga distinta por anuncio o canal para saber de dónde llega cada respuesta (columna «origen»).</p>
        <div class="fila"><input id="in-ori" placeholder="ej. fb_amm_jovenes" style="flex:1"><button class="btn" id="b-liga">Generar liga</button></div>
        <p class="nota" id="liga-out"></p>`)}
      ${MODO_PRACTICA ? tarjeta('Datos de prueba (modo práctica)', `<p class="nota">Genera entrevistas ficticias al azar para probar el panel. No son resultados reales.</p>
        <div class="fila"><button class="btn" id="b-gen">Generar 300 de prueba</button><button class="btn" id="b-del">Borrar todo</button></div>`) : ''}
    </div>`;
    const guardarJSON = async (id, clave) => {
      try { const v = JSON.parse(el.querySelector(id).value); await remote.guardarConfig(clave, v); D.config[clave] = v; recalcular(); alert('Guardado.'); } catch (e) { alert(`Error: ${e.message}`); }
    };
    el.querySelector('#g-pond').onclick = () => guardarJSON('#t-pond', 'ponderacion');
    el.querySelector('#g-nse').onclick = () => guardarJSON('#t-nse', 'nse_puntos');
    el.querySelector('#g-cuo').onclick = () => guardarJSON('#t-cuo', 'cuotas_auto');
    el.querySelector('#c-auto').onchange = async (e) => {
      try { await remote.guardarConfig('auto_activo', e.target.checked); D.config.auto_activo = e.target.checked; } catch (x) { alert(x.message); e.target.checked = !e.target.checked; }
    };
    el.querySelector('#b-liga').onclick = () => {
      const o = el.querySelector('#in-ori').value.trim().toLowerCase().replace(/[^a-z0-9_\-.]/g, '_').slice(0, 60);
      if (!o) return;
      const url = new URL('responder.html', location.href); url.searchParams.set('o', o);
      el.querySelector('#liga-out').innerHTML = `<code>${esc(url.href)}</code>`;
      navigator.clipboard?.writeText(url.href).catch(() => {});
    };
    el.querySelector('#f-secs').onchange = async (e) => {
      const txt = await e.target.files[0].text();
      const { MUNICIPIOS, regionDe } = await import('./catalogos.js');
      const lineas = txt.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
      const cab = lineas.shift().split(',').map((x) => x.trim());
      const filas = []; const errores = [];
      lineas.forEach((l, i) => {
        const c = l.split(','); const o = {}; cab.forEach((h, j) => { o[h] = (c[j] || '').trim(); });
        if (!MUNICIPIOS.some((m) => m.nombre === o.municipio)) errores.push(`Fila ${i + 2}: municipio «${o.municipio}» no reconocido`);
        const cuotas = {}; ['H', 'M', '18-29', '30-44', '45-59', '60+'].forEach((k) => { if (o[k]) cuotas[k] = Number(o[k]); });
        filas.push({ seccion: Number(o.seccion), municipio: o.municipio, region: regionDe(o.municipio), meta: Number(o.meta) || ENTREVISTAS_POR_SECCION, cuotas });
      });
      if (errores.length) return alert(errores.slice(0, 10).join('\n'));
      try { await remote.importarSecciones(filas); D.secciones = filas; alert(`${filas.length} secciones importadas.`); VISTAS.config(el); } catch (x) { alert(x.message); }
    };
    if (MODO_PRACTICA) {
      el.querySelector('#b-gen').onclick = async () => { const { generarPrueba } = await import('./demo.js'); await generarPrueba(300); cargar(); };
      el.querySelector('#b-del').onclick = async () => { if (!confirm('¿Borrar todas las entrevistas de práctica?')) return; const { borrarPrueba } = await import('./demo.js'); await borrarPrueba(); cargar(); };
    }
  },
};

// ------------------------------------------------------------ detalle
function detalle(id, alCerrar) {
  const r = D.encuestas.find((x) => x.id === id); if (!r) return;
  const R = r.respuestas || {};
  const porBloque = {};
  A.DIC.filter((d) => !d.secreto && R[d.key] !== undefined).forEach((d) => (porBloque[d.bloque] = porBloque[d.bloque] || []).push(d));
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="card detalle">
    <div class="graf-tit"><h3>Folio ${esc(r.folio)}</h3><button class="btn chico" data-x>Cerrar</button></div>
    <div class="meta-grid">
      <div><small>Estado</small><b>${esc(r.estado)}</b></div><div><small>Encuestador</small><b>${esc(nomEnc(r.encuestador_id))}</b></div>
      <div><small>Sección / municipio</small><b>${esc(r.seccion)} · ${esc(r.municipio)}</b></div><div><small>Fecha</small><b>${fecha(r.inicio)} – ${r.fin ? new Date(r.fin).toLocaleTimeString('es-MX', { timeStyle: 'short' }) : ''}</b></div>
      <div><small>Duración</small><b>${r.duracion_seg ? fmt(r.duracion_seg / 60, 1) + ' min' : ''}</b></div>
      <div><small>GPS</small><b>${r.lat ? `<a target="_blank" rel="noopener" href="https://www.google.com/maps?q=${r.lat},${r.lng}">${fmt(r.lat, 5)}, ${fmt(r.lng, 5)}</a> ±${r.gps_precision} m` : 'sin GPS'}</b></div>
    </div>
    ${Object.entries(porBloque).map(([b, ds]) => `<h4>${esc(BLOQUES[b] || b)}</h4><table class="tabla resp">${ds.map((d) =>
      `<tr><td>${esc(d.key)}</td><td>${esc(d.texto)}</td><td><b>${esc([].concat(R[d.key]).map((v) => A.etiquetaValor(d.key, v)).join(', '))}</b>${R[`${d.key}_otro`] ? ` — «${esc(R[`${d.key}_otro`])}»` : ''}</td></tr>`).join('')}</table>`).join('')}
    ${D.verVotos && r.voto && Object.keys(r.voto).length ? `<h4>Boleta secreta</h4><button class="btn chico" id="ver-voto">Mostrar voto</button><table class="tabla resp" id="tab-voto" hidden>
      ${Object.entries(r.voto).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(A.textoDe(k))}</td><td><b>${esc(A.etiquetaValor(k, v))}</b></td></tr>`).join('')}</table>` : ''}
    <h4>Calidad</h4>
    <div class="meta-grid">
      <div><small>Segundos por pregunta</small><b class="${r.calidad?.seg_por_pregunta != null && r.calidad.seg_por_pregunta < SEG_POR_PREGUNTA_MIN ? 'neg' : ''}">${fmt(r.calidad?.seg_por_pregunta, 1)}</b></div>
      <div><small>Respuestas = 1.ª opción</small><b class="${r.calidad?.pct_primera > PCT_PRIMERA_MAX ? 'neg' : ''}">${r.calidad?.pct_primera != null ? r.calidad.pct_primera + '%' : '—'}</b></div>
      <div><small>Tiempo en boletas</small><b class="${R.D_seg != null && R.D_seg < BOLETA_SEG_MIN ? 'neg' : ''}">${R.D_seg != null ? R.D_seg + ' s' : '—'}</b></div>
      <div><small>Pantallas en &lt;1.5 s</small><b>${r.calidad?.pct_rapidas != null ? r.calidad.pct_rapidas + '%' : '—'}</b></div>
      <div><small>Teléfono de verificación</small><b>${r.contacto ? (r.contacto.resultado && r.contacto.resultado !== 'pendiente' ? esc(r.contacto.resultado.replace('_', ' ')) : 'sí, pendiente') : 'no dio'}</b></div>
    </div>
    ${(() => { const al = calcularAlertas().filter((a) => a[0].id === r.id); return al.length ? `<ul class="alertas-det">${al.map((a) => `<li class="${a[2]}">${esc(a[1])}</li>`).join('')}</ul>` : ''; })()}
    <h4>Sección electoral</h4>
    <p class="nota">Asignada: <b>${esc(r.seccion ?? '—')}</b> · ${esc(A.etiquetaValor('seccion_origen', R.seccion_origen || ''))}
      ${R.F6_colonia ? ` · colonia «${esc(R.F6_colonia === 'ns' ? 'no la dijo' : R.F6_colonia)}»` : ''}
      ${R.seccion_candidatas ? ` · posibles por colonia: ${esc(R.seccion_candidatas.join(', '))}` : ''}${R.seccion_gps ? ` · por GPS: ${esc(R.seccion_gps)}` : ''}</p>
    <div class="fila"><input id="nueva-sec" inputmode="numeric" placeholder="Corregir sección" style="max-width:180px;min-height:44px;padding:6px 10px;border:1.5px solid var(--line);border-radius:10px">
      <button class="btn chico" id="b-sec">Guardar sección</button></div>
    <h4>Revisión de supervisión</h4>
    <label>Nota<textarea id="nota" rows="2">${esc(r.revision_nota || '')}</textarea></label>
    <div class="fila"><button class="btn" data-rev="verificada">✓ Verificada</button><button class="btn" data-rev="anulada">✗ Anular</button><button class="btn" data-rev="pendiente">Dejar pendiente</button></div>
  </div>`;
  document.body.appendChild(m);
  const cerrar = () => { m.remove(); alCerrar && alCerrar(); };
  m.onclick = (e) => { if (e.target === m || e.target.hasAttribute('data-x')) cerrar(); };
  m.querySelector('#b-sec').onclick = async () => {
    const s = Number(m.querySelector('#nueva-sec').value.trim());
    if (!s) return alert('Escribe el número de sección.');
    const { cargarGeo, existeSeccion, municipioDeSeccion } = await import('./geo.js');
    await cargarGeo();
    if (!existeSeccion(s)) return alert(`La sección ${s} no existe en la cartografía del INE de Nuevo León.`);
    const mun = municipioDeSeccion(s);
    const { regionDe } = await import('./catalogos.js');
    const respuestas = { ...R, seccion_origen: 'manual', seccion_original: R.seccion_original ?? r.seccion };
    try {
      await remote.corregirSeccion(r.id, { seccion: s, municipio: mun, region: regionDe(mun), respuestas });
      Object.assign(r, { seccion: s, municipio: mun, region: regionDe(mun), respuestas }); recalcular(); cerrar();
    } catch (e) { alert(e.message); }
  };
  const vv = m.querySelector('#ver-voto'); if (vv) vv.onclick = () => { m.querySelector('#tab-voto').hidden = false; vv.remove(); };
  m.querySelectorAll('[data-rev]').forEach((b) => b.onclick = async () => {
    const nota = m.querySelector('#nota').value.trim();
    if (b.dataset.rev === 'anulada' && !nota) return alert('Escribe el motivo en la nota antes de anular.');
    try { await remote.revisar(r.id, b.dataset.rev, nota, perfil); r.revision = b.dataset.rev; r.revision_nota = nota; recalcular(); cerrar(); } catch (e) { alert(e.message); }
  });
}

// ------------------------------------------------------------ mapa
function pintarMapa(E) {
  const div = document.getElementById('mapa'); if (!div || !window.L) return;
  if (mapa) { mapa.remove(); mapa = null; }
  mapa = window.L.map(div).setView([25.68, -100.31], 9);
  window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(mapa);
  const col = { completa: '#1d7a46', rechazo: '#b42318', no_elegible: '#8a96a6', incompleta: '#b4580a' };
  const pts = [];
  E.filter((r) => r.lat).forEach((r) => {
    pts.push([r.lat, r.lng]);
    window.L.circleMarker([r.lat, r.lng], { radius: 5, color: '#fff', weight: 1.5, fillColor: col[r.estado], fillOpacity: 0.9 })
      .bindTooltip(`${esc(r.folio)} · ${esc(r.estado)} · ${esc(nomEnc(r.encuestador_id))}`).addTo(mapa);
  });
  if (pts.length) mapa.fitBounds(pts, { padding: [20, 20], maxZoom: 13 });
  const ley = window.L.control({ position: 'bottomright' });
  ley.onAdd = () => { const d = window.L.DomUtil.create('div', 'leyenda'); d.innerHTML = Object.entries(col).map(([k, c]) => `<span><i style="background:${c}"></i>${k.replace('_', ' ')}</span>`).join(''); return d; };
  ley.addTo(mapa);
}

// ------------------------------------------------------------ arranque
(async () => {
  perfil = remote.perfilLocal();
  if (MODO_PRACTICA) { perfil = perfil || await remote.login('Demo'); perfil.rol = 'admin'; return cargar(); }
  if (!perfil || !['supervisor', 'admin'].includes(perfil.rol)) return vistaLogin();
  const { data } = await remote.sb().auth.getSession();
  if (!data.session) return vistaLogin('Tu sesión venció, vuelve a entrar.');
  cargar();
})();

