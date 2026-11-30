import pg from "pg";

const { Pool } = pg;

// Con DATABASE_URL (cadena de Neon u otro proveedor) se usa esa conexión con TLS;
// sin ella se usan las variables DB_* del entorno local. El backend es un servidor
// Node de larga duración, así que usa el driver pg con pool por TCP.
const conexion = process.env.DATABASE_URL
  ? { connectionString: process.env.DATABASE_URL, ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL) ? undefined : { rejectUnauthorized: true } }
  : null;

export const db = new Pool(conexion ? { ...conexion, max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000 } : {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  // Proveedores administrados (p. ej. Neon) exigen TLS: DB_SSL=true.
  ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: true } : undefined,

  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

db.on("error", (error) => {
  console.error("Error inesperado en PostgreSQL:", error);
});