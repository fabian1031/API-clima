import { defineConfig } from "vite";

export default defineConfig({
    // Directorio raíz del proyecto
    root: ".",

    // Servidor de desarrollo
    server: {
        port: 3000,
        open: true
    },

    // Configuración de build
    build: {
        outDir: "dist",
        emptyOutDir: true
    }
});
