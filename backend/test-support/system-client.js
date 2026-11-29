// Cliente HTTP de caja negra para pruebas de sistema y aceptación.
import pg from "pg";

export const enabled = process.env.RUN_SYSTEM_TESTS === "1";
export const BASE = process.env.SYSTEM_BASE_URL || "http://localhost:3000";
const IDP = process.env.TEST_IDP_URL || "http://localhost:8081";

export const USUARIOS = {
  paciente: { sub: "kc-paciente1", rol: "PACIENTE" },
  paciente2: { sub: "kc-paciente2", rol: "PACIENTE" },
  agendador: { sub: "kc-agendador1", rol: "AGENDADOR" },
  medico: { sub: "kc-medico1", rol: "MEDICO_TERAPISTA" },
  admin: { sub: "kc-admin1", rol: "ADMINISTRADOR" }
};

export async function token(usuario) {
  const { sub, rol } = USUARIOS[usuario];
  const r = await fetch(`${IDP}/test/token?sub=${sub}&rol=${rol}`);
  return (await r.json()).access_token;
}

export async function api(metodo, ruta, { como, body } = {}) {
  const headers = {};
  if (como) headers.authorization = `Bearer ${await token(como)}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const r = await fetch(`${BASE}${ruta}`, { method: metodo, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const texto = await r.text();
  let datos; try { datos = JSON.parse(texto); } catch { datos = texto; }
  return { status: r.status, headers: r.headers, datos };
}

export function db() {
  return new pg.Pool({ host: process.env.DB_HOST || "localhost", port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || "postgres", password: process.env.DB_PASSWORD || "", database: process.env.DB_NAME || "piedra_azul_test" });
}

export function fechaMas(dias) {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
  const [a, m, d] = hoy.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

// Próxima fecha (>= minDias) que cae en el día de la semana indicado (0=domingo).
export function proximoDia(diaSemana, minDias = 3) {
  for (let i = minDias; i < minDias + 7; i++) {
    const f = fechaMas(i);
    if (new Date(`${f}T12:00:00Z`).getUTCDay() === diaSemana) return f;
  }
}
