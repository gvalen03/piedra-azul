import { expect } from "@playwright/test";

// Apoyos de las pruebas de punta a punta: cada prueba prepara sus propios datos por la API real.
export const API = "http://localhost:3000/api";
const IDP = "http://localhost:8081";
export const USUARIOS = {
  paciente: { sub: "kc-paciente1", rol: "PACIENTE", ruta: "/paciente" },
  medico: { sub: "kc-medico1", rol: "MEDICO_TERAPISTA", ruta: "/profesional" },
  agendador: { sub: "kc-agendador1", rol: "AGENDADOR", ruta: "/citas" },
  admin: { sub: "kc-admin1", rol: "ADMINISTRADOR", ruta: "/admin" }
};

export async function token(request, quien) {
  const { sub, rol } = USUARIOS[quien];
  const r = await request.get(`${IDP}/test/token?sub=${sub}&rol=${rol}`);
  return (await r.json()).access_token;
}

export async function llamar(request, quien, metodo, ruta, data) {
  const r = await request.fetch(`${API}${ruta}`, {
    method: metodo, data, headers: { Authorization: `Bearer ${await token(request, quien)}` }
  });
  return { status: r.status(), datos: await r.json().catch(() => null) };
}

// Equivale al estado que deja Keycloak tras iniciar sesión: token y perfil en localStorage.
export async function entrar(page, request, quien) {
  const t = await token(request, quien);
  const perfil = (await llamar(request, quien, "GET", "/auth/session")).datos;
  const usuario = { usuarioId: perfil.usuarioId, nombre: perfil.nombre, rol: perfil.rol, pacienteId: perfil.pacienteId, profesionalId: perfil.profesionalId };
  await page.addInitScript(([tk, u]) => {
    localStorage.setItem("token", tk);
    localStorage.setItem("usuario", JSON.stringify(u));
  }, [t, usuario]);
  await page.goto(USUARIOS[quien].ruta);
  await expect(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  return perfil;
}

const fechaMas = dias => {
  const d = new Date(Date.now() - 5 * 3_600_000);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

// Primera fecha (desde "desde" días) en la que el profesional 1 tiene horarios libres.
export async function primerHorarioLibre(request, desde, hasta = desde + 30) {
  for (let dias = desde; dias <= hasta; dias++) {
    const fecha = fechaMas(dias);
    const franjas = await (await request.get(`${API}/disponibilidad/franjas?profesionalId=1&fecha=${fecha}`)).json();
    if (franjas.length) return { fecha, hora: franjas.at(-1).horaInicio, franjas };
  }
  throw new Error("El profesional 1 no tiene horarios libres en el rango consultado");
}

// La cita la crea el agendador por la API (datos propios de la prueba).
export async function crearCita(request, pacienteId, { fecha, hora }, motivo = "Prueba E2E") {
  const r = await llamar(request, "agendador", "POST", "/citas", { pacienteId, profesionalId: 1, fecha, horaInicio: hora, motivo });
  expect(r.status, JSON.stringify(r.datos)).toBe(201);
  return r.datos;
}

// Las listas están paginadas: espera a que carguen y avanza hasta encontrar el elemento.
export async function buscarEnPaginas(page, selector, texto, paginacion) {
  await page.waitForLoadState("networkidle");
  const elemento = page.locator(selector, { hasText: texto });
  const nav = page.getByRole("navigation", { name: paginacion });
  for (let intento = 0; intento < 40; intento++) {
    if (await elemento.count()) return elemento;
    const siguiente = nav.getByRole("button", { name: "Siguiente" });
    if (!(await siguiente.count()) || await siguiente.isDisabled()) break;
    await siguiente.click();
  }
  return elemento;
}

export const tarjetaCita = (page, texto) => buscarEnPaginas(page, ".paciente-cita", texto, "Paginación de citas");
