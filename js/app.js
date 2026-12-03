// =====================================================================
// App del encuestador: inicio, punto de levantamiento, entrevista y
// bloque secreto de boleta. Funciona sin internet; sube cuando hay red.
// =====================================================================
import { APP_VERSION, MODO_PRACTICA, ENTREVISTAS_POR_SECCION } from './config.js';
import { MUNICIPIOS, PERSONAJES, FRASES, regionDe, REGIONES } from './catalogos.js';
import { construirPantallas, pasosSecretos, BLOQUES } from './cuestionario.js';
import * as store from './store.js';
import * as remote from './remote.js';
import { htmlBoletaPartidos, htmlBoletaEscenario, htmlRechazo, htmlSeguridad, URNA_SVG } from './boleta.js';
import * as geo from './geo.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const barajar = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const NS = { v: 'ns', t: 'NS/NC' };

let perfil = null;
let E = null;            // entrevista en curso
let pantallas = [];
let timerInt = null;
let wakeLock = null;

// ---------------------------------------------------------------- utilidades UI
function toast(msg, tipo = '') {
  const t = document.createElement('div');
  t.className = `toast ${tipo}`; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('fuera'), 2600);
  setTimeout(() => t.remove(), 3200);
}

function cabecera(extra = '') {
  const online = navigator.onLine;
  return `<header class="top">
    <div class="top-tit">Encuesta NL 2027 ${MODO_PRACTICA ? '<span class="badge practica">MODO PRÁCTICA</span>' : ''}</div>
    <div class="top-der">${extra}<span class="red ${online ? 'on' : 'off'}" title="${online ? 'Con conexión' : 'Sin conexión'}">${online ? '● En línea' : '○ Sin red'}</span></div>
  </header>`;
}

// ---------------------------------------------------------------- login
function vistaLogin(error = '') {
  $app.innerHTML = `${cabecera()}
  <main class="centro">
    <form class="card login" id="f-login" autocomplete="on">
      <h1>Entrar</h1>
      ${MODO_PRACTICA ? '<p class="aviso"><b>Versión de demostración.</b> Escriba cualquier nombre para entrar. Las entrevistas de prueba se guardan solo en este teléfono.</p>' : ''}
      <label>Usuario<input name="u" required autocapitalize="none" autocomplete="username" inputmode="text"></label>
      ${MODO_PRACTICA ? '' : '<label>Contraseña<input name="p" type="password" required autocomplete="current-password"></label>'}
      ${error ? `<p class="error">${esc(error)}</p>` : ''}
      <button class="btn primario grande" type="submit">Entrar</button>
      <p class="nota">Versión ${APP_VERSION}</p>
    </form>
  </main>`;
  document.getElementById('f-login').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const b = ev.target.querySelector('button'); b.disabled = true; b.textContent = 'Entrando…';
    try { perfil = await remote.login(f.get('u'), f.get('p')); vistaInicio(); } catch (e) { vistaLogin(e.message); }
  };
}

// ---------------------------------------------------------------- inicio
async function vistaInicio() {
  const punto = store.pref.get('punto');
  const pend = MODO_PRACTICA ? 0 : await store.contar('pendientes');
  const hoy = new Date().toDateString();
  const locales = MODO_PRACTICA ? (await store.todos('practica')).filter((r) => !r.prueba)
    : [...await store.todos('pendientes'), ...await store.todos('enviadas')];
  const deHoy = locales.filter((r) => r.fin && new Date(r.fin).toDateString() === hoy);
  const enCurso = store.pref.get('en_curso');
  const esStaff = ['supervisor', 'admin'].includes(perfil.rol);

  $app.innerHTML = `${cabecera(`<button class="btn-link" id="b-salir">Salir</button>`)}
  <main class="inicio">
    <section class="card saludo"><div><small>Encuestador</small><h2>${esc(perfil.nombre)}</h2></div>
      ${esStaff ? `<a class="btn" href="admin.html">Panel de análisis</a>` : ''}</section>

    ${enCurso ? `<section class="card alerta"><b>Hay una entrevista sin terminar</b> (folio ${esc(enCurso.folio)}).
      <div class="fila"><button class="btn primario" id="b-reanudar">Reanudar</button><button class="btn" id="b-descartar">Guardar como incompleta</button></div></section>` : ''}

    <section class="card">
      <div class="card-tit">Zona de trabajo <button class="btn-link" id="b-punto">${punto ? 'Cambiar' : 'Definir'}</button></div>
      ${punto ? `<div class="punto"><div><small>Municipio</small><b>${esc(punto.municipio)}</b></div><div><small>Colonia</small><b>${esc(punto.colonia || 'Ubicación actual')}</b></div></div>
        <div id="cuotas" class="cuotas cargando">Cargando cuotas…</div>`
        : '<p class="nota">Indica dónde vas a levantar: con tu ubicación o con municipio y colonia.</p>'}
    </section>

    <button class="btn primario enorme" id="b-nueva" ${punto ? '' : 'disabled'}>Iniciar entrevista</button>

    <section class="card">
      <div class="card-tit">Mis entrevistas</div>
      <div class="kpis">
        <div><b>${deHoy.filter((r) => r.estado === 'completa').length}</b><small>completas hoy</small></div>
        <div><b>${deHoy.filter((r) => r.estado !== 'completa').length}</b><small>rechazos / no elegibles hoy</small></div>
        <div class="${pend ? 'pend' : ''}"><b id="k-pend">${MODO_PRACTICA ? '—' : pend}</b><small>por subir</small></div>
        <div><b id="k-total">…</b><small>completas en total</small></div>
      </div>
      ${MODO_PRACTICA ? '' : `<button class="btn" id="b-sync">Sincronizar ahora</button><p class="nota" id="sync-msg"></p>`}
    </section>
    <p class="nota version">Versión ${APP_VERSION}</p>
  </main>`;

  document.getElementById('b-salir').onclick = async () => {
    if (!MODO_PRACTICA && (await store.contar('pendientes')) > 0) {
      if (!confirm('Tienes entrevistas sin subir. Si sales, se quedan guardadas en este dispositivo y subirán cuando vuelvas a entrar. ¿Salir?')) return;
    }
    await remote.logout(); perfil = null; vistaLogin();
  };
  document.getElementById('b-punto').onclick = vistaPunto;
  document.getElementById('b-nueva').onclick = iniciarEntrevista;
  if (enCurso) {
    document.getElementById('b-reanudar').onclick = () => reanudar(enCurso);
    document.getElementById('b-descartar').onclick = async () => { E = enCurso; pantallas = construirPantallas(E.rot); await finalizar('incompleta'); };
  }
  const bs = document.getElementById('b-sync');
  if (bs) bs.onclick = () => sincronizarUI(true);

  remote.miAvance().then((a) => { const k = document.getElementById('k-total'); if (k) k.textContent = a ? (a.completa || 0) : '—'; });
  if (punto) pintarCuotas(punto);
  if (!MODO_PRACTICA && pend) sincronizarUI(false);
}

async function pintarCuotas(punto) {
  const el = document.getElementById('cuotas'); if (!el) return;
  const c = await remote.cuotasSeccion(Number(punto.seccion));
  const secs = await remote.secciones();
  const s = secs.find((x) => Number(x.seccion) === Number(punto.seccion));
  const meta = (s && s.meta) || ENTREVISTAS_POR_SECCION;
  const q = Object.assign({ H: meta / 2, M: meta / 2, '18-29': 3, '30-44': 4, '45-59': 3, '60+': 2 }, (s && s.cuotas) || {});
  const celda = (k, t) => { const v = c[k] || 0; const lleno = v >= q[k]; return `<div class="${lleno ? 'llena' : ''}"><small>${t}</small><b>${v}/${q[k]}</b></div>`; };
  el.classList.remove('cargando');
  el.innerHTML = `<div class="cuota-total"><b>${c.total}</b> de ${meta} completas en esta zona</div>
    <div class="cuota-grid">${celda('H', 'Hombres')}${celda('M', 'Mujeres')}${celda('18-29', '18–29')}${celda('30-44', '30–44')}${celda('45-59', '45–59')}${celda('60+', '60+')}</div>
    <small class="nota">Conteo: ${esc(c.fuente)}</small>`;
  return { c, q };
}

async function sincronizarUI(manual) {
  const msg = document.getElementById('sync-msg');
  if (msg) msg.textContent = 'Subiendo…';
  const r = await remote.sincronizar();
  const kp = document.getElementById('k-pend'); if (kp) kp.textContent = r.pendientes;
  if (msg) {
    msg.textContent = r.error ? `No se pudo subir: ${r.error}. Se reintentará sola.`
      : r.enviadas ? `Se subieron ${r.enviadas} entrevistas.` : (r.pendientes ? '' : 'Todo está al día.');
  }
  if (manual && !r.error && r.enviadas) toast(`${r.enviadas} entrevistas enviadas`, 'ok');
}

// ---------------------------------------------------------------- zona de trabajo
// Solo municipio y colonia (o la ubicación). La sección electoral se deduce
// sin mostrarse: el encuestador nunca la ve ni la escribe.
const listaColonias = () => '';   // (reemplazado por selectorColonia; se deja para compatibilidad)

// ---------------------------------------------------------------- selector de colonia
// Lista desplegable propia (el <datalist> nativo no funciona bien en iPhone).
// Se abre al tocar el campo, filtra mientras se escribe (sin importar acentos)
// y muestra primero las colonias cercanas si hay GPS.
const normTxt = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

function selectorColonia(input, { municipio, cercanas = () => [], onElegir = () => {} }) {
  const caja = document.createElement('div');
  caja.className = 'lista-col'; caja.hidden = true;
  input.insertAdjacentElement('afterend', caja);
  input.setAttribute('autocomplete', 'off'); input.setAttribute('autocorrect', 'off');
  input.setAttribute('spellcheck', 'false'); input.removeAttribute('list');
  let abierta = false;

  const item = (n, extra = '') => `<button type="button" class="col-item ${extra}" data-n="${esc(n)}">${esc(n)}</button>`;
  const pintar = () => {
    const mun = municipio();
    const todas = geo.coloniasDe(mun).map((c) => c.nombre);
    if (!mun) { caja.innerHTML = '<div class="col-vacio">Primero elija el municipio.</div>'; return; }
    const q = normTxt(input.value);
    let html = '';
    if (!q) {
      const cerca = cercanas().filter((n) => todas.includes(n));
      if (cerca.length) html += `<div class="col-tit">📍 Cerca de usted</div>${cerca.map((n) => item(n, 'cerca')).join('')}`;
      html += `<div class="col-tit">Todas las colonias de ${esc(mun)} (${todas.length})</div>${todas.slice(0, 120).map((n) => item(n)).join('')}`;
      if (todas.length > 120) html += '<div class="col-vacio">Escriba para buscar entre todas…</div>';
    } else {
      // primero las que empiezan con lo escrito (en cualquier palabra), luego las que lo contienen
      const pal = (n) => normTxt(n).split(/[\s.,()-]+/);
      const empieza = todas.filter((n) => normTxt(n).startsWith(q) || pal(n).some((w) => w.startsWith(q)));
      const contiene = todas.filter((n) => !empieza.includes(n) && normTxt(n).includes(q));
      const res = [...empieza, ...contiene].slice(0, 60);
      html = res.length ? res.map((n) => item(n)).join('')
        : '<div class="col-vacio">No aparece en el catálogo del INE. Revise cómo se escribe o déjela así.</div>';
    }
    caja.innerHTML = html;
  };
  const abrir = () => {
    abierta = true; pintar(); caja.hidden = false; caja.scrollTop = 0;
    // en celular, subir el campo para que el teclado no tape la lista
    setTimeout(() => input.scrollIntoView({ block: 'start', behavior: 'smooth' }), 250);
  };
  const cerrar = () => { abierta = false; caja.hidden = true; };
  input.addEventListener('focus', abrir);
  input.addEventListener('click', () => { if (!abierta) abrir(); });
  input.addEventListener('input', () => { if (!abierta) abrir(); else pintar(); });
  input.addEventListener('blur', () => setTimeout(cerrar, 200));
  // pointerdown se dispara antes del blur: así el toque en la lista sí cuenta
  caja.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.col-item'); if (!b) return;
    e.preventDefault();
    input.value = b.dataset.n; cerrar(); input.blur();
    onElegir(b.dataset.n);
  });
  return { refrescar: () => { if (abierta) pintar(); }, cerrar };
}

async function vistaPunto() {
  await geo.cargarGeo();
  const punto = store.pref.get('punto') || {};
  const muestra = await remote.secciones();
  let st = { seccion: punto.seccion || null, municipio: punto.municipio || '', colonia: punto.colonia || '', origen: punto.origen || '' };

  $app.innerHTML = `${cabecera()}
  <main class="centro"><form class="card" id="f-punto">
    <h2>Zona de trabajo</h2>
    <p class="nota">¿Dónde va a levantar hoy? Use su ubicación o escriba municipio y colonia.</p>
    <button type="button" class="btn primario grande" id="b-gps">📍 Usar mi ubicación</button>
    <p class="nota" id="gps-msg"></p>
    <div class="separador"><span>o</span></div>
    <label>Municipio<select name="municipio"><option value="">— Elegir —</option>
      ${MUNICIPIOS.map((m) => `<option ${m.nombre === st.municipio ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></label>
    <label for="in-colz">Colonia</label><div class="col-wrap"><input id="in-colz" name="colonia" value="${esc(st.colonia)}" placeholder="Toque para ver la lista o escriba…"></div>
    <div id="sugeridas"></div>
    <div id="res-zona" class="res-sec"></div>
    <div class="fila"><button type="button" class="btn" id="b-cancel">Cancelar</button><button class="btn primario" type="submit">Guardar</button></div>
  </form></main>`;
  const f = document.getElementById('f-punto');
  const res = document.getElementById('res-zona');
  const enMuestra = (s) => !muestra.length || muestra.some((x) => Number(x.seccion) === Number(s));

  const pintarRes = () => {
    res.innerHTML = st.seccion ? `<div class="sec-ok"><small>Zona lista ${st.origen === 'gps' ? '(por ubicación)' : ''}</small>
      <b class="zona-txt">${esc(st.colonia || 'Ubicación actual')}</b><small>${esc(st.municipio)}</small></div>` : '';
  };

  const porColonia = () => {
    const c = geo.buscarColonia(f.municipio.value, f.colonia.value);
    st.municipio = f.municipio.value; st.colonia = c ? c.nombre : f.colonia.value.trim();
    if (!c) { st.seccion = null; res.innerHTML = f.colonia.value.trim().length > 2 ? '<p class="nota">Elija una colonia de la lista.</p>' : ''; return; }
    // Si la colonia abarca varias secciones, se prefiere la que esté en la muestra.
    st.seccion = c.secciones.find(enMuestra) || c.secciones[0];
    st.origen = 'colonia';
    pintarRes();
  };
  let cercaZona = [];
  selectorColonia(f.colonia, { municipio: () => f.municipio.value, cercanas: () => cercaZona, onElegir: porColonia });
  f.municipio.onchange = () => { f.colonia.value = ''; st.seccion = null; cercaZona = []; document.getElementById('sugeridas').innerHTML = ''; pintarRes(); };
  f.colonia.oninput = porColonia; f.colonia.onchange = porColonia;
  pintarRes();

  document.getElementById('b-gps').onclick = () => {
    const msg = document.getElementById('gps-msg');
    if (!navigator.geolocation) { msg.textContent = 'Este dispositivo no tiene GPS disponible.'; return; }
    msg.textContent = 'Buscando ubicación…';
    navigator.geolocation.getCurrentPosition((p) => {
      const r = geo.seccionPorPunto(p.coords.latitude, p.coords.longitude);
      if (!r) { msg.textContent = 'La ubicación no cae dentro de Nuevo León. Escriba municipio y colonia.'; return; }
      msg.textContent = `Ubicación encontrada (±${Math.round(p.coords.accuracy)} m)${p.coords.accuracy > 250 ? '. Precisión baja: confirme la colonia.' : ''}`;
      st = { seccion: r.seccion, municipio: r.municipio, colonia: '', origen: 'gps' };
      f.municipio.value = r.municipio;
      const cols = geo.coloniasDeSeccion(r.municipio, r.seccion); cercaZona = cols;
      f.colonia.value = cols.length === 1 ? cols[0] : ''; st.colonia = f.colonia.value;
      const sug = document.getElementById('sugeridas');
      sug.innerHTML = cols.length > 1 ? `<p class="nota">Colonias de aquí (toque una):</p><div class="chips">${cols.map((c) => `<button type="button" class="chip">${esc(c)}</button>`).join('')}</div>` : '';
      sug.querySelectorAll('.chip').forEach((b) => b.onclick = () => { f.colonia.value = b.textContent; st.colonia = b.textContent; sug.querySelectorAll('.chip').forEach((x) => x.classList.toggle('sel', x === b)); pintarRes(); });
      pintarRes();
    }, (e) => { msg.textContent = e.code === 1 ? 'Permiso de ubicación negado. Actívelo en el navegador o escriba la colonia.' : 'No se pudo obtener la ubicación. Escriba la colonia.'; },
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  };

  document.getElementById('b-cancel').onclick = vistaInicio;
  f.onsubmit = (ev) => {
    ev.preventDefault();
    if (!st.seccion) return toast('Use su ubicación o elija municipio y colonia de la lista');
    if (!enMuestra(st.seccion) && !confirm('Esta colonia no está en la lista de zonas asignadas para la encuesta.\n\nLas entrevistas hechas aquí no cuentan para la muestra. Confirme con su supervisor antes de levantar.\n\n¿Usarla de todos modos?')) return;
    store.pref.set('punto', { ...st, region: regionDe(st.municipio) });
    vistaInicio();
  };
}

// ---------------------------------------------------------------- entrevista
function siguienteFolio() {
  const n = (store.pref.get('contador', 0) || 0) + 1;
  store.pref.set('contador', n);
  return `${perfil.usuario}-${String(n).padStart(4, '0')}`.toUpperCase();
}

function capturarGPS() {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition((p) => {
    if (!E) return;
    E.gps = { lat: p.coords.latitude, lng: p.coords.longitude, precision: Math.round(p.coords.accuracy) };
    persistir();
  }, () => { if (E) { E.gps = E.gps || null; } }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
}

async function pedirWakeLock() {
  try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch (_) { /* */ }
}

function iniciarEntrevista() {
  const punto = store.pref.get('punto');
  E = {
    id: store.uuid(), folio: siguienteFolio(), inicio: new Date().toISOString(),
    seccion: punto.seccion, municipio: punto.municipio, region: punto.region,
    rot: {
      B: barajar(PERSONAJES.map((p) => p.k)),
      T3: barajar(FRASES.map((f) => f.k)),
      E1: barajar(['honesto', 'experiencia', 'economia', 'cercano', 'no_politico', 'seguridad', 'federal']),
      C1: barajar(['MORENA', 'PAN', 'PRI', 'MC', 'PVEM', 'PT', 'SOMOS']),
    },
    r: {}, voto: {}, hist: [], idx: 0, gps: null,
  };
  pantallas = construirPantallas(E.rot);
  persistir(); capturarGPS(); pedirWakeLock();
  render();
}

function reanudar(guardada) {
  E = guardada; pantallas = construirPantallas(E.rot);
  while (E.idx < pantallas.length - 1 && !aplica(pantallas[E.idx])) E.idx++;
  if (!E.gps) capturarGPS();
  pedirWakeLock(); render();
}

const persistir = () => { if (E) store.pref.set('en_curso', E); };

/** Sección de la entrevista (no se muestra al encuestador): GPS > colonia > zona de trabajo. */
function resolverSeccionEntrevista() {
  const mun = E.r.F5 || E.municipio;
  const col = E.r.F6_colonia && E.r.F6_colonia !== 'ns' ? geo.buscarColonia(mun, E.r.F6_colonia) : null;
  return geo.resolverSeccion({ gps: E.gps, colonia: col, punto: E.seccion });
}
const seccionActual = () => resolverSeccionEntrevista().seccion || E.seccion;
// La boleta ya depositada (o rechazada) nunca se vuelve a mostrar.
const aplica = (p) => (p.tipo === 'secreto' ? !E.r.D_estado : (!p.si || p.si(E.r)));

function avanzar() {
  const p = pantallas[E.idx];
  // tiempo en esta pantalla (se acumula si el encuestador regresa)
  E.tiempos = E.tiempos || {};
  const seg = E._t0 ? (Date.now() - E._t0) / 1000 : 0;
  E.tiempos[p.id] = Math.round(((E.tiempos[p.id] || 0) + seg) * 10) / 10;
  E._t0 = null;
  const fin = p.termina && p.termina(E.r);
  if (fin) return finalizar(fin);
  E.hist.push(E.idx);
  let i = E.idx + 1;
  while (i < pantallas.length && !aplica(pantallas[i])) i++;
  if (i >= pantallas.length) return finalizar('completa');
  E.idx = i; persistir(); render();
}

function retroceder() {
  while (E.hist.length) {
    const i = E.hist.pop();
    if (pantallas[i].tipo === 'secreto') continue;   // la boleta no se puede reabrir
    if (!aplica(pantallas[i])) continue;
    E.idx = i; persistir(); render(); return;
  }
}

function reloj() {
  clearInterval(timerInt);
  const el = () => document.getElementById('reloj');
  const tick = () => { const s = Math.floor((Date.now() - new Date(E.inicio)) / 1000); if (el()) el().textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  tick(); timerInt = setInterval(tick, 1000);
}

function render() {
  const p = pantallas[E.idx];
  const visibles = pantallas.filter(aplica);
  const pos = visibles.indexOf(p);
  const pct = Math.round((pos / visibles.length) * 100);
  const atras = E.hist.some((i) => pantallas[i].tipo !== 'secreto');
  E._t0 = Date.now();

  $app.innerHTML = `${cabecera(`<span class="reloj" id="reloj"></span><button class="btn-link menu" id="b-menu" aria-label="Opciones">⋯</button>`)}
  <div class="progreso"><i style="width:${pct}%"></i></div>
  <main class="pregunta-wrap">
    <div class="bloque-tag">${esc(BLOQUES[p.bloque] || '')}${p.sub ? ` · ${esc(p.sub)}` : ''}<span>${esc(p.key || p.id)}</span></div>
    <div id="cuerpo"></div>
  </main>
  <footer class="nav">
    <button class="btn" id="b-atras" ${atras ? '' : 'disabled'}>← Atrás</button>
    <span class="folio">Folio ${esc(E.folio)}</span>
    <button class="btn primario" id="b-sig" hidden>Siguiente →</button>
  </footer>`;
  reloj();
  document.getElementById('b-atras').onclick = retroceder;
  document.getElementById('b-menu').onclick = menuEntrevista;
  const cuerpo = document.getElementById('cuerpo');
  const sig = document.getElementById('b-sig');
  const R = RENDER[p.tipo];
  R(p, cuerpo, sig);
  window.scrollTo(0, 0);
}

function menuEntrevista() {
  const d = document.createElement('div');
  d.className = 'modal';
  d.innerHTML = `<div class="card"><h3>Entrevista ${esc(E.folio)}</h3>
    <button class="btn" data-a="incompleta">Terminar aquí (guardar como incompleta)</button>
    <button class="btn" data-a="rechazo">El entrevistado abandonó: registrar rechazo</button>
    <button class="btn primario" data-a="cerrar">Seguir con la entrevista</button></div>`;
  document.body.appendChild(d);
  d.onclick = async (ev) => {
    const a = ev.target.dataset.a; if (!a && ev.target !== d) return;
    d.remove();
    if (a === 'incompleta' || a === 'rechazo') {
      if (confirm('¿Seguro? La entrevista se cerrará.')) { E.r.abandono_en = pantallas[E.idx].id; finalizar(a); }
    }
  };
}

// ---------- botones de opciones ----------
function botones(opciones, valor, { ns = true, multi = false } = {}) {
  const sel = (v) => (multi ? (valor || []).includes(v) : valor === v);
  return `<div class="opciones ${opciones.length > 6 ? 'muchas' : ''}">
    ${opciones.map((x) => `<button type="button" class="op ${sel(x.v) ? 'sel' : ''}" data-v="${esc(x.v)}">${esc(x.t)}</button>`).join('')}
  </div>${ns ? `<button type="button" class="op ns ${sel('ns') ? 'sel' : ''}" data-v="ns">NS/NC <small>(no leer)</small></button>` : ''}`;
}

function encabezadoPregunta(p) {
  let h = '';
  if (p.presentacion) {
    h += `<div class="presentacion"><b>Leer textual:</b> «Buenos días/tardes. Mi nombre es <b>${esc(perfil.nombre)}</b> y trabajo para una empresa de investigación.
    Estamos haciendo un estudio de opinión sobre la situación de Nuevo León. La entrevista dura unos 10 minutos, sus respuestas son anónimas
    y confidenciales y se usan solo para fines estadísticos. ¿Me permite hacerle unas preguntas?»</div>`;
  }
  h += `<h2 class="texto-preg">${esc(p.texto || p.titulo)}</h2>`;
  if (p.nota) h += `<p class="instr">${esc(p.nota)}</p>`;
  if (p.mostrarTarjeta) h += '<p class="instr">Muestre la pantalla al entrevistado para que lea la lista.</p>';
  return h;
}

const RENDER = {
  single(p, el, sig) {
    let ops = p.opciones.filter(Boolean);
    if (p.excluir) ops = ops.filter((x) => x.v !== E.r[p.excluir] || x.v === 'otro');
    el.innerHTML = `${encabezadoPregunta(p)}${botones(ops, E.r[p.key], { ns: p.ns !== false })}
      ${p.otro ? `<div class="otro" ${E.r[p.key] === 'otro' ? '' : 'hidden'}><label>Especifique<input id="in-otro" value="${esc(E.r[`${p.key}_otro`] || '')}"></label></div>` : ''}`;
    const otroBox = el.querySelector('.otro');
    el.querySelectorAll('.op').forEach((b) => b.onclick = () => {
      E.r[p.key] = b.dataset.v;
      el.querySelectorAll('.op').forEach((x) => x.classList.toggle('sel', x === b));
      if (b.dataset.v === 'otro' && otroBox) {
        otroBox.hidden = false; sig.hidden = false;
        const inp = el.querySelector('#in-otro'); inp.focus();
        sig.onclick = () => { E.r[`${p.key}_otro`] = inp.value.trim(); avanzar(); };
      } else {
        if (otroBox) { otroBox.hidden = true; delete E.r[`${p.key}_otro`]; }
        setTimeout(avanzar, 180);
      }
    });
    if (E.r[p.key] === 'otro') { sig.hidden = false; sig.onclick = () => { E.r[`${p.key}_otro`] = el.querySelector('#in-otro').value.trim(); avanzar(); }; }
  },

  number(p, el, sig) {
    el.innerHTML = `${encabezadoPregunta(p)}<input class="in-num" id="in-num" type="number" inputmode="numeric" min="${p.min}" max="${p.max}" value="${esc(E.r[p.key] ?? '')}">
      <p class="error" id="err" hidden></p>`;
    const inp = el.querySelector('#in-num'); inp.focus();
    sig.hidden = false;
    const ok = () => {
      const v = Number(inp.value);
      if (inp.value === '' || Number.isNaN(v) || v < p.min || v > p.max) { const e = el.querySelector('#err'); e.hidden = false; e.textContent = `Escribe un número entre ${p.min} y ${p.max}`; return; }
      E.r[p.key] = v; avanzar();
    };
    sig.onclick = ok;
    inp.onkeydown = (ev) => { if (ev.key === 'Enter') ok(); };
  },

  multi(p, el, sig) {
    const val = new Set(E.r[p.key] || []);
    el.innerHTML = `${encabezadoPregunta(p)}${botones(p.opciones, [...val], { ns: true, multi: true })}
      ${p.ninguna ? `<button type="button" class="op ninguna ${val.has('ninguna') ? 'sel' : ''}" data-v="ninguna">${esc(p.ninguna)}</button>` : ''}`;
    sig.hidden = false;
    const pintar = () => el.querySelectorAll('.op').forEach((b) => b.classList.toggle('sel', val.has(b.dataset.v)));
    el.querySelectorAll('.op').forEach((b) => b.onclick = () => {
      const v = b.dataset.v;
      if (v === 'ns' || v === 'ninguna') { val.clear(); val.add(v); } else { val.delete('ns'); val.delete('ninguna'); val.has(v) ? val.delete(v) : val.add(v); }
      pintar();
    });
    sig.onclick = () => { if (!val.size) return toast('Marca al menos una opción'); E.r[p.key] = [...val]; avanzar(); };
  },

  text(p, el, sig) {
    const v = E.r[p.key];
    const libre = v && v !== 'ns' && v !== 'no' ? v : '';
    el.innerHTML = `${encabezadoPregunta(p)}<textarea id="in-txt" rows="3" placeholder="Anotar textual">${esc(libre)}</textarea>
      <div class="fila">${p.botonNo ? `<button type="button" class="op" data-v="no">${esc(p.botonNo)}</button>` : ''}
      <button type="button" class="op ns" data-v="ns">NS/NC <small>(no leer)</small></button></div>`;
    const ta = el.querySelector('#in-txt'); ta.focus();
    sig.hidden = false;
    sig.onclick = () => { const t = ta.value.trim(); if (!t) return toast('Escribe la respuesta o marca NS/NC'); E.r[p.key] = t; avanzar(); };
    el.querySelectorAll('.op').forEach((b) => b.onclick = () => { E.r[p.key] = b.dataset.v; avanzar(); });
  },

  compuesta(p, el, sig) {
    const pintar = () => {
      const items = p.items.filter((it) => !it.si || it.si(E.r));
      // limpiar respuestas de items que dejaron de aplicar
      p.items.forEach((it) => { if (it.si && !it.si(E.r)) delete E.r[it.key]; });
      el.innerHTML = `${p.titulo ? `<h2 class="texto-preg ${p.bloque === 'B' ? 'nombre-grande' : ''}">${esc(p.titulo)}</h2>` : ''}
        ${items.map((it) => `<div class="sub ${it.fila ? 'fila-grid' : ''}" data-k="${esc(it.key)}">
          <div class="sub-txt">${esc(it.texto)}</div>
          ${it.lista ? `<select class="sel-lista"><option value="">— Elegir —</option>${it.opciones.map((x) => `<option value="${esc(x.v)}" ${E.r[it.key] === x.v ? 'selected' : ''}>${esc(x.t)}</option>`).join('')}<option value="ns" ${E.r[it.key] === 'ns' ? 'selected' : ''}>NS/NC</option></select>`
          : botones(it.opciones, E.r[it.key], { ns: true })}
        </div>`).join('')}`;
      const completos = items.every((it) => E.r[it.key] !== undefined && E.r[it.key] !== '');
      const auto = items.length <= 2;
      sig.hidden = auto && !completos ? true : !auto ? false : false;
      sig.onclick = () => {
        const falta = items.find((it) => E.r[it.key] === undefined || E.r[it.key] === '');
        if (falta) return toast('Falta contestar: ' + falta.texto.slice(0, 40));
        avanzar();
      };
      el.querySelectorAll('.sub').forEach((s) => {
        const k = s.dataset.k;
        s.querySelectorAll('.op').forEach((b) => b.onclick = () => {
          E.r[k] = b.dataset.v; persistir();
          const itemsAhora = p.items.filter((it) => !it.si || it.si(E.r));
          const todos = itemsAhora.every((it) => E.r[it.key] !== undefined);
          if (auto && todos) { s.querySelectorAll('.op').forEach((x) => x.classList.toggle('sel', x === b)); setTimeout(avanzar, 200); } else pintar();
        });
        const sl = s.querySelector('.sel-lista');
        if (sl) sl.onchange = () => { E.r[k] = sl.value; persistir(); };
      });
    };
    pintar();
  },

  domicilio(p, el, sig) {
    // Municipio + colonia en una sola pantalla. La sección se calcula sin mostrarse.
    if (!E.r.F5) E.r.F5 = E.municipio;
    const colVal = E.r.F6_colonia && E.r.F6_colonia !== 'ns' ? E.r.F6_colonia : '';
    el.innerHTML = `${encabezadoPregunta(p)}
      <label>Municipio<select id="sel-mun">${MUNICIPIOS.map((m) => `<option ${E.r.F5 === m.nombre ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></label>
      <p class="instr" id="w-mun" ${E.r.F5 !== E.municipio ? '' : 'hidden'}>Es distinto al municipio de su zona de trabajo (${esc(E.municipio)}). Verifique.</p>
      <label for="in-col">Colonia</label><div class="col-wrap"><input id="in-col" value="${esc(colVal)}" placeholder="Toque para ver la lista o escriba…"></div>
      <p class="nota" id="col-msg"></p>
      <button type="button" class="op ns" id="b-nodice">No sabe / prefiere no decir la colonia</button>`;
    const selMun = el.querySelector('#sel-mun'); const inCol = el.querySelector('#in-col'); const msg = el.querySelector('#col-msg');
    const revisar = () => {
      const t = inCol.value.trim();
      msg.textContent = t.length > 2 && !geo.buscarColonia(E.r.F5, t) ? 'No aparece en la lista; elíjala si está escrita distinto, o déjela así.' : '';
    };
    // colonias cercanas: las de la sección donde está el GPS (si es preciso) y la de la zona de trabajo
    const cercanas = () => {
      const out = [];
      const g = E.gps && E.gps.precision <= 250 ? geo.seccionPorPunto(E.gps.lat, E.gps.lng) : null;
      if (g && g.municipio === E.r.F5) out.push(...geo.coloniasDeSeccion(g.municipio, g.seccion));
      const z = store.pref.get('punto'); if (z && z.colonia && z.municipio === E.r.F5 && !out.includes(z.colonia)) out.push(z.colonia);
      return out;
    };
    selectorColonia(inCol, { municipio: () => E.r.F5, cercanas, onElegir: revisar });
    selMun.onchange = () => {
      E.r.F5 = selMun.value;
      if (E.r.F5 !== E.municipio) E.r.F5_difiere = true; else delete E.r.F5_difiere;
      el.querySelector('#w-mun').hidden = E.r.F5 === E.municipio;
      inCol.value = ''; revisar(); persistir();
    };
    inCol.oninput = revisar; inCol.onchange = revisar;
    el.querySelector('#b-nodice').onclick = () => { E.r.F6_colonia = 'ns'; avanzar(); };
    sig.hidden = false;
    sig.onclick = () => {
      const t = inCol.value.trim();
      if (!t) return toast('Escriba la colonia o marque «No sabe / prefiere no decir»');
      const c = geo.buscarColonia(E.r.F5, t);
      E.r.F6_colonia = c ? c.nombre : t;
      avanzar();
    };
  },

  contacto(p, el, sig) {
    const c = E.contacto || {};
    el.innerHTML = `${encabezadoPregunta(p)}
      <label>Nombre <small>(solo nombre de pila)</small><input id="in-nom" autocomplete="off" autocapitalize="words" value="${esc(c.nombre || '')}"></label>
      <label>Teléfono <small>(10 dígitos)</small><input id="in-tel" type="tel" inputmode="tel" autocomplete="off" value="${esc(c.telefono || '')}"></label>
      <p class="error" id="err-tel" hidden>El teléfono debe tener 10 dígitos.</p>
      <button type="button" class="op ns" id="b-nodatos">Prefiere no dar sus datos</button>`;
    el.querySelector('#b-nodatos').onclick = () => { E.contacto = null; E.r.contacto_dio = 'no'; avanzar(); };
    sig.hidden = false; sig.textContent = 'Guardar y terminar →';
    sig.onclick = () => {
      const tel = el.querySelector('#in-tel').value.replace(/\D/g, '');
      const nom = el.querySelector('#in-nom').value.trim();
      if (!tel && !nom) { E.contacto = null; E.r.contacto_dio = 'no'; return avanzar(); }
      if (tel.length !== 10) { el.querySelector('#err-tel').hidden = false; return; }
      E.contacto = { nombre: nom.slice(0, 60), telefono: tel };
      E.r.contacto_dio = 'si';
      avanzar();
    };
  },

  async cuota(p, el, sig) {
    const edad = E.r.F2; const sexo = E.r.F4;
    const grupo = remote.grupoEdad(edad);
    el.innerHTML = `<h2 class="texto-preg">Verificar cuota de la zona</h2><div id="cuotas" class="cuotas cargando">Revisando…</div>
      <p class="instr">Entrevistado: <b>${sexo === 'H' ? 'Hombre' : 'Mujer'}</b>, <b>${edad}</b> años (grupo ${grupo}).</p>
      <div class="fila"><button class="btn" id="b-llena">Cuota llena: agradecer y terminar</button></div>`;
    sig.hidden = false; sig.textContent = 'Cuota disponible →';
    sig.onclick = avanzar;
    document.getElementById('b-llena').onclick = () => { E.r.motivo = 'cuota_llena'; finalizar('no_elegible'); };
    const res = await pintarCuotas({ seccion: seccionActual() });
    if (res) {
      const lleno = (res.c[sexo] || 0) >= res.q[sexo] || (res.c[grupo] || 0) >= res.q[grupo];
      if (lleno) {
        const w = document.createElement('p'); w.className = 'error';
        w.textContent = `Atención: la cuota de ${(res.c[sexo] || 0) >= res.q[sexo] ? (sexo === 'H' ? 'hombres' : 'mujeres') : `edad ${grupo}`} ya está completa en esta zona.`;
        el.querySelector('.cuotas').after(w);
      }
    }
  },

  secreto(p, el, sig) {
    el.innerHTML = `<div class="entrega">
      <div class="entrega-ico">🗳️</div>
      <h2 class="texto-preg">Intención de voto con boleta secreta</h2>
      <p class="instr">Lea: «Ahora le voy a dar la tableta para que usted marque sus respuestas en unas boletas. Su respuesta es secreta:
      yo no la voy a ver. Marque con el dedo y presione <b>Depositar en la urna</b>.»</p>
      <p class="instr">Entregue el dispositivo y voltee la mirada mientras el entrevistado contesta.</p>
      <button class="btn primario enorme" id="b-entregar">Entregar al entrevistado</button>
      <button class="btn" id="b-noboleta">El entrevistado no quiere usar la boleta</button>
    </div>`;
    document.getElementById('b-entregar').onclick = modoSecreto;
    document.getElementById('b-noboleta').onclick = () => {
      if (!confirm('¿Registrar que no quiso contestar la boleta?')) return;
      E.voto = { rechazo_boleta: true }; E.r.D_estado = 'rechazo_boleta'; avanzar();
    };
  },
};

// ---------------------------------------------------------------- modo secreto
function modoSecreto() {
  const t0 = Date.now();
  const v = {};
  let n = 0;
  const ov = document.createElement('div');
  ov.className = 'secreto';
  document.body.appendChild(ov);
  document.body.classList.add('en-secreto');
  history.pushState({ secreto: true }, '');

  const paso = () => {
    const pasos = pasosSecretos(v);
    if (n >= pasos.length) return terminar();
    const s = pasos[n];
    let cuerpo;
    if (s.tipo === 'boleta_partidos') cuerpo = htmlBoletaPartidos(E.folio);
    else if (s.tipo === 'boleta') cuerpo = htmlBoletaEscenario(s.esc, E.folio, s.sin);
    else if (s.tipo === 'rechazo') cuerpo = htmlRechazo();
    else cuerpo = htmlSeguridad(s);
    ov.innerHTML = `<div class="sec-top"><span>🔒 Respuesta secreta · el encuestador no la ve</span><span>Boleta ${n + 1}</span></div>
      <div class="sec-preg">${s.pregunta}</div>
      <div class="sec-cuerpo">${cuerpo}</div>
      <div class="sec-acc"><button class="btn primario enorme" id="b-depositar" disabled>Marque una opción en la boleta</button></div>
      <div class="urna-wrap" hidden>${URNA_SVG}</div>`;
    ov.scrollTop = 0;
    let elegido = null;
    const btnDep = ov.querySelector('#b-depositar');
    ov.querySelectorAll('.recuadro, .btn-fuera').forEach((b) => b.onclick = () => {
      elegido = b.dataset.v;
      ov.querySelectorAll('.recuadro, .btn-fuera').forEach((x) => x.classList.toggle('marcado', x === b));
      btnDep.disabled = false;
      btnDep.textContent = '✓ Doblar y depositar en la urna';
      btnDep.classList.remove('listo'); void btnDep.offsetWidth; btnDep.classList.add('listo');   // reinicia el pulso
    });
    btnDep.onclick = () => {
      if (!elegido) return;
      v[s.key] = elegido;
      btnDep.disabled = true;
      const papel = ov.querySelector('.boleta, .tarjeta-secreta');
      ov.querySelector('.urna-wrap').hidden = false;
      if (papel) papel.classList.add('doblando');
      ov.querySelector('.fuera-boleta')?.classList.add('ocultar');
      setTimeout(() => { n += 1; paso(); }, 1100);
    };
  };

  const terminar = () => {
    ov.innerHTML = `<div class="sec-gracias"><div class="check">✓</div><h2>¡Gracias! Su voto quedó depositado.</h2>
      <p>Por favor, devuelva el dispositivo al encuestador.</p>
      <button class="btn enorme" id="b-devolver">Soy el encuestador: continuar</button></div>`;
    ov.querySelector('#b-devolver').onclick = () => {
      E.voto = { ...v };
      E.r.D_estado = 'completo';
      E.r.D_seg = Math.round((Date.now() - t0) / 1000);
      ov.remove();
      document.body.classList.remove('en-secreto');
      avanzar();
    };
  };
  paso();
}

// Impide salir del modo secreto con el botón "atrás" del celular.
window.addEventListener('popstate', () => {
  if (document.body.classList.contains('en-secreto')) history.pushState({ secreto: true }, '');
});

// ---------------------------------------------------------------- calidad
// Indicadores para detectar entrevistas inventadas o llenadas sin preguntar.
function calcularCalidad() {
  const t = E.tiempos || {};
  const NO_CUENTAN = new Set(['secreto', 'cuota', 'contacto']);
  let seg = 0; let nPreg = 0; let rapidas = 0; let pantallasPreg = 0; let primeras = 0; let contestadas = 0;
  pantallas.forEach((p) => {
    if (t[p.id] === undefined || NO_CUENTAN.has(p.tipo)) return;
    const items = p.tipo === 'compuesta' ? p.items.filter((it) => E.r[it.key] !== undefined) : [p];
    const n = Math.max(1, items.length);
    seg += t[p.id]; nPreg += n; pantallasPreg++;
    if (t[p.id] / n < 1.5) rapidas++;
    // ¿eligió la primera opción visible? (patrón de "siempre la primera")
    if (p.bloque === 'F') return;
    const evaluar = (key, ops, excluir) => {
      const v = E.r[key]; if (v === undefined || v === 'ns' || !ops || !ops.length) return;
      const vis = ops.filter(Boolean).filter((x) => !excluir || x.v !== E.r[excluir]);
      contestadas++; if (vis[0] && vis[0].v === v) primeras++;
    };
    if (p.tipo === 'single') evaluar(p.key, p.opciones, p.excluir);
    if (p.tipo === 'compuesta') p.items.forEach((it) => { if (!it.lista) evaluar(it.key, it.opciones); });
  });
  return {
    seg_por_pregunta: nPreg ? Math.round((seg / nPreg) * 10) / 10 : null,
    pct_rapidas: pantallasPreg ? Math.round((100 * rapidas) / pantallasPreg) : null,
    pct_primera: contestadas >= 10 ? Math.round((100 * primeras) / contestadas) : null,
    n_preguntas: nPreg,
    boleta_seg: E.r.D_seg ?? null,
    tiempos: t,
  };
}

// ---------------------------------------------------------------- finalizar
async function finalizar(estado) {
  clearInterval(timerInt);
  try { if (wakeLock) await wakeLock.release(); } catch (_) { /* */ } wakeLock = null;
  const fin = new Date();
  const rs = resolverSeccionEntrevista();
  E.r.seccion_origen = rs.seccion ? rs.origen : 'pendiente';
  if (rs.gps_seccion) E.r.seccion_gps = rs.gps_seccion;
  if (rs.candidatas.length) E.r.seccion_candidatas = rs.candidatas;
  if (rs.aviso) E.r.seccion_aviso = rs.aviso;
  const municipio = E.r.F5 || (rs.origen === 'gps' && geo.municipioDeSeccion(rs.seccion)) || E.municipio;
  const reg = {
    id: E.id, folio: E.folio, estado,
    seccion: rs.seccion || E.seccion, municipio, region: regionDe(municipio) || E.region,
    sexo: E.r.F4 || null, edad: typeof E.r.F2 === 'number' ? E.r.F2 : null,
    lat: E.gps?.lat ?? null, lng: E.gps?.lng ?? null, gps_precision: E.gps?.precision ?? null,
    inicio: E.inicio, fin: fin.toISOString(), duracion_seg: Math.round((fin - new Date(E.inicio)) / 1000),
    respuestas: E.r, rotaciones: E.rot, voto: E.voto || {},
    calidad: calcularCalidad(), contacto: E.contacto || null,
    dispositivo: navigator.userAgent.slice(0, 180), app_version: APP_VERSION,
  };
  if (MODO_PRACTICA) Object.assign(reg, { encuestador_id: perfil.usuario, encuestador_usuario: perfil.usuario, encuestador_nombre: perfil.nombre });
  await remote.guardarEncuesta(reg);
  store.pref.del('en_curso');
  const folio = E.folio; E = null;
  vistaFin(estado, folio);
  if (!MODO_PRACTICA) remote.sincronizar().then((r) => { const m = document.getElementById('fin-sync'); if (m) m.textContent = r.error ? 'Guardada en el dispositivo. Subirá cuando haya conexión.' : 'Enviada al servidor ✓'; });
}

function vistaFin(estado, folio) {
  if (window.__actualizar) { window.__actualizar = false; setTimeout(() => location.reload(), 2500); }
  const txt = { completa: 'Entrevista completa', rechazo: 'Rechazo registrado', no_elegible: 'No elegible registrado', incompleta: 'Entrevista incompleta guardada' }[estado];
  $app.innerHTML = `${cabecera()}
  <main class="centro"><div class="card fin">
    <div class="check ${estado === 'completa' ? '' : 'gris'}">✓</div>
    <h2>${txt}</h2><p>Folio <b>${esc(folio)}</b></p>
    <p class="nota" id="fin-sync">${MODO_PRACTICA ? 'Guardada en este dispositivo (modo práctica).' : 'Subiendo…'}</p>
    ${estado === 'completa' ? '<p class="instr">Agradezca al entrevistado. Recuerde: no comente ni pregunte por su voto.</p>' : ''}
    <button class="btn primario enorme" id="b-otra">Nueva entrevista</button>
    <button class="btn" id="b-ini">Volver al inicio</button>
  </div></main>`;
  document.getElementById('b-otra').onclick = iniciarEntrevista;
  document.getElementById('b-ini').onclick = vistaInicio;
}

// ---------------------------------------------------------------- arranque
async function arrancar() {
  store.pedirPersistencia();
  geo.cargarGeo();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('service-worker.js').catch(() => {});
    // Hay versión nueva: recargar sola, salvo a mitad de una entrevista (se aplicará al terminar).
    let recargada = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (recargada) return;
      if (E) { window.__actualizar = true; return; }
      recargada = true; location.reload();
    });
  }
  window.addEventListener('online', () => { if (perfil && !E) { remote.sincronizar(); if (document.getElementById('k-pend')) sincronizarUI(false); } });
  setInterval(() => { if (perfil && navigator.onLine) remote.sincronizar(); }, 120000);
  perfil = remote.perfilLocal();
  if (!perfil) return vistaLogin();
  const enCurso = store.pref.get('en_curso');
  if (enCurso) return vistaInicio();
  vistaInicio();
}
arrancar();
