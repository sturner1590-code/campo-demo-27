// =====================================================================
// Configuración de conexión. Si SUPABASE_URL queda vacío, la app corre
// en MODO PRÁCTICA: todo se guarda solo en el dispositivo (sirve para
// capacitar encuestadores y probar el panel con datos de prueba).
// =====================================================================
export const SUPABASE_URL = '';        // ej. 'https://xxxxxxxx.supabase.co'
export const SUPABASE_ANON_KEY = '';   // anon public key (NO la service_role)

export const APP_VERSION = '1.2.0';
export const META_TOTAL = 1200;              // entrevistas efectivas objetivo
export const ENTREVISTAS_POR_SECCION = 12;
export const DURACION_MINIMA_MIN = 4;        // menos que esto se marca como sospechosa
export const GPS_PRECISION_MAX_M = 150;      // precisión peor que esto se marca

// Alertas de calidad (pestaña Supervisión)
export const SEG_POR_PREGUNTA_MIN = 3;       // promedio de segundos por pregunta; menos = sospechosa
export const PCT_PRIMERA_MAX = 70;           // % de respuestas que son la primera opción; más = sospechosa
export const BOLETA_SEG_MIN = 15;            // segundos totales en las boletas; menos = sospechosa
export const MIN_ENTRE_ENTREVISTAS = 3;      // minutos entre terminar una y empezar otra; menos = sospechosa
export const PCT_VERIFICAR = 20;             // % de entrevistas a verificar por llamada

export const MODO_PRACTICA = !SUPABASE_URL;
