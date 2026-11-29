// Endurecimiento transversal de la API (hallazgos OWASP ZAP, RNF2).
import helmet from "@fastify/helmet";
import cors from "@fastify/cors";

export const MAX_ID = Number.MAX_SAFE_INTEGER;
const ORIGENES_POR_DEFECTO = ["http://localhost:5173", "http://localhost:4173", "https://gvalen03.github.io"];

export function origenesPermitidos(env = process.env) {
  return (env.CORS_ORIGINS ? env.CORS_ORIGINS.split(",") : ORIGENES_POR_DEFECTO).map(o => o.trim()).filter(Boolean);
}

// A03 / CWE-190: todo entero declarado en un esquema queda acotado a un rango
// seguro, para que valores enormes se rechacen con 400 antes de llegar a SQL.
export function acotarEnteros(schema) {
  if (!schema || typeof schema !== "object") return;
  const tipos = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (tipos.includes("integer")) {
    if (schema.maximum === undefined) schema.maximum = MAX_ID;
    if (schema.minimum === undefined) schema.minimum = -MAX_ID;
  }
  for (const valor of Object.values(schema)) {
    if (valor && typeof valor === "object") acotarEnteros(valor);
  }
}

export async function registrarEndurecimiento(app, env = process.env) {
  app.addHook("onRoute", ruta => {
    for (const parte of ["params", "querystring", "body"]) acotarEnteros(ruta.schema?.[parte]);
  });

  // A05: cabeceras de seguridad (CSP, anti-clickjacking, nosniff, CORP/COOP).
  await app.register(helmet, {
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: "same-origin" }
  });
  app.addHook("onSend", async (_request, reply) => {
    reply.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  });

  // A01 / CWE-942: CORS solo para orígenes conocidos (antes reflejaba cualquier origen).
  const permitidos = new Set(origenesPermitidos(env));
  await app.register(cors, {
    origin: (origen, cb) => cb(null, !origen || permitidos.has(origen)),
    exposedHeaders: ["Content-Disposition"]
  });

  // A05: los errores internos no exponen mensajes de PostgreSQL al cliente.
  app.setErrorHandler((error, request, reply) => {
    if (error.validation) return reply.code(400).send({ error: "Solicitud inválida", detalle: error.message });
    if (["22003", "22P02"].includes(error.code)) return reply.code(400).send({ error: "Parámetro fuera de rango o con formato inválido" });
    const status = error.statusCode && error.statusCode < 500 ? error.statusCode : 500;
    if (status >= 500) request.log.error(error);
    return reply.code(status).send({ error: status >= 500 ? "Error interno del servidor" : error.message });
  });
}
