import { expect, test } from "@playwright/test";
import { crearCita, entrar, llamar, primerHorarioLibre } from "./apoyo.js";

// Cada ejecución usa textos únicos para no confundirse con datos de ejecuciones anteriores.
const corrida = Date.now().toString(36);

// F1: reservar una cita · F2: cancelar respetando el plazo (CR-01) · F3: agenda del médico.

test("E2E-01 el paciente reserva una cita y la ve en «Mis citas»", async ({ page, request }) => {
  const { fecha, hora } = await primerHorarioLibre(request, 5);
  await entrar(page, request, "paciente");

  await page.getByRole("button", { name: "Reservar cita" }).first().click();
  await page.getByLabel("Buscar profesional").fill("Laura");
  await page.getByRole("button", { name: /Laura/ }).first().click();
  await page.locator("#reserva-fecha").fill(fecha);
  await page.getByRole("button", { name: "Consultar horarios" }).click();
  await page.getByLabel("Horario disponible").selectOption(hora);
  await page.getByLabel(/Motivo de consulta/).fill(`Control E2E-01 ${corrida}`);
  await page.getByRole("button", { name: "Reservar cita" }).last().click();

  await expect(page.getByText("Tu cita fue reservada")).toBeVisible();
  const tarjeta = page.locator(".paciente-cita", { hasText: `Control E2E-01 ${corrida}` });
  await expect(tarjeta).toContainText(hora);
  await expect(tarjeta).toContainText("Programada");
});

test("E2E-02 el paciente cancela con motivo y la cancelación sobrevive a recargar la página", async ({ page, request }) => {
  const perfil = await entrar(page, request, "paciente");
  const cita = await crearCita(request, perfil.pacienteId, await primerHorarioLibre(request, 4), `Cancelar E2E-02 ${corrida}`);
  await page.getByRole("button", { name: "Actualizar citas" }).click();

  const tarjeta = page.locator(".paciente-cita", { hasText: `Cancelar E2E-02 ${corrida}` });
  await tarjeta.getByRole("button", { name: "Cancelar cita" }).click();
  await tarjeta.getByLabel("Motivo de la cancelación").selectOption("SALUD");
  await tarjeta.getByRole("button", { name: "Sí, cancelar cita" }).click();
  await expect(page.getByText(/cancelad/i).first()).toBeVisible();

  await page.reload();
  await page.getByLabel("Ver citas").selectOption("CANCELADA");
  await expect(page.locator(".paciente-cita", { hasText: `Cancelar E2E-02 ${corrida}` })).toContainText("Cancelada");
  const guardada = [(await llamar(request, "paciente", "GET", "/citas/mis-citas")).datos].flat().flatMap(d => d.citas ?? d).find(c => c.id === cita.id);
  expect(guardada).toMatchObject({ estado: "CANCELADA", motivo_cancelacion: "SALUD" });
});

test("E2E-03 una cita dentro del plazo mínimo no se puede cancelar (regla CR-01, plazo configurable)", async ({ page, request }) => {
  // El administrador sube el plazo a 720 h (30 días): una cita a 5 días queda dentro del plazo.
  expect((await llamar(request, "admin", "PUT", "/configuracion/cancelacion", { plazoMinimoHoras: 720 })).status).toBe(200);
  try {
    const perfil = await entrar(page, request, "paciente");
    await crearCita(request, perfil.pacienteId, await primerHorarioLibre(request, 5), `Plazo E2E-03 ${corrida}`);
    await page.getByRole("button", { name: "Actualizar citas" }).click();

    const tarjeta = page.locator(".paciente-cita", { hasText: `Plazo E2E-03 ${corrida}` });
    await tarjeta.getByRole("button", { name: "Cancelar cita" }).click();
    await expect(tarjeta.getByRole("alert").first()).toContainText("faltan menos de 720 horas");
    await expect(tarjeta.getByRole("button", { name: "Sí, cancelar cita" })).toBeDisabled();
  } finally {
    await llamar(request, "admin", "PUT", "/configuracion/cancelacion", { plazoMinimoHoras: 48 });
  }
});

test("E2E-04 el médico ve la cita en su agenda del día y exporta el CSV", async ({ page, request }) => {
  const horario = await primerHorarioLibre(request, 6);
  await crearCita(request, 1, horario, `Agenda E2E-04 ${corrida}`);
  await entrar(page, request, "medico");

  await page.locator("#agenda-fecha").fill(horario.fecha);
  const tarjeta = page.locator(".medico-appointment", { hasText: horario.hora });
  await expect(tarjeta).toBeVisible();
  await tarjeta.click();
  await expect(page.locator(".medico-detail")).toContainText(`Agenda E2E-04 ${corrida}`);

  const descarga = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar CSV" }).click();
  const archivo = await descarga;
  expect(archivo.suggestedFilename()).toContain(horario.fecha);
  const contenido = await (await archivo.createReadStream()).toArray();
  expect(Buffer.concat(contenido).toString("utf8")).toContain("Tipo de documento");
});
