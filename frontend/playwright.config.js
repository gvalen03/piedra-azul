import { defineConfig, devices } from "@playwright/test";

// Pruebas de punta a punta (guía 9): sistema real encendido —PostgreSQL, API Fastify y
// frontend compilado—. El único reemplazo es el proveedor de identidad: Keycloak se
// sustituye por el IdP de prueba del repositorio, que emite tokens RS256 con la misma forma.
// Antes de ejecutar: base de datos de pruebas lista (backend/scripts/preparar-bd-pruebas.sh).
const API = "http://localhost:3000/api";
const IDP = "http://localhost:8081";
const entornoApi = {
  ...process.env,
  PORT: "3000",
  AUTH_PROVIDER: "keycloak",
  KEYCLOAK_ISSUER: `${IDP}/realms/piedra-azul`,
  KEYCLOAK_AUDIENCE: "piedra-azul-api",
  KEYCLOAK_CLIENT_ID: "piedra-azul-api"
};
const entornoFront = { ...process.env, VITE_API_URL: API, VITE_AUTH_PROVIDER: "keycloak", VITE_KEYCLOAK_URL: IDP };

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: "http://localhost:4173", trace: "retain-on-failure", screenshot: "only-on-failure", locale: "es-CO", timezoneId: "America/Bogota" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    { command: "node test-support/idp-prueba.js", cwd: "../backend", url: `${IDP}/realms/piedra-azul/protocol/openid-connect/certs`, reuseExistingServer: true, env: entornoApi },
    { command: "node src/server.js", cwd: "../backend", url: "http://localhost:3000/health", reuseExistingServer: true, env: entornoApi },
    { command: "npm run build && npx vite preview --port 4173 --strictPort", url: "http://localhost:4173", reuseExistingServer: true, timeout: 120_000, env: entornoFront }
  ]
});
