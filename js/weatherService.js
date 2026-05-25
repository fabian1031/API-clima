/**
 * Servicio de clima.
 * Contiene toda la lógica de acceso a datos, validación y normalización.
 */

import { saveToCache, getFromCache } from "./cacheService.js";

// Fallback para entornos sin Vite (tests con Node.js / Vitest)
const env = (typeof import.meta !== "undefined" && import.meta.env) || {};
const GEO_API     = env.VITE_GEO_API     ?? "https://geocoding-api.open-meteo.com/v1";
const WEATHER_API = env.VITE_WEATHER_API  ?? "https://api.open-meteo.com/v1";

/**
 * Mapa de errores estándar para devolver mensajes consistentes.
 * @type {Record<string, { status: number, message: string }>}
 */
const ERROR_MAP = {
    INVALID_INPUT: { status: 400, message: "La ciudad ingresada no es válida." },
    CITY_NOT_FOUND: { status: 404, message: "No se encontró una ciudad con ese nombre." },
    NETWORK_ERROR: { status: 503, message: "No fue posible conectar con el servicio meteorológico." },
    TIMEOUT_ERROR: { status: 504, message: "La solicitud tardó demasiado y fue cancelada." },
    API_ERROR: { status: 502, message: "La API respondió con un error inesperado." },
    UNKNOWN_ERROR: { status: 500, message: "Ocurrió un error inesperado." }
};

/**
 * Diccionario completo de weather codes oficiales de Open-Meteo en español.
 * @type {Record<number, string>}
 */
const WEATHER_CODE_ES = {
    0: "Cielo despejado", 1: "Mayormente despejado", 2: "Parcialmente nublado", 3: "Nublado",
    45: "Niebla", 48: "Niebla con escarcha", 51: "Llovizna ligera", 53: "Llovizna moderada",
    55: "Llovizna intensa", 56: "Llovizna helada ligera", 57: "Llovizna helada densa",
    61: "Lluvia débil", 63: "Lluvia moderada", 65: "Lluvia fuerte", 66: "Lluvia helada ligera",
    67: "Lluvia helada fuerte", 71: "Nevada leve", 73: "Nevada moderada", 75: "Nevada fuerte",
    77: "Granizo", 80: "Chubascos de lluvia leves", 81: "Chubascos de lluvia moderados",
    82: "Chubascos de lluvia violentos", 85: "Chubascos de nieve leves", 86: "Chubascos de nieve fuertes",
    95: "Tormenta eléctrica leve o moderada", 96: "Tormenta con granizo leve", 99: "Tormenta con granizo fuerte"
};

/**
 * Normaliza cualquier excepción y extrae el objeto de error final { status, message }.
 * @param {any} error 
 * @returns {{ status: number, message: string }}
 */
function normalizeError(error) {
    // Si ya es un objeto de error de nuestra app, lo devolvemos directamente
    if (error && typeof error.status === "number" && error.message) {
        return error;
    }
    // Si viene empaquetado del formato anterior
    if (error && error.error && typeof error.error.status === "number") {
        return error.error;
    }
    if (error && error.name === "AbortError") {
        return ERROR_MAP.TIMEOUT_ERROR;
    }
    if (error && error.message && error.message.includes("fetch")) {
        return ERROR_MAP.NETWORK_ERROR;
    }
    return ERROR_MAP.UNKNOWN_ERROR;
}

/**
 * Ejecuta una petición fetch con un límite estricto de tiempo (timeout).
 * @param {string} url 
 * @param {number} [timeout=5000] Tiempo límite en milisegundos.
 * @returns {Promise<any>} Instancia parseada de JSON.
 */
async function fetchJsonWithTimeout(url, timeout = 5000) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeout);

    try {
        const response = await fetch(url, { signal: controller.signal });
        clearTimeout(id);

        if (!response.ok) {
            throw ERROR_MAP.API_ERROR;
        }

        return await response.json();
    } catch (error) {
        clearTimeout(id);
        throw error;
    }
}

/**
 * Caché de coordenadas por ciudad (sesión de navegador).
 * Evita llamadas repetidas a la API de geocodificación para la misma ciudad.
 * Clave: nombre de ciudad normalizado (minúsculas, sin espacios extremos).
 * @type {Map<string, Object>}
 */
const GEO_CACHE = new Map();

/**
 * Vacía el caché de coordenadas.
 * Útil en pruebas unitarias para garantizar aislamiento entre casos.
 * @returns {void}
 */
export function clearGeoCache() {
    GEO_CACHE.clear();
}

/**
 * Traduce el código meteorológico numérico a una cadena legible en español.
 * @param {number} code
 * @returns {string} Descripción del clima.
 */
function getWeatherDescription(code) {
    return WEATHER_CODE_ES[code] || "Condiciones desconocidas";
}

/**
 * Devuelve un emoji representativo para un código meteorológico de Open-Meteo.
 * @param {number} code
 * @returns {string} Emoji del estado del tiempo.
 */
function getWeatherEmoji(code) {
    if (code === 0)               return "☀️";
    if (code === 1)               return "🌤️";
    if (code === 2)               return "⛅";
    if (code === 3)               return "☁️";
    if (code >= 45 && code <= 48) return "🌫️";
    if (code >= 51 && code <= 67) return "🌧️";
    if (code >= 71 && code <= 77) return "❄️";
    if (code >= 80 && code <= 82) return "🌦️";
    if (code >= 85 && code <= 86) return "🌨️";
    if (code >= 95)               return "⛈️";
    return "🌡️";
}

/**
 * Formatea la etiqueta del día para una tarjeta de pronóstico.
 * El primer día (índice 0) siempre se muestra como "Hoy".
 * @param {string} dateStr - Fecha en formato ISO `"YYYY-MM-DD"`.
 * @param {number} index   - Posición en el array (0 = hoy).
 * @returns {string} Nombre corto del día en español (ej. `"lun."`) o `"Hoy"`.
 */
function formatDayLabel(dateStr, index) {
    if (index === 0) return "Hoy";
    // Se añade T12:00:00Z para evitar que UTC midnight se interprete
    // como el día anterior en zonas horarias con offset negativo.
    const date = new Date(`${dateStr}T12:00:00Z`);
    return new Intl.DateTimeFormat("es", { weekday: "short" }).format(date);
}

/**
 * Obtiene las coordenadas geográficas de una ciudad dada.
 * @param {string} city 
 * @returns {Promise<{ latitude: number, longitude: number, name: string, country: string, admin1: string }>}
 */
export async function getCityCoordinates(city) {
    if (!city || !city.trim()) {
        throw ERROR_MAP.INVALID_INPUT;
    }

    // Consulta el caché antes de realizar cualquier petición de red.
    const cacheKey = city.trim().toLowerCase();
    if (GEO_CACHE.has(cacheKey)) {
        return GEO_CACHE.get(cacheKey);
    }

    try {
        const url = new URL(`${GEO_API}/search`);
        url.searchParams.set("name", city.trim());
        url.searchParams.set("count", "1");
        url.searchParams.set("language", "es");

        const data = await fetchJsonWithTimeout(url.toString());

        if (!data.results || data.results.length === 0) {
            throw ERROR_MAP.CITY_NOT_FOUND;
        }

        // Guarda el resultado para búsquedas futuras de la misma ciudad.
        GEO_CACHE.set(cacheKey, data.results[0]);
        return data.results[0];
    } catch (error) {
        throw normalizeError(error);
    }
}

/**
 * Recupera las métricas meteorológicas en tiempo real de unas coordenadas específicas.
 * @param {number} lat 
 * @param {number} lon 
 * @returns {Promise<any>} Bloque 'current' de la respuesta de Open-Meteo.
 */
export async function getCurrentWeather(lat, lon) {
    try {
        const url = new URL(`${WEATHER_API}/forecast`);
        url.searchParams.set("latitude", String(lat));
        url.searchParams.set("longitude", String(lon));
        url.searchParams.set(
            "current",
            "temperature_2m,apparent_temperature,relative_humidity_2m,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m"
        );
        url.searchParams.set("wind_speed_unit", "kmh");
        url.searchParams.set("precipitation_unit", "mm");
        url.searchParams.set("forecast_days", "1");
        url.searchParams.set("timezone", "UTC");

        const data = await fetchJsonWithTimeout(url.toString());

        if (!data.current) {
            throw ERROR_MAP.API_ERROR;
        }

        return data.current;
    } catch (error) {
        // 🛠️ CORREGIDO: Lanzamos el error plano normalizado uniformemente
        throw normalizeError(error);
    }
}

/**
 * Orquesta el flujo completo para obtener los datos geográficos y meteorológicos
 * actuales de una ciudad. Internamente realiza dos llamadas a la API de Open-Meteo:
 * primero resuelve las coordenadas de la ciudad y luego consulta el clima en tiempo real.
 *
 * @param {string} city - Nombre de la ciudad a consultar (ej. `"Bogotá"`, `"Madrid"`).
 *   No debe ser una cadena vacía ni contener solo espacios.
 *
 * @returns {Promise<{
 *   city: {
 *     name:    string,
 *     country: string,
 *     admin1:  string
 *   },
 *   weather: {
 *     temperature_2m:        number,
 *     apparent_temperature:  number,
 *     relative_humidity_2m:  number,
 *     wind_speed_10m:        number,
 *     wind_direction_10m:    number,
 *     precipitation:         number,
 *     weather_code:          number,
 *     is_day:                number,
 *     weather_description:   string
 *   }
 * }>} Objeto con dos secciones:
 *   - `city`: datos geográficos de la ciudad encontrada.
 *   - `weather`: métricas meteorológicas actuales más una descripción legible en español.
 *
 * @throws {{ status: 400, message: string }} Si `city` está vacío o solo contiene espacios.
 * @throws {{ status: 404, message: string }} Si no se encuentra ninguna ciudad con ese nombre.
 * @throws {{ status: 502, message: string }} Si la API responde con un error HTTP inesperado.
 * @throws {{ status: 503, message: string }} Si no hay conexión de red con el servicio meteorológico.
 * @throws {{ status: 504, message: string }} Si la solicitud supera el tiempo límite (5 000 ms).
 * @throws {{ status: 500, message: string }} Si ocurre cualquier otro error no clasificado.
 *
 * @example
 * // Consultar el clima actual de una ciudad
 * try {
 *   const resultado = await getWeatherByCity("Medellín");
 *
 *   console.log(resultado.city.name);                      // "Medellín"
 *   console.log(resultado.city.country);                   // "Colombia"
 *   console.log(resultado.weather.temperature_2m);         // 22.5
 *   console.log(resultado.weather.weather_description);    // "Parcialmente nublado"
 * } catch (error) {
 *   // error.status  → código HTTP semántico (400 | 404 | 500 | 502 | 503 | 504)
 *   // error.message → mensaje legible para mostrar al usuario
 *   console.error(`[${error.status}] ${error.message}`);
 * }
 */
export async function getWeatherByCity(city) {
    try {
        const location = await getCityCoordinates(city);
        const weather = await getCurrentWeather(location.latitude, location.longitude);

        return {
            city: {
                name: location.name,
                country: location.country,
                admin1: location.admin1
            },
            weather: {
                ...weather,
                weather_description: getWeatherDescription(weather.weather_code)
            }
        };
    } catch (error) {
        // 🛠️ CORREGIDO: Aquí ya no hay duplicidad de anidamiento .error.error
        throw normalizeError(error);
    }
}

/**
 * Punto de entrada principal para consultar el clima de una ciudad.
 * Implementa el patrón Cache Aside con TTL de 1 hora sobre localStorage:
 *
 *  1. Busca en caché → si hay datos frescos los retorna sin tocar la red.
 *  2. Si expiró o no existe → llama a `getWeatherByCity`, guarda el resultado y lo retorna.
 *  3. Si la escritura en localStorage falla (storage lleno) → el error es silencioso;
 *     los datos se retornan igual desde la API.
 *  4. Si la API falla y el caché está vacío → propaga el error estructurado { status, message }.
 *
 * @param {string} city - Nombre de la ciudad a consultar (ej. `"Buenos Aires"`).
 * @returns {Promise<Object>} Datos meteorológicos normalizados (misma forma que `getWeatherByCity`).
 * @throws {{ status: 400, message: string }} Si `city` está vacío o solo contiene espacios.
 * @throws {{ status: 404, message: string }} Si la ciudad no se encuentra.
 * @throws {{ status: 502|503|504|500, message: string }} En caso de fallo de API o red.
 *
 * @example
 * const data = await getWeather("Buenos Aires");
 * // Segunda llamada en < 1 hora: sin petición de red, respuesta instantánea.
 * const dataFromCache = await getWeather("Buenos Aires");
 */
export async function getWeather(city) {
    if (!city || !city.trim()) {
        throw ERROR_MAP.INVALID_INPUT;
    }

    const cacheKey = city.trim().toLowerCase();

    // 1. Caché disponible y fresco: retornar sin tocar la red.
    const cached = getFromCache(cacheKey);
    if (cached !== null) {
        return cached;
    }

    // 2. Caché vacío o expirado: consultar la API.
    const freshData = await getWeatherByCity(city);

    // 3. Persistir resultado para futuras consultas en la misma sesión.
    //    saveToCache absorbe cualquier error de escritura de forma silenciosa.
    saveToCache(cacheKey, freshData);

    return freshData;
}

// ─── Pronóstico diario ────────────────────────────────────────────────────────

/**
 * Obtiene el pronóstico meteorológico diario para las coordenadas indicadas
 * y devuelve un array de objetos normalizados y listos para renderizar.
 *
 * Open-Meteo retorna los datos en arrays paralelos (un array de fechas,
 * uno de máximas, etc.). Esta función los empareja en objetos individuales
 * por día para facilitar su iteración en la UI.
 *
 * @param {number} lat        - Latitud geográfica.
 * @param {number} lon        - Longitud geográfica.
 * @param {number} [days=5]   - Número de días a consultar (1–16).
 * @returns {Promise<Array<{
 *   date:        string,
 *   dayLabel:    string,
 *   max:         number,
 *   min:         number,
 *   weatherCode: number,
 *   description: string,
 *   emoji:       string
 * }>>} Array con un objeto por día.
 * @throws {{ status: 502, message: string }} Si la API no devuelve el bloque `daily`.
 * @throws {{ status: 503|504|500, message: string }} Por errores de red o timeout.
 */
export async function getDailyForecast(lat, lon, days = 5) {
    try {
        const url = new URL(`${WEATHER_API}/forecast`);
        url.searchParams.set("latitude",     String(lat));
        url.searchParams.set("longitude",    String(lon));
        url.searchParams.set("daily",        "temperature_2m_max,temperature_2m_min,weather_code");
        url.searchParams.set("forecast_days", String(days));
        url.searchParams.set("timezone",     "UTC");

        const data = await fetchJsonWithTimeout(url.toString());

        if (!data.daily) throw ERROR_MAP.API_ERROR;

        const { time, temperature_2m_max, temperature_2m_min, weather_code } = data.daily;

        // Empareja los arrays paralelos en un array de objetos por día.
        return time.map((date, i) => ({
            date,
            dayLabel:    formatDayLabel(date, i),
            max:         temperature_2m_max[i],
            min:         temperature_2m_min[i],
            weatherCode: weather_code[i],
            description: getWeatherDescription(weather_code[i]),
            emoji:       getWeatherEmoji(weather_code[i])
        }));

    } catch (error) {
        throw normalizeError(error);
    }
}

/**
 * Orquesta el flujo completo para obtener el pronóstico diario de una ciudad.
 * Implementa Cache Aside con TTL de 1 hora en localStorage.
 *
 * @param {string} city      - Nombre de la ciudad.
 * @param {number} [days=5]  - Días de pronóstico.
 * @returns {Promise<Array>} Array de pronóstico normalizado (misma forma que `getDailyForecast`).
 * @throws {{ status: 400, message: string }} Si `city` está vacío.
 * @throws {{ status: 404, message: string }} Si la ciudad no se encuentra.
 * @throws {{ status: 502|503|504|500, message: string }} Por errores de API o red.
 */
export async function getForecastByCity(city, days = 5) {
    if (!city || !city.trim()) throw ERROR_MAP.INVALID_INPUT;

    const cacheKey = `forecast_${city.trim().toLowerCase()}_${days}d`;

    const cached = getFromCache(cacheKey);
    if (cached !== null) return cached;

    const location = await getCityCoordinates(city);
    const forecast = await getDailyForecast(location.latitude, location.longitude, days);

    saveToCache(cacheKey, forecast);
    return forecast;
}