import { defineConfig, loadEnv } from "vite";
import solidPlugin from "vite-plugin-solid";

// Política de seguridad de contenido (hallazgos OWASP ZAP 10038/10020/10021).
// GitHub Pages no permite cabeceras HTTP propias: la CSP se inyecta como <meta>
// en el build; vite preview/dev envían además las cabeceras completas.
function politica(env, enDesarrollo = false) {
  const origen = url => { try { return new URL(url).origin; } catch { return ""; } };
  const conexiones = ["'self'", origen(env.VITE_API_URL), origen(env.VITE_KEYCLOAK_URL)].filter(Boolean);
  return [
    "default-src 'self'", "script-src 'self'", `style-src 'self'${enDesarrollo ? " 'unsafe-inline'" : ""}`, "img-src 'self' data:",
    `connect-src ${[...new Set(conexiones)].join(" ")}`, "frame-src 'self' " + (origen(env.VITE_KEYCLOAK_URL) || ""),
    "object-src 'none'", "base-uri 'self'", "form-action 'self' " + (origen(env.VITE_KEYCLOAK_URL) || "")
  ].map(d => d.trim()).join("; ");
}

export default defineConfig(({ command, mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), "VITE_"), ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith("VITE_"))) };
  // Vite inserta etiquetas <style> durante `npm run dev`; la excepción no llega al build de producción.
  const csp = politica(env, command === "serve");
  const cabeceras = {
    "Content-Security-Policy": `${csp}; frame-ancestors 'none'`,
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
  };
  return {
    plugins: [solidPlugin(), {
      name: "piedra-azul-csp",
      transformIndexHtml: { order: "pre", handler: html => html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`) }
    }],
    preview: { headers: cabeceras, cors: false }
  };
});
