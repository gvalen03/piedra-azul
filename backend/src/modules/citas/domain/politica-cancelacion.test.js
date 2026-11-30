import test from "node:test";
import assert from "node:assert/strict";
import {
  cumplePlazo,
  horasHastaCita,
  mensajePlazo,
  motivosDisponibles,
  normalizarSolicitudCancelacion,
  plazoDesdeParametro,
  validarPlazo,
  PLAZO_POR_DEFECTO_HORAS
} from "./politica-cancelacion.js";

const ahora = new Date("2026-12-01T10:00:00-05:00");

test("CR-01: el plazo por defecto es de 48 horas", () => {
  assert.equal(PLAZO_POR_DEFECTO_HORAS, 48);
  assert.equal(plazoDesdeParametro(undefined), 48);
  assert.equal(plazoDesdeParametro("no-es-numero"), 48);
});

test("CR-01: valida el plazo configurado", () => {
  for (const valido of [0, 1, 24, 48, 72, 720, "36"]) assert.equal(validarPlazo(valido), Number(valido));
  for (const invalido of [-1, 1.5, 721, "abc", null, ""]) {
    assert.throws(() => validarPlazo(invalido), { statusCode: 400 });
  }
});

test("CR-01: cumplePlazo respeta distintos plazos y el límite exacto", () => {
  // Cita el 3 de diciembre a las 10:00 → faltan exactamente 48 horas.
  assert.equal(horasHastaCita("2026-12-03", "10:00:00", ahora), 48);
  const casos = [
    { plazo: 24, esperado: true },
    { plazo: 48, esperado: true }, // el límite exacto se permite
    { plazo: 49, esperado: false },
    { plazo: 72, esperado: false },
    { plazo: 0, esperado: true }
  ];
  for (const { plazo, esperado } of casos) {
    assert.equal(cumplePlazo("2026-12-03", "10:00", plazo, ahora), esperado, `plazo ${plazo} h`);
  }
  assert.equal(cumplePlazo("2026-12-01", "09:00", 0, ahora), false, "una cita pasada nunca cumple");
});

test("CR-01: la justificación se elige de una lista", () => {
  assert.deepEqual(motivosDisponibles().map(m => m.valor), ["VIAJE", "SALUD", "TRABAJO", "OTRO"]);
  assert.deepEqual(normalizarSolicitudCancelacion({ motivo: "SALUD" }), { motivo: "SALUD", justificacion: "Salud" });
  assert.deepEqual(
    normalizarSolicitudCancelacion({ motivo: "VIAJE", detalle: "  Viaje a Pasto " }),
    { motivo: "VIAJE", justificacion: "Viaje a Pasto" }
  );
  assert.throws(() => normalizarSolicitudCancelacion({ motivo: "ABURRIMIENTO" }), { statusCode: 400 });
  assert.throws(() => normalizarSolicitudCancelacion({}), { statusCode: 400 });
});

test("CR-01: «Otro» exige escribir el motivo", () => {
  assert.throws(() => normalizarSolicitudCancelacion({ motivo: "OTRO" }), /escribe el motivo/);
  assert.throws(() => normalizarSolicitudCancelacion({ motivo: "OTRO", detalle: "   " }), { statusCode: 400 });
  assert.deepEqual(
    normalizarSolicitudCancelacion({ motivo: "OTRO", detalle: "Calamidad doméstica" }),
    { motivo: "OTRO", justificacion: "Calamidad doméstica" }
  );
  assert.throws(() => normalizarSolicitudCancelacion({ motivo: "OTRO", detalle: "x".repeat(1001) }), { statusCode: 400 });
});

test("CR-01: el contrato anterior { justificacion } se trata como «Otro»", () => {
  assert.deepEqual(
    normalizarSolicitudCancelacion({ justificacion: " Cita en otra ciudad " }),
    { motivo: "OTRO", justificacion: "Cita en otra ciudad" }
  );
});

test("CR-01: el mensaje muestra el plazo vigente", () => {
  assert.equal(mensajePlazo(48), "Solo puedes cancelar con al menos 48 horas de anticipación");
  assert.equal(mensajePlazo(1), "Solo puedes cancelar con al menos 1 hora de anticipación");
});
