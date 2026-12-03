// =====================================================================
// Datos de PRUEBA para el modo práctica (no son resultados reales).
// Recorre el cuestionario con respuestas al azar para probar el panel.
// =====================================================================
import { construirPantallas, candidatosRechazo } from './cuestionario.js';
import { MUNICIPIOS, PERSONAJES, FRASES, ESCENARIOS } from './catalogos.js';
import * as store from './store.js';

const rnd = (a) => a[Math.floor(Math.random() * a.length)];
const barajar = (a) => [...a].sort(() => Math.random() - 0.5);
const pesado = (pares) => { const t = pares.reduce((s, p) => s + p[1], 0); let x = Math.random() * t; for (const [v, w] of pares) { if ((x -= w) <= 0) return v; } return pares[0][0]; };
const CENTRO = { amm: [25.6866, -100.3161, 0.12], periferia: [25.75, -100.1, 0.35], norte: [26.5, -100.0, 0.6], sur: [24.9, -99.7, 0.6] };
const ENC = ['ana.r', 'luis.g', 'marta.s', 'jorge.v', 'paty.c', 'raul.m'];

export async function generarPrueba(n = 300) {
  const secciones = [];
  for (let i = 0; i < 100; i++) {
    const region = pesado([['amm', 80], ['periferia', 9], ['norte', 4], ['sur', 7]]);
    const mun = rnd(MUNICIPIOS.filter((m) => m.region === region));
    secciones.push({ seccion: 100 + Math.floor(Math.random() * 2500), municipio: mun.nombre, region, meta: 12, cuotas: {} });
  }
  // No se guardan como "muestra": eso solo lo define el admin al importar las secciones reales.
  const ahora = Date.now();
  // Cada encuestador trabaja en secuencia, de 9:00 a 20:00, empezando hace 7 días.
  const cursor = {};
  const inicioDia = (t) => { const d = new Date(t); d.setHours(9, 0, 0, 0); return d.getTime(); };
  for (let i = 0; i < n; i++) {
    const s = rnd(secciones); const enc = rnd(ENC);
    const rot = { B: barajar(PERSONAJES.map((p) => p.k)), T3: barajar(FRASES.map((f) => f.k)),
      E1: barajar(['honesto', 'experiencia', 'economia', 'cercano', 'no_politico', 'seguridad', 'federal']),
      C1: barajar(['MORENA', 'PAN', 'PRI', 'MC', 'PVEM', 'PT', 'SOMOS']) };
    const r = {}; let estado = 'completa';
    const P = construirPantallas(rot);
    for (const p of P) {
      if (p.si && !p.si(r)) continue;
      if (p.id === 'F1') { r.F1 = Math.random() < 0.18 ? 'no' : 'si'; if (r.F1 === 'no') { estado = 'rechazo'; break; } continue; }
      if (p.id === 'F2') { r.F2 = 18 + Math.floor(Math.random() * 62); continue; }
      if (p.id === 'F3') { r.F3 = Math.random() < 0.03 ? 'no' : 'si'; if (r.F3 === 'no') { estado = 'no_elegible'; break; } continue; }
      if (p.tipo === 'cuota' || p.tipo === 'secreto') continue;
      if (p.tipo === 'municipio') { r.F5 = s.municipio; continue; }
      if (p.tipo === 'domicilio') { r.F5 = s.municipio; r.F6_colonia = 'Colonia de prueba'; r.seccion_origen = Math.random() < 0.9 ? 'gps' : 'colonia'; continue; }
      if (p.tipo === 'number') continue;
      if (p.tipo === 'text') { r[p.key] = Math.random() < 0.4 ? 'ns' : rnd(['Empresario', 'No lo conozco bien', 'Industria', 'Buena persona', 'Político nuevo']); continue; }
      if (p.tipo === 'multi') { r[p.key] = barajar(p.opciones.map((o) => o.v)).slice(0, 1 + Math.floor(Math.random() * 3)); continue; }
      if (p.tipo === 'compuesta') {
        p.items.forEach((it) => {
          if (it.si && !it.si(r)) return;
          if (it.key === 'B1_control') { r[it.key] = Math.random() < 0.12 ? 'si' : 'no'; return; }
          if (it.key === 'B1_turner') { r[it.key] = Math.random() < 0.22 ? 'si' : 'no'; return; }
          r[it.key] = Math.random() < 0.05 ? 'ns' : rnd(it.opciones).v;
        });
        continue;
      }
      if (p.tipo === 'single') {
        let ops = p.opciones.filter(Boolean); if (p.excluir) ops = ops.filter((o) => o.v !== r[p.excluir]);
        r[p.key] = Math.random() < 0.04 ? 'ns' : rnd(ops).v;
      }
    }
    const voto = {};
    if (estado === 'completa') {
      voto.D1 = pesado([['MORENA', 30], ['MC', 28], ['PAN', 12], ['PRI', 10], ['SOMOS', 5], ['PVEM', 2], ['PT', 2], ['no_decide', 9], ['no_contesta', 2]]);
      const elegir = (esc, sin) => {
        const cs = ESCENARIOS[esc].recuadros.map((x) => x.c).filter((c) => c !== sin);
        return Math.random() < 0.12 ? rnd(['no_decide', 'no_contesta', 'no_votaria']) : rnd(cs.concat(cs.includes('mariana') ? ['mariana'] : []));
      };
      voto.D2 = elegir('D2');
      if (ESCENARIOS.D2.recuadros.some((x) => x.c === voto.D2)) { voto.D5 = rnd(['muy', 'algo', 'poco', 'nada']); voto.D6 = elegir('D2', voto.D2); }
      voto.D3 = elegir('D3'); voto.D4 = elegir('D4');
      voto.D7 = Math.random() < 0.2 ? 'ninguno' : rnd(candidatosRechazo());
      r.D_estado = 'completo';
    }
    const sexo = Math.random() < 0.5 ? 'H' : 'M';
    if (estado === 'completa') r.F4 = sexo;
    // "raul.m" simula a un encuestador que inventa entrevistas: rápido, pegadas y siempre la primera opción
    const tramposo = enc === 'raul.m' && Math.random() < 0.6;
    const dur = estado !== 'completa' ? 40 + Math.random() * 80 : tramposo ? 150 + Math.random() * 200 : 420 + Math.random() * 420;
    if (!cursor[enc]) cursor[enc] = inicioDia(ahora - 7 * 864e5) + Math.random() * 36e5;
    let ini = cursor[enc] + (tramposo ? 30 + Math.random() * 90 : 300 + Math.random() * 1500) * 1000;
    if (new Date(ini).getHours() >= 20) ini = inicioDia(ini + 864e5) + Math.random() * 18e5;
    const fin = Math.min(ini + dur * 1000, ahora);
    cursor[enc] = fin;
    const [la, ln, sp] = CENTRO[s.region];
    const sinGPS = Math.random() < 0.03;
    const comp = estado === 'completa';
    if (comp) r.D_seg = tramposo ? 6 + Math.floor(Math.random() * 8) : 40 + Math.floor(Math.random() * 80);
    const calidad = comp ? {
      seg_por_pregunta: +(tramposo ? 1.2 + Math.random() * 1.5 : 4 + Math.random() * 5).toFixed(1),
      pct_rapidas: tramposo ? 45 + Math.floor(Math.random() * 40) : Math.floor(Math.random() * 12),
      pct_primera: tramposo ? 72 + Math.floor(Math.random() * 25) : 15 + Math.floor(Math.random() * 25),
      n_preguntas: 80, boleta_seg: r.D_seg,
    } : {};
    const NOMBRES = ['María', 'José', 'Juan', 'Guadalupe', 'Rosa', 'Luis', 'Ana', 'Carlos', 'Elena', 'Jorge'];
    let contacto = null;
    if (comp && Math.random() < (tramposo ? 0.9 : 0.55)) {
      r.contacto_dio = 'si';
      const res = Math.random();
      contacto = { nombre: rnd(NOMBRES), telefono: `81${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, intentos: 0,
        resultado: res < 0.7 ? 'pendiente' : res < 0.8 ? 'no_contesto' : tramposo ? 'no_reconoce' : 'confirmada' };
      if (['confirmada', 'no_reconoce'].includes(contacto.resultado)) { contacto.intentos = 1; contacto.nombre = null; contacto.telefono = null;
        contacto.nota = contacto.resultado === 'confirmada' ? 'Confirmó visita y edad' : 'Dice que nadie lo visitó'; }
      if (contacto.resultado === 'no_contesto') contacto.intentos = 1;
    } else if (comp) r.contacto_dio = 'no';
    await store.guardar('practica', {
      calidad, contacto,
      id: store.uuid(), folio: `${enc}-${String(i + 1).padStart(4, '0')}`.toUpperCase(), estado,
      seccion: s.seccion, municipio: s.municipio, region: s.region,
      sexo: estado === 'completa' ? sexo : null, edad: r.F2 || null,
      lat: sinGPS ? null : la + (Math.random() - 0.5) * sp, lng: sinGPS ? null : ln + (Math.random() - 0.5) * sp,
      gps_precision: sinGPS ? null : Math.round(5 + Math.random() * (Math.random() < 0.05 ? 400 : 40)),
      inicio: new Date(ini).toISOString(), fin: new Date(fin).toISOString(),
      duracion_seg: Math.round((fin - ini) / 1000), respuestas: r, rotaciones: rot, voto,
      encuestador_id: enc, encuestador_usuario: enc, encuestador_nombre: enc, prueba: true,
      revision: contacto?.resultado === 'confirmada' ? 'verificada' : contacto?.resultado === 'no_reconoce' ? 'anulada' : 'pendiente',
    });
  }
}

/** Borra solo las entrevistas ficticias (conserva las que hizo el usuario) y genera nuevas. */
export async function regenerarPrueba(n = 300) {
  const t = await store.todos('practica');
  for (const r of t) if (r.prueba) await store.borrar('practica', r.id);
  await generarPrueba(n);
}

export async function borrarPrueba() { await store.vaciar('practica'); store.pref.del('secciones_practica'); }
