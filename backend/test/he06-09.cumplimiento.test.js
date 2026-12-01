import test from "node:test";
import assert from "node:assert/strict";
import { traducirCruceDeHorario } from "../src/modules/citas/infrastructure/cita.repository.js";
import { CitaService } from "../src/modules/citas/application/cita.service.js";
import { HistorialService } from "../src/modules/historial/application/historial.service.js";

test("HE-06 HU-03: el cruce de citas del paciente se informa como conflicto de horarios", () => {
  const paciente = traducirCruceDeHorario(Object.assign(new Error("conflicting key"), { code: "23P01", constraint: "ex_cita_paciente_solapamiento" }));
  assert.equal(paciente.statusCode, 409);
  assert.match(paciente.message, /Conflicto de horarios/);
  const profesional = traducirCruceDeHorario(Object.assign(new Error("conflicting key"), { code: "23P01", constraint: "ex_cita_profesional_solapamiento" }));
  assert.match(profesional.message, /ya no está disponible/);
  const otro = new Error("otro");
  assert.equal(traducirCruceDeHorario(otro), otro);
});

function servicio(cita, actual = { id: 7, estado: "PROGRAMADA", paciente_id: 4 }) {
  const llamadas = [];
  const eventos = [];
  const service = new CitaService({
    citaRepository: {
      cancelarPorAgendador: async (...args) => { llamadas.push(args); return cita; },
      buscarPorId: async () => actual
    },
    eventBus: { emit: (nombre, datos) => eventos.push([nombre, datos]) },
    configuracionService: { obtenerPlazoCancelacionHoras: async () => 48 }
  });
  return { service, llamadas, eventos };
}

test("HE-06 HU-04: el agendador cancela con motivo y plazo vigente", async () => {
  const { service, llamadas, eventos } = servicio({ id: 7, estado: "CANCELADA" });
  await service.cancelar(7, "agendador-1", { motivo: "SALUD" });
  assert.deepEqual(llamadas[0], [7, { motivo: "SALUD", justificacion: "Salud", plazoHoras: 48 }, "agendador-1"]);
  assert.equal(eventos[0][0], "cita.cancelada");
});

test("HE-06 HU-04: sin motivo no se cancela", async () => {
  const { service, llamadas } = servicio({ id: 7 });
  await assert.rejects(service.cancelar(7, "agendador-1", {}), { statusCode: 400 });
  assert.equal(llamadas.length, 0);
});

test("HE-06 HU-04: fuera de plazo o ya cancelada se rechaza con 409", async () => {
  await assert.rejects(servicio(null).service.cancelar(7, "a", { motivo: "VIAJE" }), { statusCode: 409, message: /48 horas/ });
  await assert.rejects(servicio(null, { id: 7, estado: "CANCELADA" }).service.cancelar(7, "a", { motivo: "VIAJE" }), { statusCode: 409, message: /no está programada/ });
  await assert.rejects(servicio(null, null).service.cancelar(7, "a", { motivo: "VIAJE" }), { statusCode: 404 });
});

test("HE-08 HU-01: el servicio guarda los antecedentes cuando se envían", async () => {
  const service = new HistorialService({ historialRepository: { registrarAtencion: async (_c, _p, d) => d } });
  const datos = await service.registrarControl(3, 7, { motivoConsulta: "Control", observaciones: "Bien", antecedentes: "  Hipertensión  " });
  assert.equal(datos.antecedentes, "Hipertensión");
  const sin = await service.registrarControl(3, 7, { motivoConsulta: "Control", observaciones: "Bien" });
  assert.equal(sin.antecedentes, null);
});
