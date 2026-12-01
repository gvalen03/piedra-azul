// Pruebas de SISTEMA (caja negra): ejercitan el backend desplegado como proceso
// independiente (Fastify + PostgreSQL + verificación JWT RS256 vía JWKS) solo a
// través de HTTP. Se ejecutan con RUN_SYSTEM_TESTS=1 y el sistema levantado.
import test from "node:test";
import assert from "node:assert/strict";
import { enabled, api, db, fechaMas, proximoDia } from "../../test-support/system-client.js";

const opts = { skip: !enabled, concurrency: false };

test("SIS-01 flujo de extremo a extremo: reservar, consultar y cancelar una cita (RF-02, RF-05, RF-06)", opts, async t => {
  const fecha = proximoDia(3, 4); // miércoles con al menos 4 días de anticipación
  const franjas = await api("GET", `/api/disponibilidad/franjas?profesionalId=1&fecha=${fecha}`);
  assert.equal(franjas.status, 200);
  const libre = franjas.datos.find(f => f.disponible);
  assert.ok(libre, "debe existir al menos una franja libre");

  const reserva = await api("POST", "/api/citas/mis-citas", { como: "paciente", body: { profesionalId: 1, fecha, horaInicio: libre.horaInicio, motivo: "Control" } });
  assert.equal(reserva.status, 201);
  const id = reserva.datos.id;

  const propias = await api("GET", "/api/citas/mis-citas", { como: "paciente" });
  assert.ok(propias.datos.citas.some(c => Number(c.id) === Number(id)), "la cita aparece en Mis citas");

  const ocupada = await api("GET", `/api/disponibilidad/franjas?profesionalId=1&fecha=${fecha}`);
  const franjaOcupada = ocupada.datos.find(f => f.horaInicio === libre.horaInicio);
  assert.ok(!franjaOcupada || franjaOcupada.disponible === false, "la franja reservada ya no se ofrece");

  const cancelada = await api("PATCH", `/api/citas/mis-citas/${id}/cancelar`, { como: "paciente", body: { justificacion: "Viaje de trabajo" } });
  assert.equal(cancelada.status, 200);
  assert.equal(cancelada.datos.estado, "CANCELADA");
  assert.equal(cancelada.datos.justificacion_cancelacion, "Viaje de trabajo");

  const liberada = await api("GET", `/api/disponibilidad/franjas?profesionalId=1&fecha=${fecha}`);
  assert.equal(liberada.datos.find(f => f.horaInicio === libre.horaInicio)?.disponible, true, "la franja se libera tras cancelar");
});

test("SIS-02 reporte anual de citas por mes y profesional con datos persistidos (RF-07)", opts, async () => {
  const anio = Number(fechaMas(0).slice(0, 4));
  const antes = await api("GET", `/api/reportes/citas?anio=${anio}`, { como: "agendador" });
  assert.equal(antes.status, 200);
  const total = r => r.datos.profesionales.reduce((s, p) => s + p.totalAnual, 0);
  const fecha = proximoDia(1, 3);
  const franjas = await api("GET", `/api/disponibilidad/franjas?profesionalId=1&fecha=${fecha}`);
  const libre = franjas.datos.find(f => f.disponible);
  const cita = await api("POST", "/api/citas", { como: "agendador", body: { pacienteId: 2, profesionalId: 1, fecha, horaInicio: libre.horaInicio } });
  assert.equal(cita.status, 201);
  const despues = await api("GET", `/api/reportes/citas?anio=${Number(fecha.slice(0, 4))}`, { como: "agendador" });
  assert.equal(despues.status, 200);
  assert.equal(despues.datos.meses.length, 12, "el reporte trae los 12 meses");
  assert.equal(despues.datos.profesionales[0].citasPorMes.length, 12, "una cantidad por mes y profesional");
  if (Number(fecha.slice(0, 4)) === anio) assert.equal(total(despues), total(antes) + 1);
});

test("SIS-03 agenda diaria y exportación CSV del médico autenticado (RF-01, RF-04)", opts, async () => {
  const fecha = proximoDia(1, 3);
  const agenda = await api("GET", `/api/citas/mi-agenda?fecha=${fecha}`, { como: "medico" });
  assert.equal(agenda.status, 200);
  assert.ok(agenda.datos.citas.length >= 1);
  const csv = await api("GET", `/api/citas/exportar?fecha=${fecha}`, { como: "medico" });
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get("content-type"), /text\/csv/);
  assert.match(csv.headers.get("content-disposition"), /attachment; filename=/);
  assert.equal(csv.datos.trim().split("\n").length, agenda.datos.citas.length + 1, "una fila por cita más el encabezado");
});

test("SIS-04 seguridad de extremo a extremo: token ausente, rol no autorizado y token expirado/alterado", opts, async () => {
  assert.equal((await api("GET", "/api/citas/mis-citas")).status, 401);
  assert.equal((await api("GET", `/api/reportes/citas?anio=2026`, { como: "paciente" })).status, 403);
  const r = await fetch(`${process.env.SYSTEM_BASE_URL || "http://localhost:3000"}/api/citas/mis-citas`, { headers: { authorization: "Bearer eyJhbGciOiJub25lIn0.e30." } });
  assert.equal(r.status, 401, "un token sin firma RS256 se rechaza");
});

test("SIS-05 regla de cancelación: una cita a menos del plazo vigente (48 h) no se puede cancelar (RF-06, CR-01)", opts, async () => {
  const pool = db();
  try {
    const manana = fechaMas(1);
    const { rows } = await pool.query(`INSERT INTO citas (paciente_id, profesional_id, fecha, hora_inicio, hora_fin, estado)
      VALUES (1, 1, $1, '23:00', '23:30', 'PROGRAMADA') RETURNING id`, [manana]);
    const r = await api("PATCH", `/api/citas/mis-citas/${rows[0].id}/cancelar`, { como: "paciente", body: { justificacion: "Imprevisto" } });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /al menos 48 horas/);
    await pool.query("DELETE FROM citas WHERE id=$1", [rows[0].id]);
  } finally { await pool.end(); }
});
