import { describe, it, expect, beforeEach, vi } from "vitest";
import { getDailyForecast, getForecastByCity, clearGeoCache } from "../js/weatherService.js";
import { CACHE_TTL_MS } from "../js/cacheService.js";

// ─── Helpers ──────────────────────────────────────────────────────────────────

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

/** Respuesta diaria reutilizable (5 días). */
const DAILY_RESPONSE = {
    ok: true,
    json: async () => ({
        daily: {
            time:                ["2026-05-22", "2026-05-23", "2026-05-24", "2026-05-25", "2026-05-26"],
            temperature_2m_max:  [25.3, 26.1, 24.8, 23.5, 27.0],
            temperature_2m_min:  [18.1, 17.8, 19.2, 18.9, 16.5],
            weather_code:        [0, 1, 2, 61, 80]
        }
    })
};

// ─── Tests de getDailyForecast ────────────────────────────────────────────────

describe("getDailyForecast", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        clearGeoCache();
        vi.stubGlobal("localStorage", createLocalStorageMock());
    });

    it("retorna 5 objetos con la estructura correcta para el día 0", async () => {
        global.fetch = vi.fn().mockResolvedValueOnce(DAILY_RESPONSE);

        const result = await getDailyForecast(4.711, -74.0721, 5);

        expect(result).toHaveLength(5);
        expect(result[0]).toMatchObject({
            date:        "2026-05-22",
            dayLabel:    "Hoy",
            max:         25.3,
            min:         18.1,
            weatherCode: 0,
            description: "Cielo despejado",
            emoji:       "☀️"
        });
    });

    it("asigna 'Hoy' al primer día y nombres de día distintos al resto", async () => {
        global.fetch = vi.fn().mockResolvedValueOnce(DAILY_RESPONSE);

        const result = await getDailyForecast(4.711, -74.0721, 5);

        expect(result[0].dayLabel).toBe("Hoy");
        result.slice(1).forEach(day => {
            expect(day.dayLabel).not.toBe("Hoy");
            expect(day.dayLabel.length).toBeGreaterThan(1);
        });
    });

    it("mapea emoji y descripción correctamente para cada código", async () => {
        global.fetch = vi.fn().mockResolvedValueOnce(DAILY_RESPONSE);

        const result = await getDailyForecast(4.711, -74.0721, 5);

        // code 0 → ☀️ / "Cielo despejado"
        expect(result[0].emoji).toBe("☀️");
        // code 61 → 🌧️ / "Lluvia débil"
        expect(result[3].emoji).toBe("🌧️");
        expect(result[3].description).toBe("Lluvia débil");
        // code 80 → 🌦️ / "Chubascos de lluvia leves"
        expect(result[4].emoji).toBe("🌦️");
    });

    it("lanza error 502 si la respuesta no incluye el bloque 'daily'", async () => {
        global.fetch = vi.fn().mockResolvedValueOnce({
            ok: true, json: async () => ({ daily: null })
        });

        await expect(getDailyForecast(4.711, -74.0721)).rejects.toMatchObject({ status: 502 });
    });

    it("lanza error 502 si la API responde con HTTP error", async () => {
        global.fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 500 });

        await expect(getDailyForecast(4.711, -74.0721)).rejects.toMatchObject({ status: 502 });
    });
});

// ─── Tests de getForecastByCity ───────────────────────────────────────────────

describe("getForecastByCity", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        clearGeoCache();
        vi.stubGlobal("localStorage", createLocalStorageMock());
    });

    it("retorna pronóstico completo al combinar geocodificación + forecast", async () => {
        global.fetch = vi.fn()
            .mockResolvedValueOnce(GEO_RESPONSE)
            .mockResolvedValueOnce(DAILY_RESPONSE);

        const result = await getForecastByCity("Bogotá", 5);

        expect(result).toHaveLength(5);
        expect(result[0].max).toBe(25.3);
        expect(result[0].dayLabel).toBe("Hoy");
    });

    it("usa el caché y no llama a fetch en la segunda consulta", async () => {
        global.fetch = vi.fn()
            .mockResolvedValueOnce(GEO_RESPONSE)
            .mockResolvedValueOnce(DAILY_RESPONSE);

        await getForecastByCity("Bogotá", 5);          // llena el caché
        clearGeoCache();                                // evita que GEO_CACHE interfiera
        const callsAfterFirst = fetch.mock.calls.length;

        await getForecastByCity("Bogotá", 5);          // debe venir del caché

        expect(fetch.mock.calls.length).toBe(callsAfterFirst); // sin llamadas extra
    });

    it("lanza error 400 si la ciudad está vacía", async () => {
        await expect(getForecastByCity("   ")).rejects.toMatchObject({ status: 400 });
    });

    it("lanza error 404 si la ciudad no existe", async () => {
        global.fetch = vi.fn().mockResolvedValueOnce({
            ok: true, json: async () => ({ results: [] })
        });

        await expect(getForecastByCity("Xyzzzzz")).rejects.toMatchObject({ status: 404 });
    });
});
