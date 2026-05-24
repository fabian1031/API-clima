# Weather Pro — API Clima

Aplicación web meteorológica en **JavaScript vanilla** que permite consultar el clima actual y el pronóstico de los próximos **5 días** de cualquier ciudad del mundo en tiempo real. Construida con arquitectura modular, sin dependencias de runtime y consumiendo las APIs gratuitas de [Open-Meteo](https://open-meteo.com/).

---

## Tabla de contenidos

- [Vista general](#vista-general)
- [Características](#características)
- [Tecnologías](#tecnologías)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Instalación y uso](#instalación-y-uso)
- [Cómo funciona](#cómo-funciona)
- [API Reference](#api-reference)
- [Caché y rendimiento](#caché-y-rendimiento)
- [Manejo de errores](#manejo-de-errores)
- [Tests](#tests)
- [Decisiones de diseño](#decisiones-de-diseño)

---

## Vista general

Weather Pro resuelve en dos pasos el clima de cualquier ciudad:

1. **Geocodificación** — convierte el nombre de la ciudad en coordenadas geográficas.
2. **Pronóstico** — obtiene el clima actual y el pronóstico de los próximos 5 días en paralelo.

Ambas consultas implementan una estrategia **Cache Aside con TTL de 1 hora** sobre `localStorage`, eliminando peticiones de red redundantes entre búsquedas. Todo el procesamiento ocurre en el navegador: no hay backend, no hay API key, no hay costo.

---

## Características

- Búsqueda de clima por nombre de ciudad (cualquier idioma)
- **Clima actual**: temperatura, sensación térmica, humedad, viento, precipitación y descripción del estado del cielo
- **Pronóstico 5 días**: temperatura máxima, mínima, emoji del estado y descripción por día
- Indicador día / noche
- Dirección del viento expresada en puntos cardinales
- Descripciones de clima en **español** para los 27 códigos estándar de Open-Meteo
- **Caché persistente en `localStorage`** con expiración de 1 hora (patrón Cache Aside)
- **Caché en memoria** para coordenadas geográficas (sesión de navegador)
- Carga paralela del clima actual y pronóstico (`Promise.all`)
- Manejo robusto de errores con mensajes amigables al usuario
- Timeout automático de red a los 5 segundos
- Protección contra XSS (sin uso de `innerHTML`)
- Diseño responsivo adaptado a móvil (720 px y 480 px)
- Spinner y estado de carga durante la petición

---

## Tecnologías

| Capa | Tecnología |
|---|---|
| Lenguaje | JavaScript ES2022 (módulos nativos) |
| Markup | HTML5 semántico |
| Estilos | CSS3 — Custom Properties, Grid, Glassmorphism |
| APIs externas | Open-Meteo Geocoding API · Open-Meteo Forecast API |
| Caché | `localStorage` (persistente) + `Map` en memoria (sesión) |
| Testing | [Vitest](https://vitest.dev/) v4 |
| Gestor de paquetes | npm |

> No se utilizan frameworks de UI ni librerías de runtime. El único paquete instalado es Vitest (dependencia de desarrollo).

---

## Estructura del proyecto

```
api-clima/
├── css/
│   └── styles.css                   # Variables de diseño, layout, componentes y estilos del pronóstico
├── js/
│   ├── app.js                       # Controlador de UI: eventos, renderizado, estado de carga
│   ├── cacheService.js              # Módulo de caché: saveToCache, getFromCache (Cache Aside + TTL)
│   └── weatherService.js            # Servicio de datos: llamadas a API, normalización, errores
├── test/
│   ├── cacheService.test.js         # Tests unitarios del módulo de caché (6 casos)
│   ├── getDailyForecast.test.js     # Tests de getDailyForecast y getForecastByCity (9 casos)
│   ├── getWeather.test.js           # Tests de orquestación con Cache Aside (4 casos)
│   └── weatherService.test.js       # Tests unitarios del servicio de clima (6 casos)
├── index.html                       # Punto de entrada: clima actual + sección de pronóstico 5 días
├── package.json                     # Configuración del proyecto y scripts npm
├── package-lock.json                # Árbol de dependencias fijo
└── readme.md                        # Este archivo
```

### Responsabilidades por capa

```
index.html
    └── js/app.js                 ← Capa de UI (DOM, eventos, renderizado)
            │
            ├── getWeather()      ← Clima actual con Cache Aside
            └── getForecastByCity() ← Pronóstico 5 días con Cache Aside
                    │
                    └── js/weatherService.js    ← Capa de datos (fetch, validación, normalización)
                            │
                            ├── getCityCoordinates()  ← GEO_CACHE (Map en memoria)
                            ├── getCurrentWeather()   ← Open-Meteo Forecast API (current)
                            └── getDailyForecast()    ← Open-Meteo Forecast API (daily)
                                    │
                                    └── js/cacheService.js  ← localStorage con TTL
```

---

## Instalación y uso

### Requisitos previos

- [Node.js](https://nodejs.org/) v18 o superior (solo necesario para ejecutar los tests)
- Navegador moderno con soporte para ES Modules (Chrome 80+, Firefox 75+, Safari 14+)

### Pasos

```bash
# 1. Clona el repositorio
git clone https://github.com/tu-usuario/api-clima.git
cd api-clima

# 2. Instala las dependencias de desarrollo
npm install

# 3. Abre la aplicación en el navegador
#    Opción A — extensión Live Server de VS Code (recomendado)
#    Opción B — servidor HTTP simple con Node
npx serve .

# 4. Navega a http://localhost:3000 (o el puerto que indique tu servidor)
```

> **Importante:** la aplicación usa ES Modules (`type="module"`), por lo que debe servirse desde un servidor HTTP local. Abrir `index.html` directamente desde el sistema de archivos (`file://`) causará errores CORS.

---

## Cómo funciona

### Flujo de una búsqueda

```
Usuario escribe ciudad → handleSubmit()
        │
        └── Promise.all ──────────────────────────────────────────────────┐
               │                                                           │
        getWeather(city)                              getForecastByCity(city, 5)
               │                                                           │
        getFromCache() → miss?                  getFromCache() → miss?
               │                                           │
        getWeatherByCity()                  getCityCoordinates()  ← GEO_CACHE warm
               │                                           │
        getCityCoordinates()            getDailyForecast(lat, lon, 5)
        getCurrentWeather()                  └── API: daily=max,min,code
               │                                           │
        saveToCache(weather)                saveToCache(forecast)
               │                                           │
        renderWeather(data)               renderForecast(days)
```

### Caché en dos niveles

| Nivel | Tipo | Clave | TTL | Qué almacena |
|---|---|---|---|---|
| Memoria | `Map` (GEO_CACHE) | ciudad normalizada | Sesión del navegador | Coordenadas lat/lon |
| Persistente | `localStorage` | `weather_v1_{ciudad}` | 1 hora | Datos del clima actual |
| Persistente | `localStorage` | `weather_v1_forecast_{ciudad}_5d` | 1 hora | Pronóstico 5 días |

### Timeout de red

Cada petición fetch está envuelta en un `AbortController`. Si la respuesta tarda más de **5 000 ms**, la señal aborta la petición y se lanza un error `504`.

### Parámetros optimizados de la API

```
forecast_days=1   → Open-Meteo solo computa 1 día para el clima actual
forecast_days=5   → 5 días para el pronóstico
timezone=UTC      → Evita la detección automática de zona horaria en el servidor
```

---

## API Reference

### `getWeather(city)` — Clima actual

Función principal con Cache Aside. Consulta clima actual de una ciudad.

```js
import { getWeather } from "./js/weatherService.js";
const resultado = await getWeather("Medellín");
```

**Retorna** `Promise<Object>`

```js
{
  city: {
    name:    "Medellín",
    country: "Colombia",
    admin1:  "Antioquia"
  },
  weather: {
    temperature_2m:        22.5,
    apparent_temperature:  21.8,
    relative_humidity_2m:  68,
    wind_speed_10m:        14.2,
    wind_direction_10m:    180,
    precipitation:         0.0,
    weather_code:          2,
    is_day:                1,
    weather_description:   "Parcialmente nublado"
  }
}
```

---

### `getForecastByCity(city, days)` — Pronóstico diario

Orquesta geocodificación + pronóstico diario con Cache Aside.

```js
import { getForecastByCity } from "./js/weatherService.js";
const forecast = await getForecastByCity("Medellín", 5);
```

**Parámetros**

| Nombre | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `city` | `string` | — | Nombre de la ciudad |
| `days` | `number` | `5` | Días a consultar (1–16) |

**Retorna** `Promise<Array>` — un objeto por día:

```js
[
  {
    date:        "2026-05-22",
    dayLabel:    "Hoy",           // "Hoy" para el primer día, "lun.", "mar."... para el resto
    max:         26.3,            // temperatura máxima en °C
    min:         17.8,            // temperatura mínima en °C
    weatherCode: 0,
    description: "Cielo despejado",
    emoji:       "☀️"
  },
  // ...4 objetos más
]
```

---

### `getDailyForecast(lat, lon, days)` *(exportada)*

Llama directamente a la API de pronóstico con parámetros `daily` y empareja los arrays paralelos en objetos por día.

### `getCityCoordinates(city)` *(exportada)*

Consulta la API de geocodificación. Usa `GEO_CACHE` (Map en memoria) para evitar llamadas repetidas.

### `getCurrentWeather(lat, lon)` *(exportada)*

Consulta el clima actual para unas coordenadas dadas.

### `clearGeoCache()` *(exportada)*

Vacía el caché en memoria de coordenadas. Usada principalmente en tests para garantizar aislamiento.

---

### `saveToCache(key, data)` / `getFromCache(key)` *(cacheService.js)*

```js
import { saveToCache, getFromCache, CACHE_TTL_MS } from "./js/cacheService.js";

saveToCache("bogotá", { temperature: 22 });     // guarda con timestamp
getFromCache("bogotá");                          // retorna datos o null si expiró
```

---

## Caché y rendimiento

### Patrón Cache Aside

```
getFromCache(key)
    │
    ├── datos frescos (< 1h) ──► retorna inmediatamente (0 peticiones de red)
    │
    └── null (expirado / inexistente)
            │
            └── llamada a la API
                    │
                    └── saveToCache(key, data) ──► siguiente consulta → caché
```

### Manejo de fallos del almacenamiento

| Escenario | Comportamiento |
|---|---|
| `localStorage` lleno (`QuotaExceededError`) | `saveToCache` registra advertencia en consola; los datos se retornan igualmente desde la API |
| JSON corrupto en `localStorage` | `getFromCache` elimina la entrada y trata como cache miss |
| `localStorage` no disponible (modo privado, SSR) | Fallo silencioso; la app funciona sin caché |

---

## Manejo de errores

Todos los errores del servicio siguen la estructura `{ status: number, message: string }`.

| Código | Constante | Causa |
|---|---|---|
| `400` | `INVALID_INPUT` | La ciudad está vacía o solo contiene espacios |
| `404` | `CITY_NOT_FOUND` | La API de geocodificación no encontró resultados |
| `502` | `API_ERROR` | La API respondió con un error HTTP o sin bloque `daily`/`current` |
| `503` | `NETWORK_ERROR` | Sin conexión a internet o fallo de red |
| `504` | `TIMEOUT_ERROR` | La petición superó los 5 000 ms |
| `500` | `UNKNOWN_ERROR` | Cualquier otro error no clasificado |

**Ejemplo de captura:**

```js
try {
  const forecast = await getForecastByCity("XYZ");
} catch (error) {
  console.error(`[${error.status}] ${error.message}`);
  // → [404] No se encontró una ciudad con ese nombre.
}
```

---

## Tests

```bash
npm test
```

**Resultado:** `4 archivos · 25 tests · todos en verde`

### Distribución por archivo

| Archivo | Casos | Qué cubre |
|---|---|---|
| `weatherService.test.js` | 6 | Ciudad válida, ciudad no encontrada, entrada vacía, HTTP 500, timeout, bloque current vacío |
| `cacheService.test.js` | 6 | `saveToCache` con timestamp, storage lleno, `getFromCache` fresco, sin entrada, expirado, JSON corrupto |
| `getWeather.test.js` | 4 | Cache miss → llama API, cache hit → sin fetch, caché expirado → llama API, API falla → propaga error |
| `getDailyForecast.test.js` | 9 | Estructura del array, etiquetas de día, mapeo emoji/descripción, `daily` vacío, HTTP 500, cache hit, cache key por `days`, ciudad vacía, ciudad no encontrada |

### Estrategia de mocks

```js
// Fetch: vi.fn() para simular respuestas de la API sin red real
global.fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({...}) });

// localStorage: mock funcional con Map interno (Node no incluye browser APIs)
vi.stubGlobal("localStorage", createLocalStorageMock());

// GEO_CACHE: clearGeoCache() en beforeEach para aislamiento entre tests
```

---

## Decisiones de diseño

**`Promise.all` para carga paralela** — Clima actual y pronóstico son consultas independientes. Ejecutarlas en paralelo reduce el tiempo de espera total de ~2× (secuencial) a ~1× (paralelo), mejorando la percepción de velocidad del usuario.

**Dos niveles de caché** — El `GEO_CACHE` en memoria es suficiente para coordenadas dentro de la misma sesión (no necesitan persistir entre recargas). El `localStorage` persiste clima y pronóstico entre sesiones, reduciendo el consumo de datos en consultas recurrentes.

**Prefijo `weather_v1_` en `localStorage`** — Aísla las claves de esta app y permite invalidar todo el caché cambiando el número de versión si cambia la estructura de datos, sin afectar otras entradas del almacenamiento.

**Claves de caché distintas por `days`** — `forecast_bogotá_5d` y `forecast_bogotá_3d` son entradas independientes, evitando que una consulta de 5 días sobreescriba los datos de una de 3.

**Limpieza lazy de entradas expiradas** — `getFromCache` borra la entrada al leerla si expiró, sin necesidad de un proceso de limpieza externo (cron/worker), manteniendo el código simple.

**`T12:00:00Z` en `new Date(dateStr)`** — Open-Meteo devuelve fechas como `"2026-05-22"`. Sin la hora explícita, `new Date` las interpreta como UTC midnight, que en zonas con offset negativo (ej. América) se convierte al día anterior. Agregar `T12:00:00Z` (mediodía UTC) elimina este edge case.

**Sin frameworks** — La aplicación es lo suficientemente pequeña para no justificar la carga de un framework. Vanilla JS con módulos nativos mantiene el bundle en cero bytes.
# API-clima
