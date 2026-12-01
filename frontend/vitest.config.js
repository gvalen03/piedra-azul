import { defineConfig } from "vitest/config";
import solidPlugin from "vite-plugin-solid";

// Pruebas unitarias del frontend (equivalente a Vitest + HttpTestingController de la guía 8).
// El servidor simulado es MSW (Mock Service Worker) en modo Node.
export default defineConfig({
  plugins: [solidPlugin()],
  resolve: { conditions: ["development", "browser"] },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["src/**/*.spec.{js,jsx}"],
    setupFiles: ["./src/test/setup.js"],
    env: { VITE_API_URL: "http://api.prueba/api", VITE_AUTH_PROVIDER: "local" },
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      // Alcance: servicios de la API y componentes de las funcionalidades críticas.
      // Las páginas completas (pages/) se cubren con las pruebas de punta a punta.
      include: [
        "src/services/api.js", "src/services/api-json.js", "src/services/estados-cita.js",
        "src/components/reportes/reporte-citas.js",
        "src/components/admin/PoliticaCancelacionAdmin.jsx",
        "src/components/historial/HistorialClinico.jsx"
      ],
      thresholds: { lines: 80, functions: 80, branches: 70, statements: 80 }
    }
  }
});
