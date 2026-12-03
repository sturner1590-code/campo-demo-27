// =====================================================================
// Definición del cuestionario (Encuesta Base Nuevo León 2027).
// Cada pantalla es un objeto; el motor (app.js) las recorre en orden y
// salta las que no aplican según `si(r)`, donde r = respuestas.
// Códigos cortos y legibles para que el Excel se pueda leer directo.
// =====================================================================
import {
  MUNICIPIOS, PERSONAJES, FRASES, ATRIBUTOS_TURNER, ESCENARIOS, PARTIDOS, ORDEN_BOLETA, nombrePersonaje,
} from './catalogos.js';

const o = (v, t) => ({ v, t });
const SI_NO = [o('si', 'Sí'), o('no', 'No')];
const APRUEBA = [o('ap_mucho', 'Aprueba mucho'), o('ap_algo', 'Aprueba algo'),
  o('des_algo', 'Desaprueba algo'), o('des_mucho', 'Desaprueba mucho')];
const OPINION5 = [o('muy_buena', 'Muy buena'), o('algo_buena', 'Algo buena'),
  o('regular', 'Regular (espontánea)'), o('algo_mala', 'Algo mala'), o('muy_mala', 'Muy mala')];
const PROBLEMAS = [o('inseguridad', 'Inseguridad'), o('transporte', 'Transporte'), o('agua', 'Agua'),
  o('contaminacion', 'Contaminación'), o('salud', 'Salud'), o('empleo', 'Empleo y salarios'),
  o('corrupcion', 'Corrupción'), o('trafico', 'Tráfico'), o('vivienda', 'Vivienda'), o('otro', 'Otro')];
const PARTIDOS_C1 = [o('MORENA', 'Morena'), o('PAN', 'PAN'), o('PRI', 'PRI'), o('MC', 'MC'),
  o('PVEM', 'PVEM'), o('PT', 'PT'), o('SOMOS', 'Somos')];
const ATRIB_GOB = [o('honesto', 'Honesto'), o('experiencia', 'Con experiencia en gobierno'),
  o('economia', 'Que sepa de economía y empleo'), o('cercano', 'Cercano a la gente'),
  o('no_politico', 'Que no sea político de carrera'), o('seguridad', 'Firme contra la inseguridad'),
  o('federal', 'Que trabaje con el gobierno federal')];
const MEDIOS = [o('tv', 'TV'), o('radio', 'Radio'), o('periodico', 'Periódico'), o('facebook', 'Facebook'),
  o('tiktok', 'TikTok'), o('instagram', 'Instagram'), o('x', 'X (Twitter)'), o('youtube', 'YouTube'),
  o('whatsapp', 'WhatsApp'), o('familia', 'Familia y conocidos')];
const REDES = MEDIOS.filter((m) => ['facebook', 'tiktok', 'instagram', 'x', 'youtube', 'whatsapp'].includes(m.v));
const MUCHO4 = [o('mucho', 'Mucho'), o('algo', 'Algo'), o('poco', 'Poco'), o('nada', 'Nada')];
const ACUERDO4 = [o('muy', 'Muy de acuerdo'), o('algo', 'Algo'), o('poco', 'Poco'), o('nada', 'Nada')];
const conoce = (r, k) => r[`B1_${k}`] === 'si';

export const BLOQUES = {
  F: 'Filtros', A: 'Clima y agenda', B: 'Personajes', C: 'Partidos', D: 'Boleta',
  E: 'Perfil de gobernador', T: 'Fernando Turner y mensajes', G: 'Medios', H: 'Datos del entrevistado',
};

export const ESCOLARIDAD_JEFE = [o('sin', 'Sin instrucción'), o('preescolar', 'Preescolar'),
  o('prim_inc', 'Primaria incompleta'), o('prim', 'Primaria completa'), o('sec_inc', 'Secundaria incompleta'),
  o('sec', 'Secundaria completa'), o('prepa_inc', 'Preparatoria incompleta'), o('prepa', 'Preparatoria completa'),
  o('lic_inc', 'Licenciatura incompleta'), o('lic', 'Licenciatura completa'), o('posgrado', 'Posgrado')];
const num = (max) => Array.from({ length: max + 1 }, (_, i) => o(String(i), i === max ? `${i} o más` : String(i)));

/**
 * Construye la lista de pantallas para una entrevista, aplicando las
 * rotaciones sorteadas al inicio (rot = { B:[...], T3:[...], E1:[...], C1:[...] }).
 */
export function construirPantallas(rot) {
  const P = [];
  const add = (p) => P.push(p);

  // ---------------- Filtros ----------------
  add({ id: 'F1', bloque: 'F', tipo: 'single', key: 'F1', ns: false,
    texto: '¿Acepta participar?',
    nota: 'Leer la presentación textual antes de preguntar. No mencionar aspirantes ni partidos.',
    presentacion: true, opciones: SI_NO, termina: (r) => (r.F1 === 'no' ? 'rechazo' : null) });
  add({ id: 'F2', bloque: 'F', tipo: 'number', key: 'F2', min: 0, max: 110, ns: false,
    texto: '¿Cuántos años cumplidos tiene?', termina: (r) => (r.F2 < 18 ? 'no_elegible' : null) });
  add({ id: 'F3', bloque: 'F', tipo: 'single', key: 'F3', ns: false,
    texto: '¿Tiene credencial para votar vigente con domicilio en Nuevo León?', opciones: SI_NO,
    termina: (r) => (r.F3 === 'no' ? 'no_elegible' : null) });
  add({ id: 'F4', bloque: 'F', tipo: 'single', key: 'F4', ns: false,
    texto: 'Registrar sexo (por observación)', nota: 'No se pregunta. Lo registra el encuestador.',
    opciones: [o('H', 'Hombre'), o('M', 'Mujer')] });
  add({ id: 'CUOTA', bloque: 'F', tipo: 'cuota' });
  add({ id: 'F5', bloque: 'F', tipo: 'domicilio', texto: '¿En qué municipio y en qué colonia vive?' });

  // ---------------- A. Clima y agenda ----------------
  add({ id: 'A1', bloque: 'A', tipo: 'single', key: 'A1',
    texto: 'En general, ¿Nuevo León va por buen camino o por mal camino?',
    opciones: [o('buen', 'Buen camino'), o('mal', 'Mal camino')] });
  add({ id: 'A2', bloque: 'A', tipo: 'single', key: 'A2', otro: true,
    texto: '¿Cuál es el principal problema de Nuevo León hoy?',
    nota: 'Pregunta abierta: NO leer opciones. Marque el código que corresponda.', opciones: PROBLEMAS });
  add({ id: 'A3', bloque: 'A', tipo: 'single', key: 'A3', otro: true, excluir: 'A2',
    texto: '¿Y el segundo?', nota: 'Abierta: NO leer opciones.',
    opciones: [...PROBLEMAS, o('ninguno', 'Ningún otro')] });
  add({ id: 'A4', bloque: 'A', tipo: 'single', key: 'A4',
    texto: '¿Cómo califica la situación económica de su familia comparada con hace un año?',
    opciones: [o('mejor', 'Mejor'), o('igual', 'Igual'), o('peor', 'Peor')] });
  add({ id: 'A5', bloque: 'A', tipo: 'single', key: 'A5', opciones: APRUEBA,
    texto: '¿Aprueba o desaprueba cómo gobierna Samuel García? ¿Mucho o algo?' });
  add({ id: 'A6', bloque: 'A', tipo: 'single', key: 'A6', opciones: APRUEBA,
    texto: '¿Aprueba o desaprueba cómo gobierna la presidenta Claudia Sheinbaum? ¿Mucho o algo?' });
  add({ id: 'A7', bloque: 'A', tipo: 'single', key: 'A7', opciones: APRUEBA,
    texto: '¿Aprueba o desaprueba cómo gobierna el presidente municipal de su municipio? ¿Mucho o algo?' });

  // ---------------- B. Conocimiento y opinión (rotado) ----------------
  rot.B.forEach((k, i) => {
    const n = nombrePersonaje(k);
    add({ id: `B_${k}`, bloque: 'B', tipo: 'compuesta', sub: `${i + 1} de ${rot.B.length}`,
      titulo: n, items: [
        { key: `B1_${k}`, texto: `¿Ha oído hablar de ${n}?`, opciones: SI_NO },
        { key: `B2_${k}`, texto: `¿Su opinión de ${n} es buena o mala? ¿Muy o algo?`, opciones: OPINION5,
          si: (r) => r[`B1_${k}`] === 'si' },
      ] });
  });

  // ---------------- C. Partidos y participación ----------------
  add({ id: 'C1', bloque: 'C', tipo: 'single', key: 'C1',
    texto: 'Independientemente de por quién vote, ¿con qué partido simpatiza más?',
    opciones: [...rot.C1.map((v) => PARTIDOS_C1.find((p) => p.v === v)), o('otro', 'Otro'), o('ninguno', 'Ninguno')] });
  add({ id: 'C2', bloque: 'C', tipo: 'single', key: 'C2', opciones: SI_NO,
    texto: '¿Ha oído hablar del partido Somos?' });
  add({ id: 'C3', bloque: 'C', tipo: 'single', key: 'C3', opciones: OPINION5, si: (r) => r.C2 === 'si',
    texto: '¿Su opinión de Somos es buena o mala? ¿Muy o algo?' });
  add({ id: 'C4', bloque: 'C', tipo: 'single', key: 'C4',
    texto: 'En 2027, ¿qué tan probable es que vaya a votar?',
    opciones: [o('seguro', 'Seguro'), o('probable', 'Probable'), o('poco', 'Poco probable'), o('no', 'No votará')] });
  add({ id: 'C5', bloque: 'C', tipo: 'single', key: 'C5', otro: true,
    texto: '¿Por quién votó para gobernador en 2021?',
    opciones: [o('samuel', 'Samuel García'), o('adrian', 'Adrián de la Garza'), o('larrazabal', 'Fernando Larrazábal'),
      o('clara', 'Clara Luz Flores'), o('otro', 'Otro'), o('no_voto', 'No votó')] });
  add({ id: 'C6', bloque: 'C', tipo: 'single', key: 'C6',
    texto: '¿Por quién votó para presidente en 2024?',
    opciones: [o('sheinbaum', 'Claudia Sheinbaum'), o('xochitl', 'Xóchitl Gálvez'),
      o('maynez', 'Jorge Álvarez Máynez'), o('no_voto', 'No votó')] });

  // ---------------- D. Boleta secreta ----------------
  add({ id: 'D', bloque: 'D', tipo: 'secreto' });

  // ---------------- E. El gobernador que busca la gente ----------------
  const e1 = rot.E1.map((v) => ATRIB_GOB.find((a) => a.v === v));
  add({ id: 'E1_1', bloque: 'E', tipo: 'single', key: 'E1_1', opciones: e1, mostrarTarjeta: true,
    texto: 'De esta lista, ¿qué es lo más importante en el próximo gobernador?' });
  add({ id: 'E1_2', bloque: 'E', tipo: 'single', key: 'E1_2', opciones: e1, excluir: 'E1_1', mostrarTarjeta: true,
    texto: '¿Y lo segundo más importante?' });
  add({ id: 'E2', bloque: 'E', tipo: 'single', key: 'E2',
    texto: '¿Preferiría un gobernador con experiencia política o uno que venga de la empresa y la sociedad?',
    opciones: [o('politico', 'Político con experiencia'), o('empresa', 'De la empresa y la sociedad'), o('igual', 'Le da igual')] });
  add({ id: 'E3', bloque: 'E', tipo: 'single', key: 'E3',
    texto: '¿Votaría por un candidato de un partido nuevo?',
    opciones: [o('si', 'Sí'), o('depende', 'Depende del candidato'), o('no', 'No')] });

  // ---------------- T. Fernando Turner y mensajes ----------------
  add({ id: 'T1', bloque: 'T', tipo: 'text', key: 'T1', si: (r) => conoce(r, 'turner'),
    texto: '¿Qué es lo primero que le viene a la mente al pensar en Fernando Turner?',
    nota: 'Abierta: anotar textual lo que diga.' });
  add({ id: 'T2', bloque: 'T', tipo: 'compuesta', si: (r) => conoce(r, 'turner'),
    titulo: '¿Qué tanto describe a Fernando Turner cada frase?',
    items: ATRIBUTOS_TURNER.map((a) => ({ key: `T2_${a.k}`, texto: a.t, opciones: MUCHO4, fila: true })) });
  rot.T3.forEach((k, i) => {
    const f = FRASES.find((x) => x.k === k);
    add({ id: `T3_${k}`, bloque: 'T', tipo: 'compuesta', sub: `Frase ${i + 1} de ${rot.T3.length}`,
      titulo: `«${f.t}»`, items: [
        { key: `T3_${k}`, texto: '¿Qué tan de acuerdo está con esta frase?', opciones: ACUERDO4 },
        { key: `T4_${k}`, texto: 'Si un candidato le dijera esto, ¿sería más o menos probable que votara por él?',
          opciones: [o('mas', 'Más'), o('igual', 'Igual'), o('menos', 'Menos')] },
      ] });
  });

  // ---------------- G. Medios ----------------
  add({ id: 'G1_1', bloque: 'G', tipo: 'single', key: 'G1_1', opciones: MEDIOS,
    texto: '¿Por qué medio se entera principalmente de lo que pasa en Nuevo León?' });
  add({ id: 'G1_2', bloque: 'G', tipo: 'single', key: 'G1_2', opciones: [...MEDIOS, o('ninguno', 'Ningún otro')],
    excluir: 'G1_1', texto: '¿Y en segundo lugar?' });
  add({ id: 'G2', bloque: 'G', tipo: 'multi', key: 'G2', opciones: REDES, ninguna: 'Ninguna',
    texto: '¿Qué redes sociales usa al menos una vez por semana?', nota: 'Respuesta múltiple.' });
  add({ id: 'G3', bloque: 'G', tipo: 'text', key: 'G3', botonNo: 'No ha visto',
    texto: '¿En las últimas semanas ha visto publicidad de algún político de Nuevo León? ¿De quién?',
    nota: 'Abierta: anotar nombres textuales.' });
  add({ id: 'G4', bloque: 'G', tipo: 'multi', key: 'G4', si: (r) => r.G3 && r.G3 !== 'no' && r.G3 !== 'ns',
    texto: '¿En qué la vio?', nota: 'Respuesta múltiple.',
    opciones: [o('espectacular', 'Espectacular'), o('redes', 'Redes sociales'), o('tv', 'TV'),
      o('radio', 'Radio'), o('bardas', 'Bardas'), o('volantes', 'Volantes')] });

  // ---------------- H. Datos del entrevistado ----------------
  add({ id: 'H1', bloque: 'H', tipo: 'single', key: 'H1', texto: '¿Hasta qué año estudió?',
    opciones: [o('primaria', 'Primaria o menos'), o('secundaria', 'Secundaria'),
      o('prepa', 'Preparatoria'), o('licenciatura', 'Licenciatura o más')] });
  add({ id: 'H2', bloque: 'H', tipo: 'single', key: 'H2', otro: true, texto: '¿A qué se dedica?',
    opciones: [o('empleado', 'Empleado'), o('obrero', 'Obrero'), o('comerciante', 'Comerciante'),
      o('hogar', 'Hogar'), o('estudiante', 'Estudiante'), o('jubilado', 'Jubilado'),
      o('desempleado', 'Desempleado'), o('otro', 'Otro')] });
  add({ id: 'H3', bloque: 'H', tipo: 'compuesta', titulo: 'Nivel socioeconómico (regla AMAI)', items: [
    { key: 'NSE_esc', texto: 'Pensando en el jefe o jefa de hogar, ¿cuál fue el último año de estudios que aprobó?', opciones: ESCOLARIDAD_JEFE, lista: true },
    { key: 'NSE_banos', texto: '¿Cuántos baños completos con regadera y W.C. hay en esta vivienda?', opciones: num(2) },
    { key: 'NSE_autos', texto: '¿Cuántos automóviles o camionetas tienen en su hogar, incluyendo de trabajo?', opciones: num(2) },
    { key: 'NSE_internet', texto: 'Sin tomar en cuenta la conexión móvil del celular, ¿su hogar cuenta con internet?', opciones: SI_NO },
    { key: 'NSE_trabajan', texto: 'De las personas de 14 años o más, ¿cuántas trabajaron en el último mes?', opciones: num(4) },
    { key: 'NSE_cuartos', texto: '¿Cuántos cuartos se usan para dormir, sin contar pasillos ni baños?', opciones: num(4) },
  ] });
  add({ id: 'H4', bloque: 'H', tipo: 'single', key: 'H4', opciones: SI_NO,
    texto: '¿Alguien en su hogar recibe algún programa social del gobierno?' });
  add({ id: 'H5', bloque: 'H', tipo: 'single', key: 'H5', texto: '¿Cuántos años lleva viviendo en Nuevo León?',
    opciones: [o('siempre', 'Toda la vida'), o('mas10', 'Más de 10 años'), o('menos10', 'Menos de 10 años')] });

  // ---------------- Contacto para verificación (opcional) ----------------
  add({ id: 'CONTACTO', bloque: 'H', tipo: 'contacto',
    texto: 'Por último, y solo para verificar que se le realizó esta encuesta, ¿me podría dar su nombre y un teléfono?',
    nota: 'Leer: «Un supervisor podría llamarle para confirmar que lo visitamos. Sus datos NO se juntan con sus respuestas y se borran después de la llamada.» Es opcional.' });

  return P;
}

// ---------------- Bloque secreto: secuencia de boletas ----------------
// Se arma con las respuestas ya dadas dentro del bloque (D6 depende de D2).
export function pasosSecretos(v) {
  const pasos = [
    { key: 'D1', tipo: 'boleta_partidos', pregunta: 'Si hoy fuera la elección para gobernador, ¿por cuál partido votaría?' },
    { key: 'D2', tipo: 'boleta', esc: 'D2', pregunta: 'Si hoy fuera la elección para gobernador y estos fueran los candidatos, ¿por quién votaría?' },
    { key: 'D5', tipo: 'seguridad', pregunta: '¿Qué tan seguro está de su voto en la boleta anterior?',
      opciones: [o('muy', 'Muy seguro'), o('algo', 'Algo seguro'), o('poco', 'Poco seguro'), o('nada', 'Nada seguro')],
      si: (x) => ESCENARIOS.D2.recuadros.some((rc) => rc.c === x.D2) },
    { key: 'D6', tipo: 'boleta', esc: 'D2', sin: v.D2,
      pregunta: 'Si su candidato no participara, ¿por quién votaría?',
      si: (x) => ESCENARIOS.D2.recuadros.some((rc) => rc.c === x.D2) },
    { key: 'D3', tipo: 'boleta', esc: 'D3', pregunta: 'Y si los candidatos fueran estos, ¿por quién votaría?' },
    { key: 'D4', tipo: 'boleta', esc: 'D4', pregunta: 'Y si los candidatos fueran estos, ¿por quién votaría?' },
    { key: 'D7', tipo: 'rechazo', pregunta: 'De estos candidatos, ¿por cuál NUNCA votaría?' },
  ];
  return pasos.filter((p) => !p.si || p.si(v));
}

export const candidatosRechazo = () => {
  const s = new Set();
  Object.values(ESCENARIOS).forEach((e) => e.recuadros.forEach((r) => s.add(r.c)));
  return [...s];
};

// Respuestas fuera de la boleta (botones bajo la boleta)
export const FUERA_BOLETA = [o('no_decide', 'Aún no lo decido'), o('no_votaria', 'No votaría'), o('no_contesta', 'Prefiero no contestar')];

// ---------------- Diccionario de variables (para exportar) ----------------
export function diccionario() {
  const rot = {
    B: PERSONAJES.map((p) => p.k), T3: FRASES.map((f) => f.k),
    E1: ['honesto', 'experiencia', 'economia', 'cercano', 'no_politico', 'seguridad', 'federal'],
    C1: ['MORENA', 'PAN', 'PRI', 'MC', 'PVEM', 'PT', 'SOMOS'],
  };
  const D = [];
  const NSO = o('ns', 'NS/NC');
  construirPantallas(rot).forEach((p) => {
    if (p.tipo === 'compuesta') {
      p.items.forEach((it) => D.push({ key: it.key, bloque: p.bloque,
        texto: it.fila ? `${p.titulo} — ${it.texto}` : `${p.titulo ? p.titulo + ' — ' : ''}${it.texto}`,
        opciones: [...it.opciones, NSO] }));
    } else if (p.tipo === 'municipio') {
      D.push({ key: p.key, bloque: p.bloque, texto: p.texto, opciones: MUNICIPIOS.map((m) => o(m.nombre, m.nombre)) });
    } else if (p.tipo === 'contacto') {
      D.push({ key: 'contacto_dio', bloque: p.bloque, texto: '¿Dio datos de contacto para verificación? (los datos no se exportan)', tipo: 'single',
        opciones: [o('si', 'Sí'), o('no', 'No')] });
    } else if (p.tipo === 'domicilio') {
      D.push({ key: 'F5', bloque: p.bloque, texto: '¿En qué municipio vive?', opciones: MUNICIPIOS.map((m) => o(m.nombre, m.nombre)) });
      D.push({ key: 'F6_colonia', bloque: p.bloque, texto: '¿En qué colonia vive?', tipo: 'text' });
      D.push({ key: 'seccion_origen', bloque: p.bloque, texto: 'Cómo se asignó la sección electoral', tipo: 'single',
        opciones: [o('gps', 'GPS dentro del polígono de la sección'), o('colonia', 'Colonia con una sola sección'),
          o('colonia+zona', 'Colonia con varias secciones: coincide con la zona de trabajo'),
          o('colonia_ambigua', 'Colonia con varias secciones sin GPS: se tomó la primera (revisar)'),
          o('zona', 'Sección de la zona de trabajo (sin GPS ni colonia)'), o('pendiente', 'Sin asignar: revisar'),
          o('manual', 'Corregida por supervisor')] });
    } else if (p.key) {
      D.push({ key: p.key, bloque: p.bloque, texto: p.texto, tipo: p.tipo,
        opciones: p.opciones ? [...p.opciones, ...(p.ns === false ? [] : [NSO])] : null });
      if (p.otro) D.push({ key: `${p.key}_otro`, bloque: p.bloque, texto: `${p.texto} (otro, especifique)`, tipo: 'text' });
    } else if (p.tipo === 'secreto') {
      const candOps = (esc) => [...ESCENARIOS[esc].recuadros.map((rc) => o(rc.c,
        `${nombrePersonaje(rc.c)} (${rc.partidos.join('-')})`)), o('no_registrado', 'Candidato no registrado'), ...FUERA_BOLETA];
      pasosSecretos({ D2: 'adrian' }).forEach((s) => {
        let ops;
        if (s.tipo === 'boleta_partidos') ops = [...ORDEN_BOLETA.map((k) => o(k, PARTIDOS[k].nombre.toUpperCase() === 'MORENA' ? 'Morena' : k)), o('no_registrado', 'Candidato no registrado'), ...FUERA_BOLETA];
        else if (s.tipo === 'boleta') ops = candOps(s.esc);
        else if (s.tipo === 'rechazo') ops = [...candidatosRechazo().map((c) => o(c, nombrePersonaje(c))), o('ninguno', 'Ninguno'), o('no_contesta', 'Prefiero no contestar')];
        else ops = [...s.opciones, o('no_contesta', 'Prefiero no contestar')];
        D.push({ key: s.key, bloque: 'D', texto: `${s.pregunta}${s.esc ? ` [${ESCENARIOS[s.esc].titulo}]` : ''} (boleta secreta)`, opciones: ops, secreto: true });
      });
    }
  });
  return D;
}

/** Etiqueta legible de una respuesta. */
export function etiqueta(dic, key, valor) {
  if (valor === undefined || valor === null || valor === '') return '';
  const d = dic.find((x) => x.key === key);
  const map = (v) => {
    if (v === 'ns') return 'NS/NC';
    const op = d && d.opciones && d.opciones.find((x) => x.v === String(v));
    return op ? op.t : String(v);
  };
  return Array.isArray(valor) ? valor.map(map).join(', ') : map(valor);
}
