import { describe, it, expect, beforeEach, vi } from "vitest";
import { getWeather, clearGeoCache } from "../js/weatherService.js";
import { CACHE_TTL_MS } from "../js/cacheService.js";

/**
 * Mock de localStorage reutilizable entre tests.
 * Se recrea en cada beforeEach para garantizar aislamiento completo.
 */
function createLocalStorageMock() {
    let store = {};
    return {
        getItem:    (key)      => store[key] ?? null,
        setItem:    (key, val) => { store[key] = String(val); },
        removeItem: (key)      => { delete store[key]; },
        clear:      ()         => { store = {}; },
        _store:     ()         => store
    };
}

/** Respuesta de geocodificación reutilizable. */
const GEO_RESPONSE = {
    ok: true,
    json: async () => ({
        results: [{
            name: "Bogotá", country: "Colombia", admin1: "Bogotá D.C.",
            latitude: 4.711, longitude: -74.0721
        }]
    })
};

/** Respuesta de pronóstico reutilizable. */
const WEATHER_RESPONSE = {
    ok: true,
    json: async () => ({
        current: {
            temperature_2m: 18.2, apparent_temperature: 17.6,
            relative_humidity_2m: 72, wind_speed_10m: 11.4,
            wind_direction_10m: 90, precipitation: 0.3,
            weather_code: 1, is_day: 1
        }
    })
};

describe("getWeather — patrón Cache Aside", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        clearGeoCache();                                    // limpia la caché en memoria (GEO_CACHE)
        vi.stubGlobal("localStorage", createLocalStorageMock()); // limpia localStorage
    });

    it("llama a la API y guarda el resultado en caché cuando no hay entrada previa", async () => {
        global.fetch = vi.fn()
            .mockResolvedValueOnce(GEO_RESPONSE)
            .mockResolvedValueOnce(WEATHER_RESPONSE);

        const result = await getWeather("Bogotá");

        // Retorna los datos correctos
        expect(result.city.name).toBe("Bogotá");
        expect(result.weather.temperature_2m).toBe(18.2);

        // Persiste en localStorage para futuras llamadas
        const cached = localStorage.getItem("weather_v1_bogotá");
        expect(cached).not.toBeNull();

        // fetch se ejecutó exactamente dos veces (geo + forecast)
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("retorna datos del caché sin llamar a fetch cuando la entrada es fresca", async () => {
        // Prepara una entrada fresca manualmente en localStorage
        const freshEntry = JSON.stringify({
            data: {
                city:    { name: "Bogotá", country: "Colombia", admin1: "Bogotá D.C." },
                weather: { temperature_2m: 18.2, weather_description: "Mayormente despejado" }
            },
            timestamp: Date.now()   // ahora mismo → dentro del TTL
        });
        localStorage.setItem("weather_v1_bogotá", freshEntry);

        global.fetch = vi.fn();     // no debería llamarse

        const result = await getWeather("Bogotá");

        expect(result.city.name).toBe("Bogotá");
        expect(fetch).not.toHaveBeenCalled(); // ← clave: 0 peticiones de red
    });

    it("llama a la API cuando la entrada del caché expiró", async () => {
        // Inyecta una entrada expirada
        const expiredEntry = JSON.stringify({
            data: { city: { name: "Bogotá" }, weather: { temperature_2m: 5 } },
            timestamp: Date.now() - CACHE_TTL_MS - 1000
        });
        localStorage.setItem("weather_v1_bogotá", expiredEntry);

        global.fetch = vi.fn()
            .mockResolvedValueOnce(GEO_RESPONSE)
            .mockResolvedValueOnce(WEATHER_RESPONSE);

        const result = await getWeather("Bogotá");

        // Recibimos datos frescos de la API, no los expirados (temp: 5)
        expect(result.weather.temperature_2m).toBe(18.2);
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("lanza el error de la API cuando el caché está vacío y la petición falla", async () => {
        global.fetch = vi.fn().mockResolvedValueOnce({
            ok: true,
            json: async () => ({ results: [] })   // ciudad no encontrada → 404
        });

        await expect(getWeather("Xyzzzzz")).rejects.toMatchObject({ status: 404 });
    });
});
