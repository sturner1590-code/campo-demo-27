// =====================================================================
// «Opinión Nuevo León 2027»: encuesta de AUTOLLENADO por liga.
// La persona contesta sola en su celular (~3 min). Sin usuario.
// Control por dispositivo: una respuesta por teléfono/navegador (marca
// local + revisión en la base). Huella del navegador e IP solo marcan
// sospechas; no bloquean (dos personas pueden tener el mismo modelo).
// =====================================================================
import { APP_VERSION, MODO_PRACTICA, AUTO_SEG_MIN, AUTO_NOMBRE, AUTO_RESPONSABLE, AUTO_CONTACTO_PRIVACIDAD } from './config.js';
import { MUNICIPIOS, regionDe, nombrePersonaje } from './catalogos.js';
import { pantallasAuto, rotacionAuto, BLOQUES_AUTO, PASOS_VOTO_AUTO, ATN_CORRECTA } from './cuestionario-auto.js';
import { pasosSecretos } from './cuestionario.js';
import { htmlBoletaPartidos, htmlBoletaEscenario, htmlRechazo, URNA_SVG } from './boleta.js';
import * as remote from './remote.js';
import * as store from './store.js';
import * as geo from './geo.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const barajar = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const K = (k) => `onl27_${k}`;
const leer = (k, d = null) => { try { const v = localStorage.getItem(K(k)); return v === null ? d : JSON.parse(v); } catch (_) { return d; } };
const escribir = (k, v) => { try { localStorage.setItem(K(k), JSON.stringify(v)); } catch (_) { /* modo privado */ } };
const borrarK = (k) => { try { localStorage.removeItem(K(k)); } catch (_) { /* */ } };

let S = null;          // respuesta en curso
let pantallas = [];

// ---------------------------------------------------------------- identidad del dispositivo
function dispositivoId() {
  let id = leer('disp');
  if (!id) { id = store.uuid(); escribir('disp', id); }
  return id;
}

async function huella() {
  try {
    const c = document.createElement('canvas'); c.width = 200; c.height = 40;
    const x = c.getContext('2d'); x.textBaseline = 'top'; x.font = '16px Arial'; x.fillStyle = '#f60'; x.fillRect(0, 0, 60, 20);
    x.fillStyle = '#069'; x.fillText('Opinión NL 27 ñ✓', 2, 15);
    const partes = [navigator.userAgent, navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone,
      screen.width, screen.height, devicePixelRatio, navigator.platform, navigator.hardwareConcurrency,
      navigator.deviceMemory || '', navigator.maxTouchPoints || 0, c.toDataURL()].join('|');
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(partes));
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
  } catch (_) { return null; }
}

/** De dónde llegó: ?o=etiqueta (recomendado en cada liga), utm_source/utm_campaign, o clics de anuncios. */
function origenDeLiga() {
  const p = new URLSearchParams(location.search);
  const o = p.get('o') || [p.get('utm_source'), p.get('utm_campaign')].filter(Boolean).join(':');
  if (o) return o.toLowerCase().replace(/[^a-z0-9:_\-.]/g, '').slice(0, 60);
  if (p.get('fbclid')) return 'facebook';
  if (p.get('gclid')) return 'google';
  return 'directo';
}

// ---------------------------------------------------------------- UI base
const marco = (contenido, { progreso = null, atras = false } = {}) => `
  <header class="r-top"><div class="r-marca">${esc(AUTO_NOMBRE)}</div>${MODO_PRACTICA ? '<span class="r-demo">DEMOSTRACIÓN</span>' : ''}</header>
  ${progreso !== null ? `<div class="progreso"><i style="width:${progreso}%"></i></div>` : ''}
  <main class="r-main">${contenido}</main>
  ${atras !== null ? `<footer class="r-nav"><button class="btn" id="b-atras" ${atras ? '' : 'disabled'}>← Atrás</button><button class="btn primario" id="b-sig" hidden>Siguiente →</button></footer>` : ''}`;

function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.classList.add('fuera'), 2400); setTimeout(() => t.remove(), 3000);
}

const botones = (ops, val) => `<div class="opciones ${ops.length > 6 ? 'muchas' : ''}">${ops.map((x) =>
  `<button type="button" class="op ${val === x.v ? 'sel' : ''}" data-v="${esc(x.v)}">${esc(x.t)}</button>`).join('')}</div>`;

// ---------------------------------------------------------------- portada
function vistaPortada() {
  const enCurso = leer('en_curso');
  $app.innerHTML = marco(`
    <section class="r-portada">
      <h1>Su opinión sobre Nuevo León rumbo a 2027</h1>
      <p class="r-lead">Encuesta ciudadana independiente. Toma unos <b>3 minutos</b>.</p>
      <ul class="r-puntos">
        <li><b>Anónima:</b> no le pedimos nombre, teléfono ni correo.</li>
        <li><b>Para mayores de 18 años</b> con credencial para votar de Nuevo León.</li>
        <li>Puede dejar de contestar cuando quiera.</li>
      </ul>
      <input class="r-trampa" id="in-web" name="web" tabindex="-1" autocomplete="off" aria-hidden="true">
      <button class="btn primario enorme" id="b-empezar">${enCurso ? 'Continuar donde me quedé' : 'Empezar'}</button>
      ${enCurso ? '<button class="btn-link" id="b-nuevo">Empezar de nuevo</button>' : ''}
      <details class="r-aviso"><summary>Aviso de privacidad</summary>
        <p>${AUTO_RESPONSABLE ? `<b>${esc(AUTO_RESPONSABLE)}</b> es responsable de los datos de esta encuesta. ` : ''}Usamos sus respuestas
        (edad, sexo, municipio, colonia y opiniones) únicamente con fines estadísticos y de investigación de opinión pública, y se presentan
        siempre agrupadas: nunca de forma individual. No pedimos datos que lo identifiquen. Para evitar respuestas repetidas guardamos
        un identificador técnico de este navegador, que no se vincula con su nombre. Al final puede, si quiere, confirmar su municipio
        con la ubicación del teléfono: solo comprobamos el municipio y no guardamos la ubicación.
        ${AUTO_CONTACTO_PRIVACIDAD ? `Para ejercer sus derechos ARCO escriba a ${esc(AUTO_CONTACTO_PRIVACIDAD)}.` : ''}</p>
        <p>Al tocar «Empezar» acepta participar en estos términos.</p>
      </details>
      ${MODO_PRACTICA ? '<p class="nota">Demostración: las respuestas se guardan solo en este teléfono y puede contestar varias veces.</p>' : ''}
    </section>`, { atras: null });
  document.getElementById('b-empezar').onclick = () => {
    const trampa = document.getElementById('in-web').value;
    if (enCurso) { S = enCurso; S.trampa = S.trampa || trampa; pantallas = pantallasAuto(S.rot); return render(); }
    iniciar(trampa);
  };
  const bn = document.getElementById('b-nuevo');
  if (bn) bn.onclick = () => { borrarK('en_curso'); vistaPortada(); };
}

function vistaYaContesto() {
  $app.innerHTML = marco(`<section class="r-fin"><div class="check">✓</div><h2>Ya participó desde este teléfono</h2>
    <p>Gracias. Para que los resultados sean confiables, cada persona contesta una sola vez.</p>
    ${botonesCompartir()}
    ${MODO_PRACTICA ? '<button class="btn" id="b-otra">Contestar otra vez (solo demostración)</button>' : ''}</section>`, { atras: null });
  enlazarCompartir();
  const b = document.getElementById('b-otra'); if (b) b.onclick = () => { borrarK('respondio'); vistaPortada(); };
}

// ---------------------------------------------------------------- flujo
function iniciar(trampa) {
  S = {
    id: store.uuid(), inicio: new Date().toISOString(), origen: leer('origen') || origenDeLiga(),
    rot: rotacionAuto(barajar), r: {}, voto: {}, tiempos: {}, idx: 0, hist: [], trampa: trampa || '',
  };
  pantallas = pantallasAuto(S.rot);
  guardarLocal(); render();
}
const guardarLocal = () => escribir('en_curso', S);
const aplica = (p) => (p.tipo === 'boletas' ? !S.r.D_estado : (!p.si || p.si(S.r)));

function avanzar() {
  const p = pantallas[S.idx];
  const seg = S._t0 ? (Date.now() - S._t0) / 1000 : 0;
  S.tiempos[p.id] = Math.round(((S.tiempos[p.id] || 0) + seg) * 10) / 10; S._t0 = null;
  const fin = p.termina && p.termina(S.r);
  if (fin) return finalizar(fin);
  S.hist.push(S.idx);
  let i = S.idx + 1;
  while (i < pantallas.length && !aplica(pantallas[i])) i++;
  if (i >= pantallas.length) return finalizar('completa');
  S.idx = i; guardarLocal(); render();
}
function retroceder() {
  while (S.hist.length) {
    const i = S.hist.pop();
    if (['boletas', 'cuota'].includes(pantallas[i].tipo) || !aplica(pantallas[i])) continue;
    S.idx = i; guardarLocal(); render(); return;
  }
}

function render() {
  const p = pantallas[S.idx];
  const vis = pantallas.filter(aplica);
  const pct = Math.round((Math.max(0, vis.indexOf(p)) / vis.length) * 100);
  const atras = S.hist.some((i) => !['boletas', 'cuota'].includes(pantallas[i].tipo));
  S._t0 = Date.now();
  $app.innerHTML = marco(`<div class="bloque-tag">${esc(BLOQUES_AUTO[p.bloque] || '')}</div><div id="cuerpo"></div>`, { progreso: pct, atras });
  document.getElementById('b-atras').onclick = retroceder;
  RENDER[p.tipo](p, document.getElementById('cuerpo'), document.getElementById('b-sig'));
  window.scrollTo(0, 0);
}

const titulo = (t) => `<h2 class="texto-preg">${esc(t)}</h2>`;

const RENDER = {
  single(p, el) {
    el.innerHTML = titulo(p.texto) + botones(p.opciones, S.r[p.key]);
    el.querySelectorAll('.op').forEach((b) => b.onclick = () => {
      S.r[p.key] = b.dataset.v; el.querySelectorAll('.op').forEach((x) => x.classList.toggle('sel', x === b));
      setTimeout(avanzar, 180);
    });
  },

  number(p, el, sig) {
    el.innerHTML = `${titulo(p.texto)}<input class="in-num" id="in-num" type="number" inputmode="numeric" min="${p.min}" max="${p.max}" value="${esc(S.r[p.key] ?? '')}">
      <p class="error" id="err" hidden></p>`;
    const inp = el.querySelector('#in-num'); inp.focus(); sig.hidden = false;
    const ok = () => {
      const v = Number(inp.value);
      if (inp.value === '' || !Number.isInteger(v) || v < p.min || v > p.max) { const e = el.querySelector('#err'); e.hidden = false; e.textContent = 'Escriba su edad en años.'; return; }
      S.r[p.key] = v; avanzar();
    };
    sig.onclick = ok; inp.onkeydown = (ev) => { if (ev.key === 'Enter') ok(); };
  },

  domicilio(p, el, sig) {
    const colVal = S.r.F6_colonia && S.r.F6_colonia !== 'ns' ? S.r.F6_colonia : '';
    el.innerHTML = `${titulo(p.texto)}
      <label>Municipio<select id="sel-mun"><option value="">— Elegir —</option>${MUNICIPIOS.map((m) => `<option ${S.r.F5 === m.nombre ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></label>
      <label for="in-col">Colonia <small>(opcional)</small></label><div class="col-wrap"><input id="in-col" value="${esc(colVal)}" placeholder="Escriba su colonia…" autocomplete="off"></div>`;
    const selMun = el.querySelector('#sel-mun'); const inCol = el.querySelector('#in-col');
    geo.cargarGeo().then(() => selectorColonia(inCol, () => selMun.value));
    selMun.onchange = () => { inCol.value = ''; };
    sig.hidden = false;
    sig.onclick = () => {
      if (!selMun.value) return toast('Elija su municipio');
      S.r.F5 = selMun.value;
      const t = inCol.value.trim();
      const c = t ? geo.buscarColonia(S.r.F5, t) : null;
      S.r.F6_colonia = t ? (c ? c.nombre : t) : 'ns';
      avanzar();
    };
  },

  async cuota(p, el) {
    el.innerHTML = '<p class="nota" style="padding:30px 0;text-align:center">Un momento…</p>';
    const abierta = await remote.cuotaAuto(S.r.F4, S.r.F2, regionDe(S.r.F5));
    if (!abierta) { S.r.motivo = 'cuota_llena'; return finalizar('no_elegible'); }
    S.hist = S.hist.filter((i) => pantallas[i].tipo !== 'cuota');
    avanzar();
  },

  conoce(p, el, sig) {
    el.innerHTML = `${titulo(p.texto)}<p class="instr">Marque Sí o No en cada nombre.</p>
      <div class="r-rejilla">${p.orden.map((k) => `<div class="r-fila" data-k="B1_${k}"><span>${esc(nombrePersonaje(k))}</span>
        <div class="r-chips">${[['si', 'Sí'], ['no', 'No']].map(([v, t]) => `<button type="button" class="chip ${S.r[`B1_${k}`] === v ? 'sel' : ''}" data-v="${v}">${t}</button>`).join('')}</div></div>`).join('')}</div>`;
    enlazarRejilla(el); sig.hidden = false;
    sig.onclick = () => {
      const falta = p.orden.find((k) => !S.r[`B1_${k}`]);
      if (falta) return toast(`Falta: ${nombrePersonaje(falta)}`);
      p.orden.forEach((k) => { if (S.r[`B1_${k}`] !== 'si') delete S.r[`B2_${k}`]; });
      avanzar();
    };
  },

  opinion(p, el, sig) {
    const ks = p.orden.filter((k) => S.r[`B1_${k}`] === 'si');
    el.innerHTML = `${titulo(p.texto)}<p class="instr">Solo de quienes dijo conocer.</p>
      <div class="r-rejilla">${ks.map((k) => `<div class="r-fila col" data-k="B2_${k}"><span>${esc(nombrePersonaje(k))}</span>
        <div class="r-chips cinco">${p.opciones.map((x) => `<button type="button" class="chip ${S.r[`B2_${k}`] === x.v ? 'sel' : ''}" data-v="${x.v}">${esc(x.t)}</button>`).join('')}</div></div>`).join('')}</div>`;
    enlazarRejilla(el); sig.hidden = false;
    sig.onclick = () => {
      const falta = ks.find((k) => !S.r[`B2_${k}`]);
      if (falta) return toast(`Falta: ${nombrePersonaje(falta)}`);
      avanzar();
    };
  },

  ubicacion(p, el, sig) {
    el.innerHTML = `<h2 class="texto-preg">Último paso (opcional)</h2>
      <p>¿Nos ayuda a confirmar que vive en <b>${esc(S.r.F5 || 'su municipio')}</b> usando la ubicación de su teléfono?</p>
      <p class="instr">Solo comprobamos el municipio. <b>No guardamos su ubicación</b> ni su dirección.</p>
      <button class="btn primario enorme" id="b-ubi">📍 Confirmar mi municipio</button>
      <p class="nota" id="ubi-msg"></p>
      <button class="btn" id="b-noubi">Prefiero no compartirla y terminar</button>`;
    const msg = el.querySelector('#ubi-msg'); const bUbi = el.querySelector('#b-ubi');
    const terminarCon = (v) => { S.r.UBI = v; avanzar(); };
    el.querySelector('#b-noubi').onclick = () => terminarCon(S.r.UBI_intento ? S.r.UBI_intento : 'no_compartio');
    bUbi.onclick = () => {
      if (!navigator.geolocation) return terminarCon('sin_gps');
      bUbi.disabled = true; msg.textContent = 'Buscando ubicación…';
      navigator.geolocation.getCurrentPosition(async (pos) => {
        await geo.cargarGeo();
        const { latitude: lat, longitude: lng, accuracy } = pos.coords;
        const r = geo.seccionPorPunto(lat, lng);   // se usa al momento y se descarta
        let v;
        if (accuracy > 5000) v = 'imprecisa';
        else if (!r) v = 'fuera_nl';
        else v = r.municipio === S.r.F5 ? 'coincide' : 'otro_municipio';
        S.r.UBI_m = Math.round(accuracy / 100) * 100;   // precisión aproximada, sin coordenadas
        msg.textContent = v === 'coincide' ? '✓ Confirmado. ¡Gracias!' : 'Gracias, quedó registrado.';
        setTimeout(() => terminarCon(v), 700);
      }, (e) => {
        S.r.UBI_intento = e.code === 1 ? 'negado' : 'sin_gps';
        msg.textContent = e.code === 1 ? 'No dio permiso de ubicación. No pasa nada: puede terminar.' : 'No se pudo obtener la ubicación. Puede terminar.';
        bUbi.disabled = false;
      }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
    };
  },

  boletas(p, el) {
    el.innerHTML = `<div class="entrega"><div class="entrega-ico">🗳️</div>
      <h2 class="texto-preg">Ahora, su voto</h2>
      <p class="instr">Le mostraremos unas boletas simuladas. Toque el recuadro de su preferencia y luego <b>Depositar en la urna</b>.
      Su respuesta es anónima.</p>
      <button class="btn primario enorme" id="b-votar">Ver la boleta</button></div>`;
    document.getElementById('b-votar').onclick = votar;
  },
};

function enlazarRejilla(el) {
  el.querySelectorAll('.r-fila').forEach((f) => f.querySelectorAll('.chip').forEach((b) => b.onclick = () => {
    S.r[f.dataset.k] = b.dataset.v; guardarLocal();
    f.querySelectorAll('.chip').forEach((x) => x.classList.toggle('sel', x === b));
  }));
}

// ---------------------------------------------------------------- boletas (autollenado)
function votar() {
  const t0 = Date.now(); const v = {}; let n = 0;
  const ov = document.createElement('div'); ov.className = 'secreto'; document.body.appendChild(ov);
  document.body.classList.add('en-secreto');
  const folio = `ONL-${S.id.slice(0, 6).toUpperCase()}`;
  const paso = () => {
    const pasos = pasosSecretos(v).filter((s) => PASOS_VOTO_AUTO.includes(s.key));
    if (n >= pasos.length) return terminar();
    const s = pasos[n];
    const cuerpo = s.tipo === 'boleta_partidos' ? htmlBoletaPartidos(folio) : s.tipo === 'rechazo' ? htmlRechazo() : htmlBoletaEscenario(s.esc, folio);
    ov.innerHTML = `<div class="sec-top"><span>🔒 Respuesta anónima</span><span>Boleta ${n + 1} de ${pasos.length}</span></div>
      <div class="sec-preg">${s.pregunta}</div><div class="sec-cuerpo">${cuerpo}</div>
      <div class="sec-acc"><button class="btn primario enorme" id="b-depositar" disabled>Marque una opción en la boleta</button></div>
      <div class="urna-wrap" hidden>${URNA_SVG}</div>`;
    ov.scrollTop = 0;
    let elegido = null; const dep = ov.querySelector('#b-depositar');
    ov.querySelectorAll('.recuadro, .btn-fuera').forEach((b) => b.onclick = () => {
      elegido = b.dataset.v;
      ov.querySelectorAll('.recuadro, .btn-fuera').forEach((x) => x.classList.toggle('marcado', x === b));
      dep.disabled = false; dep.textContent = '✓ Depositar en la urna';
    });
    dep.onclick = () => {
      if (!elegido) return; v[s.key] = elegido; dep.disabled = true;
      ov.querySelector('.urna-wrap').hidden = false;
      ov.querySelector('.boleta, .tarjeta-secreta')?.classList.add('doblando');
      ov.querySelector('.fuera-boleta')?.classList.add('ocultar');
      setTimeout(() => { n += 1; paso(); }, 900);
    };
  };
  const terminar = () => {
    S.voto = { ...v }; S.r.D_estado = 'completo'; S.r.D_seg = Math.round((Date.now() - t0) / 1000);
    ov.remove(); document.body.classList.remove('en-secreto'); avanzar();
  };
  paso();
}

// ---------------------------------------------------------------- selector de colonia (simple)
const normTxt = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
function selectorColonia(input, municipio) {
  const caja = document.createElement('div'); caja.className = 'lista-col'; caja.hidden = true;
  input.insertAdjacentElement('afterend', caja);
  const pintar = () => {
    const todas = geo.coloniasDe(municipio()).map((c) => c.nombre);
    if (!municipio()) { caja.innerHTML = '<div class="col-vacio">Primero elija su municipio.</div>'; return; }
    const q = normTxt(input.value);
    const res = (q ? todas.filter((n) => normTxt(n).includes(q)) : todas).slice(0, 50);
    caja.innerHTML = res.length ? res.map((n) => `<button type="button" class="col-item" data-n="${esc(n)}">${esc(n)}</button>`).join('')
      : '<div class="col-vacio">No la encontramos; puede dejarla escrita así.</div>';
  };
  input.addEventListener('focus', () => { pintar(); caja.hidden = false; });
  input.addEventListener('input', () => { pintar(); caja.hidden = false; });
  input.addEventListener('blur', () => setTimeout(() => { caja.hidden = true; }, 200));
  caja.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.col-item'); if (!b) return;
    e.preventDefault(); input.value = b.dataset.n; caja.hidden = true; input.blur();
  });
}

// ---------------------------------------------------------------- calidad y guardado
function calidad(dur) {
  const t = S.tiempos; const ids = Object.keys(t).filter((k) => !['CUOTA', 'D'].includes(k));
  const rapidas = ids.filter((k) => t[k] < 1.2).length;
  const atencion_ok = S.r.ATN === undefined ? null : S.r.ATN === ATN_CORRECTA;
  const motivos = [];
  if (atencion_ok === false) motivos.push('falló la pregunta de atención');
  if (dur < AUTO_SEG_MIN) motivos.push(`contestó en ${dur} s (mínimo ${AUTO_SEG_MIN})`);
  // El nombre ficticio solo se marca (como en campo): mucha gente dice «sí» por cortesía; no basta para descartar.
  return { atencion_ok, conoce_ficticio: S.r.B1_control === 'si', pct_rapidas: ids.length ? Math.round((100 * rapidas) / ids.length) : null,
    boleta_seg: S.r.D_seg ?? null, tiempos: t, excluir: motivos.length > 0, motivos };
}

async function finalizar(estado) {
  const fin = new Date(); const dur = Math.round((fin - new Date(S.inicio)) / 1000);
  const mun = S.r.F5 || null;
  const col = mun && S.r.F6_colonia && S.r.F6_colonia !== 'ns' ? geo.buscarColonia(mun, S.r.F6_colonia) : null;
  if (col) { S.r.seccion_origen = col.secciones.length === 1 ? 'colonia' : 'colonia_ambigua'; if (col.secciones.length > 1) S.r.seccion_candidatas = col.secciones; } else S.r.seccion_origen = 'pendiente';
  const reg = {
    id: S.id, folio: `ONL-${S.id.slice(0, 6).toUpperCase()}`, estado, modo: 'autollenado', origen: S.origen,
    dispositivo_id: dispositivoId(), huella: await huella(), trampa: S.trampa || '',
    seccion: col ? col.secciones[0] : null, municipio: mun, region: mun ? regionDe(mun) : null,
    sexo: ['H', 'M'].includes(S.r.F4) ? S.r.F4 : null, edad: typeof S.r.F2 === 'number' ? S.r.F2 : null,
    inicio: S.inicio, fin: fin.toISOString(), duracion_seg: dur,
    respuestas: S.r, rotaciones: S.rot, voto: estado === 'completa' ? S.voto : {},
    calidad: calidad(dur), dispositivo: navigator.userAgent.slice(0, 180), app_version: APP_VERSION,
  };
  escribir('pendiente', reg); borrarK('en_curso');
  $app.innerHTML = marco('<p class="nota" style="padding:40px 0;text-align:center">Guardando…</p>', { atras: null });
  await enviarPendiente();
}

async function enviarPendiente() {
  const reg = leer('pendiente'); if (!reg) return;
  let res;
  for (let intento = 0; intento < 3; intento++) {
    try { res = await remote.guardarAutollenado(reg); break; } catch (e) { res = null; await new Promise((r) => setTimeout(r, 1500 * (intento + 1))); }
  }
  if (!res) {
    $app.innerHTML = marco(`<section class="r-fin"><h2>Sin conexión</h2><p>Sus respuestas quedaron guardadas en este teléfono.
      Toque reintentar cuando tenga internet.</p><button class="btn primario enorme" id="b-re">Reintentar</button></section>`, { atras: null });
    document.getElementById('b-re').onclick = enviarPendiente; return;
  }
  borrarK('pendiente');
  // Cualquier respuesta registrada (también «no elegible» y «cuota llena») cuenta: así nadie
  // vuelve a intentar con otra edad o municipio desde el mismo teléfono.
  if (['ok', 'duplicada', 'cuota_llena'].includes(res)) escribir('respondio', new Date().toISOString());
  vistaFin(reg, res);
}

function botonesCompartir() {
  return `<div class="r-compartir"><p>¿Nos ayuda a que más personas opinen?</p>
    <button class="btn primario" id="b-wa">Compartir por WhatsApp</button>
    <button class="btn" id="b-copiar">Copiar la liga</button></div>`;
}
function enlazarCompartir() {
  const url = `${location.origin}${location.pathname}?o=compartido`;
  const txt = `Te comparto esta encuesta ciudadana sobre Nuevo León rumbo a 2027. Es anónima y toma 3 minutos: ${url}`;
  const wa = document.getElementById('b-wa');
  if (wa) wa.onclick = () => { location.href = `https://wa.me/?text=${encodeURIComponent(txt)}`; };
  const cp = document.getElementById('b-copiar');
  if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(url); toast('Liga copiada'); } catch (_) { prompt('Copie la liga:', url); } };
}

function vistaFin(reg, res) {
  const estado = reg.estado; const motivo = reg.respuestas && reg.respuestas.motivo;
  let h;
  if (res === 'cerrada') h = '<h2>La encuesta está cerrada por ahora</h2><p>Gracias por su interés.</p>';
  else if (res === 'limite') h = '<h2>Demasiadas respuestas desde esta red</h2><p>Por favor intente más tarde desde otra conexión.</p>';
  else if (res === 'duplicada') h = '<div class="check">✓</div><h2>Ya participó desde este teléfono</h2><p>Gracias: cada persona contesta una sola vez.</p>';
  else if (estado === 'completa' && res !== 'cuota_llena') h = `<div class="check">✓</div><h2>¡Gracias por participar!</h2>
    <p>Su opinión ya quedó registrada.</p>${botonesCompartir()}`;
  else if (res === 'cuota_llena' || motivo === 'cuota_llena') h = `<div class="check gris">✓</div><h2>¡Gracias!</h2>
    <p>Ya tenemos suficientes respuestas de personas con un perfil como el suyo en su zona. Le agradecemos mucho su tiempo.</p>${botonesCompartir()}`;
  else h = `<div class="check gris">✓</div><h2>Gracias por su interés</h2>
    <p>Esta encuesta es solo para mayores de 18 años con credencial para votar de Nuevo León.</p>`;
  $app.innerHTML = marco(`<section class="r-fin">${h}${MODO_PRACTICA ? '<a class="btn" href="admin.html">Ver en el panel (demostración)</a>' : ''}</section>`, { atras: null });
  enlazarCompartir();
  S = null;
}

// ---------------------------------------------------------------- arranque
async function arrancar() {
  if (!leer('origen')) escribir('origen', origenDeLiga());
  geo.cargarGeo();
  if (leer('pendiente')) return enviarPendiente();
  if (leer('respondio')) return vistaYaContesto();
  vistaPortada();
}
arrancar();
