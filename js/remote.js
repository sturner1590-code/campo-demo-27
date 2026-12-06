// =====================================================================
// Conexión con Supabase: sesión, sincronización y lecturas del panel.
// En MODO PRÁCTICA todo se resuelve con el almacenamiento local.
// =====================================================================
import { SUPABASE_URL, SUPABASE_ANON_KEY, MODO_PRACTICA } from './config.js';
import * as store from './store.js';

// Los encuestadores entran con "usuario"; internamente es un correo
// ficticio (nunca se envían correos).
export const DOMINIO_USUARIOS = 'encuestadores.enl27.app';
const correo = (u) => `${u.trim().toLowerCase()}@${DOMINIO_USUARIOS}`;

let _sb = null;
export function sb() {
  if (MODO_PRACTICA) return null;
  if (!_sb) {
    _sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'enl27_auth' },
    });
  }
  return _sb;
}

// ---------------- Sesión ----------------
export async function login(usuario, password) {
  if (MODO_PRACTICA) {
    const perfil = { id: 'practica', usuario: usuario || 'practica', nombre: usuario || 'Práctica', rol: 'admin', activo: true };
    store.pref.set('perfil', perfil);
    return perfil;
  }
  const { data, error } = await sb().auth.signInWithPassword({ email: correo(usuario), password });
  if (error) throw new Error(error.message.includes('Invalid') ? 'Usuario o contraseña incorrectos' : error.message);
  const { data: p, error: e2 } = await sb().from('encuestadores').select('*').eq('id', data.user.id).single();
  if (e2 || !p) { await sb().auth.signOut(); throw new Error('Tu usuario no tiene perfil de encuestador. Avisa al administrador.'); }
  if (!p.activo) { await sb().auth.signOut(); throw new Error('Tu usuario está desactivado.'); }
  store.pref.set('perfil', p);
  return p;
}

export async function logout() {
  store.pref.del('perfil');
  if (!MODO_PRACTICA) { try { await sb().auth.signOut(); } catch (_) { /* sin red */ } }
}

/** Perfil guardado (funciona sin internet una vez que se entró al menos una vez). */
export function perfilLocal() { return store.pref.get('perfil'); }

async function haySesion() {
  if (MODO_PRACTICA) return true;
  const { data } = await sb().auth.getSession();
  return !!data.session;
}

// ---------------- Guardar y sincronizar ----------------
export async function guardarEncuesta(reg) {
  if (MODO_PRACTICA) { await store.guardar('practica', reg); return; }
  await store.guardar('pendientes', reg);
}

let _sincronizando = false;
/** Sube las encuestas pendientes. Devuelve { enviadas, pendientes, error }. */
export async function sincronizar() {
  if (MODO_PRACTICA) return { enviadas: 0, pendientes: 0, error: null };
  if (_sincronizando) return { enviadas: 0, pendientes: await store.contar('pendientes'), error: null };
  _sincronizando = true;
  let enviadas = 0; let error = null;
  try {
    if (!navigator.onLine) throw new Error('Sin conexión');
    if (!(await haySesion())) throw new Error('Sesión vencida: vuelve a entrar con tu usuario');
    const pend = await store.todos('pendientes');
    for (const reg of pend) {
      const { data, error: e } = await sb().rpc('guardar_encuesta', { p: reg });
      if (e) { error = e.message; break; }
      if (data === 'ok' || data === 'duplicada') {
        await store.guardar('enviadas', { id: reg.id, folio: reg.folio, estado: reg.estado, fin: reg.fin, seccion: reg.seccion });
        await store.borrar('pendientes', reg.id);   // el voto se borra del dispositivo
        enviadas += 1;
      }
    }
  } catch (e) { error = e.message; }
  _sincronizando = false;
  return { enviadas, pendientes: await store.contar('pendientes'), error };
}

// ---------------- Datos para el encuestador ----------------
export async function miAvance() {
  if (MODO_PRACTICA) {
    const t = (await store.todos('practica')).filter((r) => !r.prueba); const out = {};
    t.forEach((r) => { out[r.estado] = (out[r.estado] || 0) + 1; }); return out;
  }
  if (!navigator.onLine) return null;
  const { data, error } = await sb().rpc('mi_avance');
  return error ? null : data;
}

export async function cuotasSeccion(seccion) {
  const contarLocal = (lista) => {
    const c = { total: 0, H: 0, M: 0, '18-29': 0, '30-44': 0, '45-59': 0, '60+': 0 };
    lista.filter((r) => r.seccion === seccion && r.estado === 'completa').forEach((r) => {
      c.total++; c[r.sexo] = (c[r.sexo] || 0) + 1; c[grupoEdad(r.edad)]++;
    });
    return c;
  };
  if (MODO_PRACTICA) return { ...contarLocal(await store.todos('practica')), fuente: 'local' };
  const local = contarLocal(await store.todos('pendientes'));
  if (!navigator.onLine) return { ...local, fuente: 'solo pendientes (sin conexión)' };
  const { data, error } = await sb().rpc('cuotas_seccion', { p_seccion: seccion });
  if (error || !data) return { ...local, fuente: 'solo pendientes' };
  const out = { fuente: 'servidor + pendientes' };
  Object.keys(local).forEach((k) => { out[k] = (data[k] || 0) + local[k]; });
  return out;
}

export async function secciones() {
  if (MODO_PRACTICA) return store.pref.get('secciones_practica', []);
  try {
    const { data, error } = await sb().from('secciones').select('*').order('seccion');
    if (error) throw error;
    store.pref.set('secciones_cache', data);
    return data;
  } catch (_) { return store.pref.get('secciones_cache', []); }
}

export const grupoEdad = (e) => (e >= 60 ? '60+' : e >= 45 ? '45-59' : e >= 30 ? '30-44' : '18-29');

// ---------------- Autollenado (liga pública, sin usuario) ----------------
// Cliente aparte, sin sesión: así no se mezcla con la de un encuestador en el mismo teléfono.
let _sbPublico = null;
function sbPublico() {
  if (MODO_PRACTICA) return null;
  if (!_sbPublico) {
    _sbPublico = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, storageKey: 'onl27_publico' },
    });
  }
  return _sbPublico;
}

/** Guarda una respuesta de autollenado. Devuelve 'ok' | 'duplicada' | 'cuota_llena' | 'cerrada' | 'limite'. */
export async function guardarAutollenado(reg) {
  if (MODO_PRACTICA) {
    await store.guardar('practica', { ...reg, encuestador_id: 'autollenado', encuestador_usuario: 'autollenado',
      encuestador_nombre: 'Autollenado (liga)', revision: 'pendiente' });
    return 'ok';
  }
  const { data, error } = await sbPublico().rpc('guardar_autollenado', { p: reg });
  if (error) throw new Error(error.message);
  return data;
}

/** ¿Sigue abierta la cuota de este perfil? true = puede contestar. Si no se puede saber, deja pasar. */
export async function cuotaAuto(sexo, edad, region) {
  if (MODO_PRACTICA) {
    const cfg = store.pref.get('config_practica', {});
    const q = cfg.cuotas_auto; if (!q || !q.meta) return true;
    const l = (await store.todos('practica')).filter((r) => r.modo === 'autollenado' && r.estado === 'completa');
    return cuotaAbiertaLocal(q, l, sexo, edad, region);
  }
  try {
    const { data, error } = await sbPublico().rpc('cuota_autollenado', { p_sexo: sexo, p_edad: edad, p_region: region });
    return error ? true : data !== false;
  } catch (_) { return true; }
}

/** Misma regla que la función de la base: cada dimensión con meta × % de la lista nominal (+10% de holgura). */
export function cuotaAbiertaLocal(q, lista, sexo, edad, region) {
  const tope = (pct) => Math.ceil(((q.meta || 0) * Number(pct || 0) * 1.1) / 100);
  const g = grupoEdad(edad);
  const chk = (dim, v, campo) => {
    const pct = q[dim] && q[dim][v]; if (pct === undefined) return true;
    return lista.filter(campo).length < tope(pct);
  };
  return chk('sexo', sexo, (r) => r.sexo === sexo)
    && chk('grupo_edad', g, (r) => r.edad && grupoEdad(r.edad) === g)
    && chk('region', region, (r) => r.region === region);
}

// ---------------- Panel (supervisor / admin) ----------------
async function paginar(q) {
  const out = []; const N = 1000;
  for (let i = 0; ; i += N) {
    const { data, error } = await q().range(i, i + N - 1);
    if (error) throw error;
    out.push(...data);
    if (data.length < N) break;
  }
  return out;
}

export async function cargarPanel(perfil) {
  if (MODO_PRACTICA) {
    const enc = await store.todos('practica');
    const encuestadores = {};
    enc.filter((r) => r.encuestador_id !== 'autollenado').forEach((r) => { encuestadores[r.encuestador_id] = { id: r.encuestador_id, usuario: r.encuestador_usuario || r.encuestador_id,
      nombre: r.encuestador_nombre || r.encuestador_id, rol: 'encuestador', activo: true }; });
    return { encuestas: enc.map((r) => ({ ...r, revision: r.revision || 'pendiente' })),
      encuestadores: Object.values(encuestadores), secciones: store.pref.get('secciones_practica', []),
      config: store.pref.get('config_practica', {}), verVotos: true };
  }
  const c = sb();
  const [encuestas, encuestadores, secs, cfg] = await Promise.all([
    paginar(() => c.from('encuestas').select('*').order('fin', { ascending: true })),
    c.from('encuestadores').select('*').order('nombre').then((r) => r.data || []),
    c.from('secciones').select('*').order('seccion').then((r) => r.data || []),
    c.from('config').select('*').then((r) => r.data || []),
  ]);
  const verif = await paginar(() => c.from('verificacion').select('*'));
  const mv = new Map(verif.map((v) => [v.encuesta_id, v]));
  encuestas.forEach((r) => { const v = mv.get(r.id); if (v) r.contacto = v; });
  const verVotos = perfil.rol === 'admin';
  if (verVotos) {
    const votos = await paginar(() => c.from('votos').select('*'));
    const m = new Map(votos.map((v) => [v.encuesta_id, v.voto]));
    encuestas.forEach((r) => { r.voto = m.get(r.id) || {}; });
  }
  const config = {}; cfg.forEach((x) => { config[x.clave] = x.valor; });
  return { encuestas, encuestadores, secciones: secs, config, verVotos };
}

export async function revisar(id, revision, nota, perfil) {
  if (MODO_PRACTICA) {
    const t = await store.todos('practica'); const r = t.find((x) => x.id === id);
    if (r) { r.revision = revision; r.revision_nota = nota; await store.guardar('practica', r); }
    return;
  }
  const { error } = await sb().from('encuestas').update({ revision, revision_nota: nota, revisado_por: perfil.id }).eq('id', id);
  if (error) throw error;
}

// Resultado de la llamada de verificación. Al cerrar (confirmada / no la reconoce /
// número falso) se borran nombre y teléfono; "no contestó" los conserva para reintentar.
export const RESULTADOS_FINALES = ['confirmada', 'no_reconoce', 'numero_falso'];
export async function registrarLlamada(id, resultado, nota, perfil, intentosPrevios = 0) {
  const final = RESULTADOS_FINALES.includes(resultado);
  const cambios = { resultado, nota, intentos: intentosPrevios + 1, llamado_por: MODO_PRACTICA ? null : perfil.id,
    actualizado: new Date().toISOString(), ...(final ? { nombre: null, telefono: null } : {}) };
  if (MODO_PRACTICA) {
    const t = await store.todos('practica'); const r = t.find((x) => x.id === id);
    if (r && r.contacto) { Object.assign(r.contacto, cambios); await store.guardar('practica', r); }
    return cambios;
  }
  const { error } = await sb().from('verificacion').update(cambios).eq('encuesta_id', id);
  if (error) throw error;
  return cambios;
}

export async function corregirSeccion(id, cambios) {
  if (MODO_PRACTICA) {
    const t = await store.todos('practica'); const r = t.find((x) => x.id === id);
    if (r) { Object.assign(r, cambios); await store.guardar('practica', r); }
    return;
  }
  const { error } = await sb().from('encuestas').update(cambios).eq('id', id);
  if (error) throw error;
}

export async function activarEncuestador(id, activo) {
  if (MODO_PRACTICA) return;
  const { error } = await sb().from('encuestadores').update({ activo }).eq('id', id);
  if (error) throw error;
}

export async function guardarConfig(clave, valor) {
  if (MODO_PRACTICA) { const c = store.pref.get('config_practica', {}); c[clave] = valor; store.pref.set('config_practica', c); return; }
  const { error } = await sb().from('config').upsert({ clave, valor });
  if (error) throw error;
}

export async function importarSecciones(filas) {
  if (MODO_PRACTICA) { store.pref.set('secciones_practica', filas); return; }
  const { error } = await sb().from('secciones').upsert(filas);
  if (error) throw error;
}
