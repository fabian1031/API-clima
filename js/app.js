import { getWeather, getForecastByCity } from "./weatherService.js";

/**
 * Capa de UI.
 * Orquesta eventos y renderiza de forma segura evitando XSS.
 */

// ─── Referencias al DOM ───────────────────────────────────────────────────────
const form           = document.getElementById("weatherForm");
const input          = document.getElementById("cityInput");
const statusEl       = document.getElementById("status");
const errorBox       = document.getElementById("errorBox");
const resultsSection = document.getElementById("resultsSection");
const button         = document.getElementById("searchBtn");
const buttonText     = document.getElementById("buttonText");
const spinner        = document.getElementById("spinner");

// Clima actual
const cityTitle          = document.getElementById("cityTitle");
const cityMeta           = document.getElementById("cityMeta");
const weatherBadge       = document.getElementById("weatherBadge");
const temperature        = document.getElementById("temperature");
const apparentTemperature = document.getElementById("apparentTemperature");
const humidity           = document.getElementById("humidity");
const windSpeed          = document.getElementById("windSpeed");
const windDirection      = document.getElementById("windDirection");
const precipitation      = document.getElementById("precipitation");
const weatherDescription = document.getElementById("weatherDescription");

// Pronóstico 5 días
const forecastSection = document.getElementById("forecastSection");
const forecastGrid    = document.getElementById("forecastGrid");

// ─── Utilidades ───────────────────────────────────────────────────────────────

/**
 * Asigna texto de forma segura (evita XSS).
 * @param {HTMLElement} el
 * @param {string} value
 */
function setText(el, value) {
    el.textContent = value;
}

/**
 * Muestra/oculta el estado de carga.
 * @param {boolean} isLoading
 */
function setLoading(isLoading) {
    button.disabled = isLoading;
    spinner.classList.toggle("hidden", !isLoading);
    buttonText.textContent = isLoading ? "Buscando..." : "Buscar";
    setText(statusEl, isLoading ? "Cargando datos meteorológicos..." : "");
}

/**
 * Muestra un mensaje de error amigable al usuario.
 * @param {string} message
 */
function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove("hidden");
}

/** Oculta el bloque de error. */
function clearError() {
    errorBox.textContent = "";
    errorBox.classList.add("hidden");
}

/**
 * Formatea la dirección del viento en grados a punto cardinal.
 * @param {number} degrees
 * @returns {string}
 */
function formatWindDirection(degrees) {
    const dirs = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
    const index = Math.round(degrees / 45) % 8;
    return `${degrees}° (${dirs[index]})`;
}

// ─── Renderizado ──────────────────────────────────────────────────────────────

/**
 * Renderiza el panel de clima actual.
 * @param {Object} data - Respuesta normalizada de `getWeather`.
 */
function renderWeather(data) {
    const { city, weather } = data;

    setText(cityTitle,          city.name);
    setText(cityMeta,           `${[city.admin1, city.country].filter(Boolean).join(", ")}`);
    setText(weatherBadge,       weather.is_day === 1 ? "☀️ Día" : "🌙 Noche");
    setText(temperature,        `${weather.temperature_2m} °C`);
    setText(apparentTemperature,`${weather.apparent_temperature} °C`);
    setText(humidity,           `${weather.relative_humidity_2m} %`);
    setText(windSpeed,          `${weather.wind_speed_10m} km/h`);
    setText(windDirection,      formatWindDirection(weather.wind_direction_10m));
    setText(precipitation,      `${weather.precipitation} mm`);
    setText(weatherDescription, weather.weather_description);

    resultsSection.classList.remove("hidden");
}

/**
 * Renderiza el panel de pronóstico de 5 días.
 * Genera dinámicamente una tarjeta por día usando createElement
 * para mantener la protección contra XSS de forma consistente.
 *
 * @param {Array<{
 *   dayLabel:    string,
 *   emoji:       string,
 *   description: string,
 *   max:         number,
 *   min:         number
 * }>} days - Array de pronóstico normalizado.
 */
function renderForecast(days) {
    forecastGrid.innerHTML = "";

    days.forEach(day => {
        const card    = document.createElement("article");
        const dayEl   = document.createElement("span");
        const emojiEl = document.createElement("span");
        const descEl  = document.createElement("span");
        const maxEl   = document.createElement("span");
        const minEl   = document.createElement("span");

        card.className    = "forecast__card";
        dayEl.className   = "forecast__day";
        emojiEl.className = "forecast__emoji";
        descEl.className  = "forecast__description";
        maxEl.className   = "forecast__max";
        minEl.className   = "forecast__min";

        setText(dayEl,   day.dayLabel);
        setText(emojiEl, day.emoji);
        setText(descEl,  day.description);
        setText(maxEl,   `↑ ${day.max} °C`);
        setText(minEl,   `↓ ${day.min} °C`);

        card.append(dayEl, emojiEl, descEl, maxEl, minEl);
        forecastGrid.appendChild(card);
    });

    forecastSection.classList.remove("hidden");
}

// ─── Controlador principal ────────────────────────────────────────────────────

/**
 * Ejecuta el flujo principal al enviar el formulario.
 * Clima actual y pronóstico se cargan en paralelo con Promise.all
 * para minimizar el tiempo de espera total.
 *
 * @param {SubmitEvent} event
 */
async function handleSubmit(event) {
    event.preventDefault();
    clearError();
    resultsSection.classList.add("hidden");
    forecastSection.classList.add("hidden");

    const city = input.value.trim();

    if (!city) {
        showError("Escribe el nombre de una ciudad válida.");
        return;
    }

    setLoading(true);

    try {
        const [weatherData, forecastData] = await Promise.all([
            getWeather(city),
            getForecastByCity(city, 5)
        ]);

        renderWeather(weatherData);
        renderForecast(forecastData);

    } catch (error) {
        const message = error && typeof error === "object" && "message" in error
            ? String(error.message)
            : "Ocurrió un error inesperado.";

        showError(message);
    } finally {
        setLoading(false);
    }
}

form.addEventListener("submit", handleSubmit);
