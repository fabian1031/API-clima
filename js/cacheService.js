/**
 * Servicio de caché.
 * Implementa el patrón Cache Aside con TTL (Time-to-Live) sobre localStorage.
 * Usado por weatherService para evitar peticiones redundantes a Open-Meteo.
 */

/**
 * Tiempo de vida del caché en milisegundos.
 * Se exporta para que los tests puedan construir entradas ya expiradas.
 * @constant {number}
 */
export const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hora

/**
 * Prefijo que aísla las claves de esta app en localStorage
 * y facilita identificar y borrar entradas en masa si fuese necesario.
 * @constant {string}
 */
const CACHE_PREFIX = "weather_v1_";

/**
 * Persiste datos en localStorage junto con el timestamp actual.
 *
 * Fallo silencioso: si el almacenamiento está lleno (QuotaExceededError)
 * o no está disponible (modo privado, entorno SSR), registra una advertencia
 * en consola y continúa sin interrumpir el flujo de la aplicación.
 *
 * @param {string} key  - Identificador único de la entrada (ej. ciudad normalizada).
 * @param {Object} data - Datos meteorológicos a persistir.
 * @returns {void}
 */
export function saveToCache(key, data) {
    try {
        const entry = JSON.stringify({
            data,
            timestamp: Date.now()
        });
        localStorage.setItem(CACHE_PREFIX + key, entry);
    } catch (error) {
        console.warn(`[cache] No se pudo guardar "${key}":`, error.message);
    }
}

/**
 * Recupera una entrada del caché si existe y no ha expirado (< CACHE_TTL_MS).
 * Elimina automáticamente las entradas expiradas o con JSON corrupto
 * para liberar espacio sin requerir un proceso de limpieza externo.
 *
 * @param {string} key - Identificador de la entrada a recuperar.
 * @returns {Object|null} Los datos guardados, o null si expiraron o no existen.
 */
export function getFromCache(key) {
    try {
        const raw = localStorage.getItem(CACHE_PREFIX + key);
        if (!raw) return null;

        const { data, timestamp } = JSON.parse(raw);

        if (Date.now() - timestamp < CACHE_TTL_MS) {
            return data;
        }

        // Expirado: eliminar para no ocupar espacio innecesario.
        localStorage.removeItem(CACHE_PREFIX + key);
        return null;

    } catch (error) {
        // JSON inválido u otro error de lectura: descartar la entrada corrupta.
        console.warn(`[cache] Entrada corrupta en "${key}", se descartó:`, error.message);
        localStorage.removeItem(CACHE_PREFIX + key);
        return null;
    }
}
