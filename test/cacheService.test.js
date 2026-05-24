import { describe, it, expect, beforeEach, vi } from "vitest";
import { saveToCache, getFromCache, CACHE_TTL_MS } from "../js/cacheService.js";

/**
 * localStorage no existe en el entorno Node de Vitest.
 * Se crea un mock funcional antes de cada test para garantizar
 * aislamiento total: cada caso parte de un almacenamiento limpio.
 */
function createLocalStorageMock() {
    let store = {};
    return {
        getItem:    (key)       => store[key] ?? null,
        setItem:    (key, val)  => { store[key] = String(val); },
        removeItem: (key)       => { delete store[key]; },
        clear:      ()          => { store = {}; },
        _store:     () => store  // helper de inspección para los tests
    };
}

describe("cacheService", () => {
    beforeEach(() => {
        vi.stubGlobal("localStorage", createLocalStorageMock());
    });

    // ─── saveToCache ────────────────────────────────────────────────────────────

    it("guarda la entrada con los datos y un timestamp", () => {
        const before = Date.now();
        saveToCache("bogota", { temperature: 22 });
        const after = Date.now();

        const raw = JSON.parse(localStorage._store()["weather_v1_bogota"]);

        expect(raw.data).toEqual({ temperature: 22 });
        expect(raw.timestamp).toBeGreaterThanOrEqual(before);
        expect(raw.timestamp).toBeLessThanOrEqual(after);
    });

    it("no lanza excepción si localStorage está lleno (QuotaExceededError)", () => {
        vi.stubGlobal("localStorage", {
            setItem: () => { throw new DOMException("QuotaExceededError"); },
            getItem: () => null,
            removeItem: () => {}
        });

        expect(() => saveToCache("ciudad", { temp: 5 })).not.toThrow();
    });

    // ─── getFromCache ────────────────────────────────────────────────────────────

    it("retorna los datos cuando la entrada existe y está dentro del TTL", () => {
        saveToCache("madrid", { temperature: 18 });

        const result = getFromCache("madrid");

        expect(result).toEqual({ temperature: 18 });
    });

    it("retorna null cuando la entrada no existe", () => {
        expect(getFromCache("ciudad-inexistente")).toBeNull();
    });

    it("retorna null y elimina la entrada cuando el TTL expiró", () => {
        // Inserta una entrada artificialmente expirada (1 segundo pasado el límite)
        const expiredEntry = JSON.stringify({
            data: { temperature: 10 },
            timestamp: Date.now() - CACHE_TTL_MS - 1000
        });
        localStorage.setItem("weather_v1_lima", expiredEntry);

        const result = getFromCache("lima");

        expect(result).toBeNull();
        expect(localStorage.getItem("weather_v1_lima")).toBeNull();
    });

    it("retorna null y elimina la entrada si el JSON está corrupto", () => {
        localStorage.setItem("weather_v1_corrupta", "{ esto: no es JSON válido }");

        const result = getFromCache("corrupta");

        expect(result).toBeNull();
        expect(localStorage.getItem("weather_v1_corrupta")).toBeNull();
    });
});
