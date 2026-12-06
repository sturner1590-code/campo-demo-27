// =====================================================================
// Cuestionario de AUTOLLENADO («Opinión Nuevo León 2027»): versión corta
// (~3 minutos) que la persona contesta sola desde una liga.
// Usa las MISMAS claves que el cuestionario de campo (F2, A1, B1_x, D2…)
// para que el panel, los cruces y el Excel lo lean igual. Claves nuevas:
//   F4 = 'X' (prefiere no decir su sexo) y ATN (pregunta de atención).
// No menciona patrocinador ni muestra resultados: es una encuesta neutral.
// =====================================================================
import { MUNICIPIOS, PERSONAJES, nombrePersonaje } from './catalogos.js';

const o = (v, t) => ({ v, t });
const SI_NO = [o('si', 'Sí'), o('no', 'No')];
const APRUEBA = [o('ap_mucho', 'Aprueba mucho'), o('ap_algo', 'Aprueba algo'),
  o('des_algo', 'Desaprueba algo'), o('des_mucho', 'Desaprueba mucho')];
// Mismos códigos que en campo (OPINION5), con etiquetas cortas para celular
const OPINION_CORTA = [o('muy_buena', 'Muy buena'), o('algo_buena', 'Buena'), o('regular', 'Regular'),
  o('algo_mala', 'Mala'), o('muy_mala', 'Muy mala')];
const PROBLEMAS = [o('inseguridad', 'Inseguridad'), o('transporte', 'Transporte'), o('agua', 'Agua'),
  o('contaminacion', 'Contaminación'), o('salud', 'Salud'), o('empleo', 'Empleo y salarios'),
  o('corrupcion', 'Corrupción'), o('trafico', 'Tráfico'), o('vivienda', 'Vivienda'), o('otro', 'Otro')];
const PARTIDOS_C1 = [o('MORENA', 'Morena'), o('PAN', 'PAN'), o('PRI', 'PRI'), o('MC', 'MC'),
  o('PVEM', 'PVEM'), o('PT', 'PT'), o('SOMOS', 'Somos')];
const MEDIOS = [o('tv', 'TV'), o('radio', 'Radio'), o('periodico', 'Periódico'), o('facebook', 'Facebook'),
  o('tiktok', 'TikTok'), o('instagram', 'Instagram'), o('x', 'X (Twitter)'), o('youtube', 'YouTube'),
  o('whatsapp', 'WhatsApp'), o('familia', 'Familia y conocidos')];
// Pregunta de atención: la respuesta correcta es 'azul'
export const ATN_CORRECTA = 'azul';
const COLORES = [o('rojo', 'Rojo'), o('verde', 'Verde'), o('azul', 'Azul'), o('amarillo', 'Amarillo')];

export const BLOQUES_AUTO = {
  F: 'Sobre usted', A: 'Nuevo León hoy', B: 'Personajes', C: 'Partidos', D: 'Su voto',
  E: 'El próximo gobernador', G: 'Medios', H: 'Último dato',
};

/** Rotaciones de la versión corta. */
export function rotacionAuto(barajar) {
  return {
    B: barajar(PERSONAJES.map((p) => p.k)),
    C1: barajar(['MORENA', 'PAN', 'PRI', 'MC', 'PVEM', 'PT', 'SOMOS']),
    ATN: barajar(COLORES.map((c) => c.v)),
  };
}

/**
 * Pantallas en orden. Tipos: single, number, domicilio, cuota, conoce (rejilla Sí/No),
 * opinion (rejilla de opinión de los que conoce), boletas (bloque de voto).
 * `termina(r)` cierra la encuesta: 'no_elegible'.
 */
export function pantallasAuto(rot) {
  const P = [];
  const add = (p) => P.push(p);

  add({ id: 'F2', bloque: 'F', tipo: 'number', key: 'F2', min: 0, max: 110, texto: '¿Cuántos años cumplidos tiene?',
    termina: (r) => (r.F2 < 18 ? 'no_elegible' : null) });
  add({ id: 'F3', bloque: 'F', tipo: 'single', key: 'F3', ns: false, opciones: SI_NO,
    texto: '¿Tiene credencial para votar vigente con domicilio en Nuevo León?',
    termina: (r) => (r.F3 === 'no' ? 'no_elegible' : null) });
  add({ id: 'F4', bloque: 'F', tipo: 'single', key: 'F4', ns: false, texto: 'Usted es…',
    opciones: [o('M', 'Mujer'), o('H', 'Hombre'), o('X', 'Prefiero no decir')] });
  add({ id: 'F5', bloque: 'F', tipo: 'domicilio', texto: '¿En qué municipio vive?' });
  add({ id: 'CUOTA', bloque: 'F', tipo: 'cuota' });

  add({ id: 'A1', bloque: 'A', tipo: 'single', key: 'A1', texto: 'En general, ¿Nuevo León va por buen camino o por mal camino?',
    opciones: [o('buen', 'Buen camino'), o('mal', 'Mal camino')] });
  add({ id: 'A2', bloque: 'A', tipo: 'single', key: 'A2', texto: '¿Cuál es el principal problema de Nuevo León hoy?', opciones: PROBLEMAS });
  add({ id: 'A5', bloque: 'A', tipo: 'single', key: 'A5', opciones: APRUEBA,
    texto: '¿Aprueba o desaprueba cómo gobierna Samuel García?' });

  add({ id: 'B1', bloque: 'B', tipo: 'conoce', texto: '¿Ha oído hablar de…?', orden: rot.B });
  add({ id: 'B2', bloque: 'B', tipo: 'opinion', texto: '¿Qué opinión tiene de…?', orden: rot.B, opciones: OPINION_CORTA,
    si: (r) => rot.B.some((k) => r[`B1_${k}`] === 'si') });

  add({ id: 'C1', bloque: 'C', tipo: 'single', key: 'C1', texto: 'Independientemente de por quién vote, ¿con qué partido simpatiza más?',
    opciones: [...rot.C1.map((v) => PARTIDOS_C1.find((p) => p.v === v)), o('otro', 'Otro'), o('ninguno', 'Ninguno')] });
  add({ id: 'C4', bloque: 'C', tipo: 'single', key: 'C4', texto: 'En 2027, ¿qué tan probable es que vaya a votar?',
    opciones: [o('seguro', 'Seguro'), o('probable', 'Probable'), o('poco', 'Poco probable'), o('no', 'No votará')] });

  add({ id: 'D', bloque: 'D', tipo: 'boletas' });

  add({ id: 'ATN', bloque: 'E', tipo: 'single', key: 'ATN', ns: false,
    texto: 'Para confirmar que está leyendo con atención, toque la opción «Azul».',
    opciones: rot.ATN.map((v) => COLORES.find((c) => c.v === v)) });
  add({ id: 'E2', bloque: 'E', tipo: 'single', key: 'E2',
    texto: '¿Preferiría un gobernador con experiencia política o uno que venga de la empresa y la sociedad?',
    opciones: [o('politico', 'Político con experiencia'), o('empresa', 'De la empresa y la sociedad'), o('igual', 'Me da igual')] });
  add({ id: 'E3', bloque: 'E', tipo: 'single', key: 'E3', texto: '¿Votaría por un candidato de un partido nuevo?',
    opciones: [o('si', 'Sí'), o('depende', 'Depende del candidato'), o('no', 'No')] });
  add({ id: 'G1_1', bloque: 'G', tipo: 'single', key: 'G1_1', opciones: MEDIOS,
    texto: '¿Por qué medio se entera principalmente de lo que pasa en Nuevo León?' });
  add({ id: 'H1', bloque: 'H', tipo: 'single', key: 'H1', texto: '¿Hasta qué año estudió?',
    opciones: [o('primaria', 'Primaria o menos'), o('secundaria', 'Secundaria'), o('prepa', 'Preparatoria'), o('licenciatura', 'Licenciatura o más')] });
  // Opcional, al final: confirma el municipio declarado con la ubicación del teléfono. NO se guarda el punto,
  // solo el resultado (UBI): coincide | otro_municipio | fuera_nl | imprecisa | negado | no_compartio | sin_gps.
  add({ id: 'UBI', bloque: 'H', tipo: 'ubicacion' });
  return P;
}

/** Pasos del bloque de voto en autollenado (subconjunto de la boleta de campo). */
export const PASOS_VOTO_AUTO = ['D1', 'D2', 'D3', 'D4', 'D7'];

export const municipiosLista = () => MUNICIPIOS.map((m) => m.nombre);
export { nombrePersonaje };
