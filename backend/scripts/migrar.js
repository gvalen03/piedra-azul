// Migraciones multiplataforma (Windows, Linux, CI) — KAN-60.
// Uso: node scripts/migrar.js [--con-datos]
// Toma DATABASE_URL del entorno, de backend/.env o del .env.local de la raíz (lo crea `neon deploy`).
// Las migraciones 010 y 011 solo aplican a bases heredadas con la tabla "medicos".
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";

const raiz = path.dirname(fileURLToPath(import.meta.url));
const backend = path.join(raiz, "..");
dotenv.config({ path: path.join(backend, ".env"), quiet: true });
dotenv.config({ path: path.join(backend, "..", ".env.local"), quiet: true });
dotenv.config({ path: path.join(backend, "..", ".env"), quiet: true });

// Las migraciones (DDL) usan la conexión directa de Neon si existe; la API usa la agrupada.
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) { console.error("Falta DATABASE_URL"); process.exit(1); }
const client = new pg.Client({ connectionString: url, ssl: url.includes("localhost") ? undefined : { rejectUnauthorized: true } });
const ejecutar = async carpeta => {
  const dir = path.join(backend, "src/shared/db", carpeta);
  for (const f of readdirSync(dir).filter(f => f.endsWith(".sql")).sort()) {
    if (/^01[01]_/.test(f)) continue;
    process.stdout.write(`${carpeta}/${f} ... `);
    await client.query(readFileSync(path.join(dir, f), "utf8"));
    console.log("ok");
  }
};
await client.connect();
try {
  await ejecutar("migrations");
  if (process.argv.includes("--con-datos")) await ejecutar("seeds");
  const { rows } = await client.query("SELECT current_database() AS db, version() AS v");
  console.log(`Base de datos lista: ${rows[0].db} — ${rows[0].v.split(",")[0]}`);
} finally { await client.end(); }
