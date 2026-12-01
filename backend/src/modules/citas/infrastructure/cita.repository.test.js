import test from "node:test";
import assert from "node:assert/strict";
import { CitaRepository } from "./cita.repository.js";

test("obtiene el reporte anual agrupado y rellena meses sin citas", async () => {
  let consulta;
  const repository = new CitaRepository({
    query: async (sql, params) => {
      consulta = { sql, params };
      return {
        rows: [
          { profesional_id: "3", nombre: "Ana", apellido: "Pérez", mes: 1, cantidad: 2, atendidas: 1, canceladas: 1, inasistencias: 0, pendientes: 0 },
          { profesional_id: "3", nombre: "Ana", apellido: "Pérez", mes: 4, cantidad: 1, atendidas: 0, canceladas: 0, inasistencias: 1, pendientes: 0 },
          { profesional_id: "8", nombre: "Luis", apellido: "Rojas", mes: 12, cantidad: 3, atendidas: 0, canceladas: 0, inasistencias: 0, pendientes: 3 }
        ]
      };
    }
  });

  const resultado = await repository.obtenerReporteAnual(2026);

  assert.deepEqual(consulta.params, [2026, null]);
  assert.match(consulta.sql, /make_date\(\$1::integer, 1, 1\)/);
  assert.match(consulta.sql, /make_date\(\$1::integer \+ 1, 1, 1\)/);
  const base = ({ profesionalId, nombre, apellido, citasPorMes, totalAnual }) => ({ profesionalId, nombre, apellido, citasPorMes, totalAnual });
  assert.match(consulta.sql, /FILTER \(WHERE c\.estado = 'INASISTENCIA'\)/);
  assert.deepEqual(resultado[0].porEstado.atendidas, [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(resultado[0].porEstado.inasistencias, [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(resultado[0].totalesPorEstado, { atendidas: 1, canceladas: 1, inasistencias: 1, pendientes: 0 });
  assert.deepEqual(resultado[1].totalesPorEstado, { atendidas: 0, canceladas: 0, inasistencias: 0, pendientes: 3 });
  assert.deepEqual(resultado.map(base), [
    {
      profesionalId: 3,
      nombre: "Ana",
      apellido: "Pérez",
      citasPorMes: [2, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
      totalAnual: 3
    },
    {
      profesionalId: 8,
      nombre: "Luis",
      apellido: "Rojas",
      citasPorMes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3],
      totalAnual: 3
    }
  ]);
});

test("permite limitar el reporte a un profesional", async () => {
  let params;
  const repository = new CitaRepository({
    query: async (_sql, queryParams) => {
      params = queryParams;
      return { rows: [] };
    }
  });

  await repository.obtenerReporteAnual(2026, 12);

  assert.deepEqual(params, [2026, 12]);
});

test("devuelve una lista vacía si no hay citas en el año", async () => {
  const repository = new CitaRepository({
    query: async () => ({ rows: [] })
  });

  assert.deepEqual(await repository.obtenerReporteAnual(2026), []);
});
