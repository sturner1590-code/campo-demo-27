// =====================================================================
// Catálogos editables: municipios, partidos, personajes, escenarios y
// frases. Antes de salir a campo, ajustar aquí los escenarios de voto
// (por ejemplo, si PRI y PAN no van en coalición).
// =====================================================================

export const REGIONES = {
  amm: 'Área metropolitana',
  periferia: 'Periferia metropolitana',
  norte: 'Norte rural',
  sur: 'Sur rural',
};

// 51 municipios de Nuevo León con su región de estratificación
// (la asignación de región es de trabajo; ajustarla al diseño muestral final).
export const MUNICIPIOS = [
  ['Abasolo', 'periferia'], ['Agualeguas', 'norte'], ['Allende', 'sur'], ['Anáhuac', 'norte'],
  ['Apodaca', 'amm'], ['Aramberri', 'sur'], ['Bustamante', 'norte'], ['Cadereyta Jiménez', 'periferia'],
  ['Cerralvo', 'norte'], ['China', 'norte'], ['Ciénega de Flores', 'periferia'], ['Doctor Arroyo', 'sur'],
  ['Doctor Coss', 'norte'], ['Doctor González', 'periferia'], ['El Carmen', 'periferia'], ['Galeana', 'sur'],
  ['García', 'amm'], ['General Bravo', 'norte'], ['General Escobedo', 'amm'], ['General Terán', 'sur'],
  ['General Treviño', 'norte'], ['General Zaragoza', 'sur'], ['General Zuazua', 'periferia'], ['Guadalupe', 'amm'],
  ['Hidalgo', 'periferia'], ['Higueras', 'periferia'], ['Hualahuises', 'sur'], ['Iturbide', 'sur'],
  ['Juárez', 'amm'], ['Lampazos de Naranjo', 'norte'], ['Linares', 'sur'], ['Los Aldamas', 'norte'],
  ['Los Herreras', 'norte'], ['Los Ramones', 'norte'], ['Marín', 'periferia'], ['Melchor Ocampo', 'norte'],
  ['Mier y Noriega', 'sur'], ['Mina', 'periferia'], ['Montemorelos', 'sur'], ['Monterrey', 'amm'],
  ['Parás', 'norte'], ['Pesquería', 'periferia'], ['Rayones', 'sur'], ['Sabinas Hidalgo', 'norte'],
  ['Salinas Victoria', 'periferia'], ['San Nicolás de los Garza', 'amm'], ['San Pedro Garza García', 'amm'],
  ['Santa Catarina', 'amm'], ['Santiago', 'periferia'], ['Vallecillo', 'norte'], ['Villaldama', 'norte'],
].map(([nombre, region]) => ({ nombre, region }));

export const regionDe = (municipio) =>
  (MUNICIPIOS.find((m) => m.nombre === municipio) || {}).region || '';

// Partidos en el orden en que aparecen en la boleta.
// Los emblemas son estilizados (colores + siglas), no logotipos oficiales.
export const PARTIDOS = {
  PAN:    { nombre: 'PAN',    fondo: '#0B4EA2', texto: '#FFFFFF', estilo: 'circulo' },
  PRI:    { nombre: 'PRI',    fondo: 'tricolor', texto: '#111111', estilo: 'tricolor' },
  PVEM:   { nombre: 'VERDE',  fondo: '#3DA944', texto: '#FFFFFF', estilo: 'plano' },
  PT:     { nombre: 'PT',     fondo: '#D7262E', texto: '#FFD200', estilo: 'estrella' },
  MC:     { nombre: 'MC',     fondo: '#FF7A00', texto: '#FFFFFF', estilo: 'plano' },
  MORENA: { nombre: 'morena', fondo: '#8C1D40', texto: '#FFFFFF', estilo: 'minus' },
  SOMOS:  { nombre: 'SOMOS',  fondo: '#E6007E', texto: '#FFFFFF', estilo: 'plano' },
};
export const ORDEN_BOLETA = ['PAN', 'PRI', 'PVEM', 'PT', 'MC', 'MORENA', 'SOMOS'];

// Personajes del bloque B (se rotan). "control" es un nombre ficticio:
// mide cuánta gente dice conocer a alguien que no existe.
export const PERSONAJES = [
  { k: 'clara',     n: 'Clara Luz Flores' },
  { k: 'waldo',     n: 'Waldo Fernández' },
  { k: 'mijes',     n: 'Andrés Mijes' },
  { k: 'tatiana',   n: 'Tatiana Clouthier' },
  { k: 'mariana',   n: 'Mariana Rodríguez' },
  { k: 'miguel',    n: 'Miguel Ángel Flores' },
  { k: 'adrian',    n: 'Adrián de la Garza' },
  { k: 'carlos',    n: 'Carlos de la Fuente' },
  { k: 'annia',     n: 'Annia Gómez' },
  { k: 'ildefonso', n: 'Ildefonso Guajardo' },
  { k: 'turner',    n: 'Fernando Turner' },
  { k: 'control',   n: 'Julián Arredondo Peña', control: true },
];
export const nombrePersonaje = (k) => (PERSONAJES.find((p) => p.k === k) || {}).n || k;

// Escenarios de la boleta simulada. Cada recuadro: partidos (1 o 2 si es
// coalición) + candidato. Se dibujan en el orden de ORDEN_BOLETA.
export const ESCENARIOS = {
  D2: { titulo: 'Escenario 1', recuadros: [
    { partidos: ['PAN', 'PRI'], c: 'adrian' },
    { partidos: ['MC'], c: 'mariana' },
    { partidos: ['MORENA'], c: 'clara' },
    { partidos: ['SOMOS'], c: 'turner' },
  ] },
  D3: { titulo: 'Escenario 2', recuadros: [
    { partidos: ['PAN', 'PRI'], c: 'adrian' },
    { partidos: ['MC'], c: 'miguel' },
    { partidos: ['MORENA'], c: 'waldo' },
    { partidos: ['SOMOS'], c: 'turner' },
  ] },
  D4: { titulo: 'Escenario 3', recuadros: [
    { partidos: ['PAN'], c: 'carlos' },
    { partidos: ['PRI'], c: 'adrian' },
    { partidos: ['MC'], c: 'mariana' },
    { partidos: ['MORENA'], c: 'mijes' },
    { partidos: ['SOMOS'], c: 'turner' },
  ] },
};

// Frases de prueba de mensajes (bloque F3/F4, se rotan). Máximo 5.
export const FRASES = [
  { k: 'empleo',     t: 'Nuevo León necesita a alguien que sepa crear empleos, no a otro político de carrera.' },
  { k: 'partidos',   t: 'Los partidos de siempre ya tuvieron su oportunidad.' },
  { k: 'transporte', t: 'El transporte y el agua deben ser la prioridad del próximo gobierno.' },
  { k: 'publicidad', t: 'Se gasta mucho dinero en publicidad y poco en resolver problemas.' },
  { k: 'federal',    t: 'Nuevo León necesita un gobernador que se lleve bien con el gobierno federal.' },
];

export const ATRIBUTOS_TURNER = [
  { k: 'honesto', t: 'Honesto' }, { k: 'capaz', t: 'Capaz' }, { k: 'cercano', t: 'Cercano a la gente' },
  { k: 'conoce', t: 'Conoce Nuevo León' }, { k: 'plan', t: 'Tiene un plan claro' }, { k: 'ganar', t: 'Puede ganar' },
];
