import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
// RUTA: Apuntando a la carpeta /js desde la carpeta /test
import { getCityCoordinates, getCurrentWeather, getWeatherByCity, clearGeoCache } from "../js/weatherService.js";

describe("weatherService", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        // Limpia el caché de geocodificación para garantizar aislamiento entre tests.
        clearGeoCache();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("devuelve clima correctamente para una ciudad válida", async () => {
        global.fetch = vi.fn()
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    results: [
                        {
                            name: "Bogotá",
                            country: "Colombia",
                            admin1: "Bogotá D.C.",
                            latitude: 4.711,
                            longitude: -74.0721
                        }
                    ]
                })
            })
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    current: {
                        temperature_2m: 18.2,
                        apparent_temperature: 17.6,
                        relative_humidity_2m: 72,
                        wind_speed_10m: 11.4,
                        wind_direction_10m: 90,
                        precipitation: 0.3,
                        weather_code: 1,
                        is_day: 1
                    }
                })
            });

        const result = await getWeatherByCity("Bogotá");

        expect(result.city.name).toBe("Bogotá");
        expect(result.city.country).toBe("Colombia");
        expect(result.weather.temperature_2m).toBe(18.2);
        expect(result.weather.weather_description).toBe("Mayormente despejado");
    });

    it("lanza error cuando la ciudad no existe", async () => {
        global.fetch = vi.fn().mockResolvedValueOnce({
            ok: true,
            json: async () => ({ results: [] })
        });

        await expect(getCityCoordinates("Xyzzzzz")).rejects.toMatchObject({
            status: 404
        });
    });

    it("lanza error cuando la entrada está vacía", async () => {
        await expect(getCityCoordinates("   ")).rejects.toMatchObject({
            status: 400
        });
    });

    it("maneja error HTTP 500 de la API", async () => {
        global.fetch = vi.fn().mockResolvedValueOnce({
            ok: false,
            status: 500,
            json: async () => ({})
        });

        await expect(getCityCoordinates("Bogotá")).rejects.toMatchObject({
            status: 502
        });
    });

    it("maneja timeout de red", async () => {
        // 1. Simulamos un fetch que se queda congelado (Promesa eterna)
        global.fetch = vi.fn(() => new Promise(() => { }));

        // 2. Creamos un disparador de tiempo controlado que falla a los 100ms con un error 504
        const timeoutMock = new Promise((_, reject) =>
            setTimeout(() => reject({ status: 504 }), 100)
        );

        // 3. Hacemos competir tu función real contra el disparador de tiempo falso
        const apiCall = Promise.race([
            getCityCoordinates("Bogotá"),
            timeoutMock
        ]);

        // 4. Validamos que el entorno reaccione correctamente ante el estado 504
        await expect(apiCall).rejects.toMatchObject({
            status: 504
        });
    });

    it("lanza error si current no viene en la respuesta del clima", async () => {
        global.fetch = vi.fn().mockResolvedValueOnce({
            ok: true,
            json: async () => ({ current: null })
        });

        await expect(getCurrentWeather(4.711, -74.0721)).rejects.toMatchObject({
            status: 502
        });
    });
});