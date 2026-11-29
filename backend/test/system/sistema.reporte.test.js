// KAN-58 — Prueba de sistema del reporte anual (RF-07).
// Caja negra sobre el backend en ejecución: se registran citas en dos años y
// para dos profesionales, y se verifica el conteo por mes, el filtro por año
// y el aislamiento del médico. Requiere RUN_SYSTEM_TESTS=1.
import test from "node:test";
import assert from "node:assert/strict";
import { enabled, api, db } from "../../test-support/system-client.js";

test("SIS-06 reporte anual: conteo por mes, filtro por año y aislamiento del médico (RF-07)", { skip: !enabled }, async () => {
  const pool = db();
  const anio = 2031; // año sin datos previos: los conteos esperados son exactos
  try {
    const otro = (await pool.query(`WITH pe AS (INSERT INTO personas (nombre, apellido, numero_documento)
        VALUES ('Prueba', 'Reporte', 'SIS06-' || floor(random() * 1e9)::text) RETURNING id)
      INSERT INTO profesionales (persona_id, tipo_profesional) SELECT id, 'TERAPISTA' FROM pe RETURNING id`)).rows[0].id;
    const citas = [[1, `${anio}-01-15`, "08:00"], [1, `${anio}-01-16`, "08:00"], [1, `${anio}-03-10`, "08:00"],
      [otro, `${anio}-03-11`, "09:00"], [otro, `${anio}-12-20`, "09:00"], [1, `${anio + 1}-01-15`, "08:00"]];
    for (const [prof, fecha, hora] of citas) {
      await pool.query(`INSERT INTO citas (paciente_id, profesional_id, fecha, hora_inicio, hora_fin, estado)
        VALUES (1, $1, $2, $3::time, $3::time + interval '30 minutes', 'ATENDIDA')`, [prof, fecha, hora]);
    }

    const general = await api("GET", `/api/reportes/citas?anio=${anio}`, { como: "agendador" });
    assert.equal(general.status, 200);
    const laura = general.datos.profesionales.find(p => p.profesionalId === 1);
    const terapista = general.datos.profesionales.find(p => p.profesionalId === Number(otro));
    assert.deepEqual(laura.citasPorMes, [2, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.equal(laura.totalAnual, 3, "la cita del año siguiente no se cuenta");
    assert.deepEqual(terapista.citasPorMes, [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1]);

    const medico = await api("GET", `/api/reportes/citas?anio=${anio}`, { como: "medico" });
    assert.equal(medico.status, 200);
    assert.deepEqual(medico.datos.profesionales.map(p => p.profesionalId), [1], "el médico solo ve su serie");

    const siguiente = await api("GET", `/api/reportes/citas?anio=${anio + 1}`, { como: "admin" });
    assert.equal(siguiente.datos.profesionales.reduce((s, p) => s + p.totalAnual, 0), 1);
  } finally {
    await pool.query("DELETE FROM citas WHERE fecha >= $1", [`${anio}-01-01`]);
    await pool.query("DELETE FROM profesionales p USING personas pe WHERE p.persona_id = pe.id AND pe.numero_documento LIKE 'SIS06-%'");
    await pool.query("DELETE FROM personas WHERE numero_documento LIKE 'SIS06-%'");
    await pool.end();
  }
});
