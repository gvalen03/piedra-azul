import test from "node:test";
import assert from "node:assert/strict";
import { hoyEnColombia, motivoNoPuedeMarcarInasistencia } from "./regla-inasistencia.js";

// 1 de diciembre de 2026, 08:00 en Colombia.
const ahora = new Date("2026-12-01T08:00:00-05:00");
const cita = (cambios = {}) => ({ id: 1, profesional_id: 7, fecha: "2026-12-01", estado: "PROGRAMADA", ...cambios });

test("CR-03: hoy se calcula en la hora de Colombia", () => {
  assert.equal(hoyEnColombia(new Date("2026-12-02T03:00:00Z")), "2026-12-01");
});

test("CR-03: se puede marcar una cita propia del día o de días pasados", () => {
  assert.equal(motivoNoPuedeMarcarInasistencia(cita(), 7, ahora), null);
  assert.equal(motivoNoPuedeMarcarInasistencia(cita({ fecha: "2026-11-20", estado: "CONFIRMADA" }), 7, ahora), null);
  assert.equal(motivoNoPuedeMarcarInasistencia(cita({ fecha: new Date(2026, 10, 30) }), 7, ahora), null);
});

test("CR-03: no se puede marcar una cita futura", () => {
  assert.match(motivoNoPuedeMarcarInasistencia(cita({ fecha: "2026-12-02" }), 7, ahora).mensaje, /del día o de días pasados/);
});

test("CR-03: no se puede marcar una cita atendida, cancelada o ya marcada", () => {
  for (const estado of ["ATENDIDA", "CANCELADA", "INASISTENCIA"]) {
    assert.equal(motivoNoPuedeMarcarInasistencia(cita({ estado }), 7, ahora).statusCode, 409, estado);
  }
});

test("CR-03: un médico no puede marcar citas de otro profesional", () => {
  assert.equal(motivoNoPuedeMarcarInasistencia(cita(), 8, ahora).statusCode, 404);
  assert.equal(motivoNoPuedeMarcarInasistencia(null, 7, ahora).statusCode, 404);
});
