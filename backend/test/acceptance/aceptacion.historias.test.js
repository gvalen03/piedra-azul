// Pruebas de ACEPTACIÓN: cada caso verifica un criterio de aceptación (CA) de
// una historia de usuario con el formato Dado / Cuando / Entonces, contra el
// sistema en ejecución. Se ejecutan con RUN_SYSTEM_TESTS=1.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { enabled, api, db, fechaMas, proximoDia } from "../../test-support/system-client.js";

const opts = { skip: !enabled, concurrency: false };
let pool;
const crearCita = async (pacienteId, fecha, hora, estado = "PROGRAMADA") => (await pool.query(
  `INSERT INTO citas (paciente_id, profesional_id, fecha, hora_inicio, hora_fin, estado)
   VALUES ($1, 1, $2, $3::time, $3::time + interval '30 minutes', $4) RETURNING id`, [pacienteId, fecha, hora, estado])).rows[0].id;

describe("HU-06 Cancelar una cita como paciente (RF-06)", opts, () => {
  before(() => { pool = db(); });
  after(() => pool.end());

  it("CA-01 Dado una cita propia a 3 o más días, cuando la cancelo con justificación, entonces queda CANCELADA y se guarda el motivo", async () => {
    const id = await crearCita(1, fechaMas(3), "16:00");
    const r = await api("PATCH", `/api/citas/mis-citas/${id}/cancelar`, { como: "paciente", body: { justificacion: "Cita médica en otra ciudad" } });
    assert.equal(r.status, 200);
    assert.equal(r.datos.estado, "CANCELADA");
    assert.equal(r.datos.justificacion_cancelacion, "Cita médica en otra ciudad");
    assert.ok(r.datos.cancelada_at, "registra la fecha de cancelación");
  });

  it("CA-02 Dado una cita propia, cuando intento cancelarla sin justificación, entonces el sistema la rechaza (400)", async () => {
    const id = await crearCita(1, fechaMas(4), "16:30");
    for (const body of [{}, { justificacion: "   " }]) {
      const r = await api("PATCH", `/api/citas/mis-citas/${id}/cancelar`, { como: "paciente", body });
      assert.equal(r.status, 400);
    }
  });

  it("CA-03 Dado una cita a menos del plazo vigente (48 h), cuando intento cancelarla, entonces se rechaza con un mensaje claro (409)", async () => {
    const id = await crearCita(1, fechaMas(1), "22:00");
    const r = await api("PATCH", `/api/citas/mis-citas/${id}/cancelar`, { como: "paciente", body: { justificacion: "Imprevisto" } });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /al menos 48 horas/);
    assert.equal(r.datos.plazoMinimoHoras, 48);
  });

  it("CA-04 Dado una cita de otro paciente, cuando intento cancelarla, entonces no se modifica (409)", async () => {
    const id = await crearCita(2, fechaMas(5), "17:00");
    const r = await api("PATCH", `/api/citas/mis-citas/${id}/cancelar`, { como: "paciente", body: { justificacion: "No es mía" } });
    assert.equal(r.status, 409);
    const { rows } = await pool.query("SELECT estado FROM citas WHERE id=$1", [id]);
    assert.equal(rows[0].estado, "PROGRAMADA");
  });

  it("CA-05 Dado una cita cancelada, cuando consulto Mis citas, entonces aparece en el listado con estado CANCELADA", async () => {
    const r = await api("GET", "/api/citas/mis-citas", { como: "paciente" });
    assert.equal(r.status, 200);
    assert.ok(r.datos.citas.some(c => c.estado === "CANCELADA"));
  });
});

describe("CR-01 Regla de cancelación configurable", opts, () => {
  before(() => { pool = db(); });
  after(async () => {
    await api("PUT", "/api/configuracion/cancelacion", { como: "admin", body: { plazoMinimoHoras: 48 } });
    await pool.end();
  });

  it("CA-01 Dado que soy administrador, cuando consulto la política, entonces el plazo por defecto es 48 horas", async () => {
    await api("PUT", "/api/configuracion/cancelacion", { como: "admin", body: { plazoMinimoHoras: 48 } });
    const r = await api("GET", "/api/configuracion/cancelacion", { como: "admin" });
    assert.equal(r.status, 200);
    assert.equal(r.datos.plazoMinimoHoras, 48);
  });

  it("CA-02 Dado un plazo de 72 h, cuando un paciente cancela una cita a 2 días, entonces se rechaza mostrando el plazo vigente", async () => {
    assert.equal((await api("PUT", "/api/configuracion/cancelacion", { como: "admin", body: { plazoMinimoHoras: 72 } })).status, 200);
    const id = await crearCita(1, fechaMas(2), "23:00");
    const r = await api("PATCH", `/api/citas/mis-citas/${id}/cancelar`, { como: "paciente", body: { motivo: "VIAJE" } });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /al menos 72 horas/);
  });

  it("CA-03 Dado un plazo de 24 h, cuando el paciente cancela una cita a 2 días, entonces se acepta de inmediato sin desplegar", async () => {
    assert.equal((await api("PUT", "/api/configuracion/cancelacion", { como: "admin", body: { plazoMinimoHoras: 24 } })).status, 200);
    const id = await crearCita(1, fechaMas(2), "22:00");
    const r = await api("PATCH", `/api/citas/mis-citas/${id}/cancelar`, { como: "paciente", body: { motivo: "SALUD" } });
    assert.equal(r.status, 200);
    assert.equal(r.datos.motivo_cancelacion, "SALUD");
  });

  it("CA-04 Dado el motivo «Otro», cuando no escribo el motivo, entonces se rechaza; cuando lo escribo, se guarda", async () => {
    const id = await crearCita(1, fechaMas(9), "13:00");
    const sinTexto = await api("PATCH", `/api/citas/mis-citas/${id}/cancelar`, { como: "paciente", body: { motivo: "OTRO" } });
    assert.equal(sinTexto.status, 400);
    const conTexto = await api("PATCH", `/api/citas/mis-citas/${id}/cancelar`, { como: "paciente", body: { motivo: "OTRO", detalle: "Calamidad doméstica" } });
    assert.equal(conTexto.status, 200);
    assert.equal(conTexto.datos.justificacion_cancelacion, "Calamidad doméstica");
  });

  it("CA-05 Dado una cita cancelada, cuando otro paciente consulta la agenda, entonces la franja queda libre", async () => {
    const fecha = fechaMas(6);
    const id = await crearCita(1, fecha, "15:30");
    await api("PATCH", `/api/citas/mis-citas/${id}/cancelar`, { como: "paciente", body: { motivo: "TRABAJO" } });
    const nueva = await crearCita(2, fecha, "15:30");
    assert.ok(nueva, "otro paciente puede ocupar la misma franja");
  });

  it("CA-06 Dado que no soy administrador, cuando intento cambiar el plazo, entonces se deniega (403)", async () => {
    for (const como of ["paciente", "agendador", "medico"]) {
      const r = await api("PUT", "/api/configuracion/cancelacion", { como, body: { plazoMinimoHoras: 1 } });
      assert.equal(r.status, 403);
    }
  });
});

describe("CR-03 Nuevo estado «No asistió»", opts, () => {
  before(() => { pool = db(); });
  after(() => pool.end());

  it("CA-01 Dado una cita de hoy, cuando el médico marca «No asistió», entonces queda en estado INASISTENCIA", async () => {
    const id = await crearCita(1, fechaMas(0), "05:00");
    const r = await api("PATCH", `/api/citas/mi-agenda/${id}/inasistencia`, { como: "medico" });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.estado, "INASISTENCIA");
  });

  it("CA-02 Dado una cita de un día pasado, cuando el médico la marca, entonces se acepta; y una cita futura se rechaza (409)", async () => {
    const pasada = await crearCita(1, fechaMas(-3), "05:30");
    assert.equal((await api("PATCH", `/api/citas/mi-agenda/${pasada}/inasistencia`, { como: "medico" })).status, 200);
    const futura = await crearCita(1, fechaMas(3), "05:30");
    const r = await api("PATCH", `/api/citas/mi-agenda/${futura}/inasistencia`, { como: "medico" });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /del día o de días pasados/);
  });

  it("CA-03 Dado una cita ya marcada o atendida, cuando intento marcarla, entonces se rechaza (409)", async () => {
    const atendida = await crearCita(1, fechaMas(-4), "06:00", "ATENDIDA");
    assert.equal((await api("PATCH", `/api/citas/mi-agenda/${atendida}/inasistencia`, { como: "medico" })).status, 409);
  });

  it("CA-04 Dado que no soy médico, cuando intento marcar «No asistió», entonces se deniega (403)", async () => {
    const id = await crearCita(1, fechaMas(-5), "06:00");
    for (const como of ["paciente", "agendador"]) {
      assert.equal((await api("PATCH", `/api/citas/mi-agenda/${id}/inasistencia`, { como })).status, 403);
    }
  });

  it("CA-05 Dado una cita marcada, cuando consulto el historial del paciente por cédula (RF-05), entonces muestra el estado INASISTENCIA", async () => {
    const id = await crearCita(1, fechaMas(-6), "06:30");
    await api("PATCH", `/api/citas/mi-agenda/${id}/inasistencia`, { como: "medico" });
    const r = await api("GET", "/api/pacientes/1/citas", { como: "agendador" });
    assert.equal(r.status, 200);
    const citas = Array.isArray(r.datos) ? r.datos : r.datos.citas;
    assert.equal(citas.find(c => Number(c.id) === Number(id))?.estado, "INASISTENCIA");
  });

  it("CA-06 Dado citas atendidas, canceladas y no asistidas, cuando consulto el reporte (RF-07), entonces vienen diferenciadas", async () => {
    const anioActual = Number(fechaMas(0).slice(0, 4));
    const r = await api("GET", `/api/reportes/citas?anio=${anioActual}`, { como: "agendador" });
    assert.equal(r.status, 200);
    const p = r.datos.profesionales.find(x => x.profesionalId === 1);
    assert.ok(p.totalesPorEstado.inasistencias >= 1, "cuenta las no asistidas");
    for (const estado of ["atendidas", "canceladas", "inasistencias", "pendientes"]) assert.equal(p.porEstado[estado].length, 12);
    const suma = Object.values(p.totalesPorEstado).reduce((a, b) => a + b, 0);
    assert.equal(suma, p.totalAnual, "los estados suman el total");
  });
});

describe("HU-07 Reporte gráfico de citas por mes y profesional (RF-07)", opts, () => {
  const anio = Number(fechaMas(0).slice(0, 4));

  it("CA-01 Dado que soy agendador, cuando consulto el reporte de un año, entonces obtengo 12 meses y una serie por profesional", async () => {
    const r = await api("GET", `/api/reportes/citas?anio=${anio}`, { como: "agendador" });
    assert.equal(r.status, 200);
    assert.equal(r.datos.anio, anio);
    assert.deepEqual(r.datos.meses.map(m => m.numero), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    for (const p of r.datos.profesionales) {
      assert.equal(p.citasPorMes.length, 12);
      assert.equal(p.totalAnual, p.citasPorMes.reduce((a, b) => a + b, 0));
    }
  });

  it("CA-02 Dado que soy médico, cuando consulto el reporte, entonces solo veo mis propias citas", async () => {
    const r = await api("GET", `/api/reportes/citas?anio=${anio}`, { como: "medico" });
    assert.equal(r.status, 200);
    assert.ok(r.datos.profesionales.every(p => p.profesionalId === 1));
  });

  it("CA-03 Dado un año inválido o ausente, cuando consulto el reporte, entonces se rechaza (400)", async () => {
    for (const q of ["anio=20x6", "anio=", ""]) {
      assert.equal((await api("GET", `/api/reportes/citas?${q}`, { como: "admin" })).status, 400);
    }
  });

  it("CA-04 Dado que soy paciente, cuando intento ver el reporte, entonces se deniega el acceso (403)", async () => {
    assert.equal((await api("GET", `/api/reportes/citas?anio=${anio}`, { como: "paciente" })).status, 403);
  });
});

describe("HU-01 / HU-04 Agenda diaria y exportación CSV (RF-01, RF-04)", opts, () => {
  before(() => { pool = db(); });
  after(() => pool.end());

  it("CA-01 Dado un médico y una fecha, cuando el agendador consulta, entonces ve el listado y la cantidad de citas", async () => {
    const fecha = proximoDia(3, 3);
    const r = await api("GET", `/api/citas?profesionalId=1&fecha=${fecha}`, { como: "agendador" });
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.datos.citas ?? r.datos));
  });

  it("CA-02 Dado una agenda con citas, cuando el médico exporta, entonces descarga un CSV con nombre de archivo y las columnas pedidas (HE-09 HU-06)", async () => {
    const fecha = fechaMas(21);
    await crearCita(1, fecha, "07:00");
    const r = await api("GET", `/api/citas/exportar?fecha=${fecha}`, { como: "medico" });
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-disposition"), new RegExp(`${fecha}\\.csv"`));
    assert.match(r.datos, /Paciente,Tipo de documento,Documento,Servicio,Estado/);
  });

  it("CA-02b Dado una fecha sin citas, cuando el médico intenta exportar, entonces no se permite (404)", async () => {
    const r = await api("GET", `/api/citas/exportar?fecha=${fechaMas(400)}`, { como: "medico" });
    assert.equal(r.status, 404);
    assert.match(r.datos.error, /No hay citas para exportar/);
  });

  it("CA-03 Dado un médico, cuando intenta exportar la agenda de otro profesional, entonces se deniega (403)", async () => {
    assert.equal((await api("GET", `/api/citas/exportar?fecha=${proximoDia(3, 3)}&profesionalId=99`, { como: "medico" })).status, 403);
  });
});

describe("HE-06 HU-04 Cancelar una cita como agendador indicando el motivo", opts, () => {
  before(() => { pool = db(); });
  after(() => pool.end());

  it("CA-02 Dado una cita a 48 h o más, cuando el agendador cancela sin motivo, entonces se rechaza (400)", async () => {
    const id = await crearCita(1, fechaMas(9), "13:00");
    assert.equal((await api("PATCH", `/api/citas/${id}/cancelar`, { como: "agendador", body: {} })).status, 400);
    const { rows } = await pool.query("SELECT estado FROM citas WHERE id=$1", [id]);
    assert.equal(rows[0].estado, "PROGRAMADA");
  });

  it("CA-03 Dado una cita a 48 h o más, cuando el agendador cancela con motivo, entonces queda CANCELADA con motivo y fecha", async () => {
    const id = await crearCita(1, fechaMas(9), "13:30");
    const r = await api("PATCH", `/api/citas/${id}/cancelar`, { como: "agendador", body: { motivo: "TRABAJO" } });
    assert.equal(r.status, 200);
    assert.equal(r.datos.estado, "CANCELADA");
    assert.equal(r.datos.motivo_cancelacion, "TRABAJO");
    assert.ok(r.datos.cancelada_at);
    assert.equal((await api("PATCH", `/api/citas/${id}/cancelar`, { como: "agendador", body: { motivo: "TRABAJO" } })).status, 409);
  });

  it("CA-05 Dado una cita a menos de 48 h, cuando el agendador intenta cancelarla, entonces se rechaza informando el plazo (409)", async () => {
    const id = await crearCita(1, fechaMas(1), "21:30");
    const r = await api("PATCH", `/api/citas/${id}/cancelar`, { como: "agendador", body: { motivo: "SALUD" } });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /48 horas/);
  });
});
