import { test } from "vitest";
import assert from "node:assert/strict";
import { aniosDisponibles, anioValido, escalaY, normalizarReporte, geometriaBarras, geometriaApiladas, ESTADOS_REPORTE } from "./reporte-citas.js";

const respuesta = {
  anio: 2026,
  meses: [],
  profesionales: [
    { profesionalId: 1, nombre: "Laura", apellido: "García", citasPorMes: [0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 3, 4], totalAnual: 10 },
    { profesionalId: 2, nombre: "Pedro", apellido: "Ruiz", citasPorMes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0], totalAnual: 2 }
  ]
};

test("KAN-55: el selector ofrece desde el año siguiente hasta 2020 y valida el formato", () => {
  const anios = aniosDisponibles(2026);
  assert.equal(anios[0], 2027);
  assert.equal(anios.at(-1), 2020);
  assert.ok(anioValido(2026));
  assert.ok(!anioValido("20x6"));
  assert.ok(!anioValido(""));
});

test("KAN-56: normaliza la respuesta de la API con totales por mes y mes pico", () => {
  const r = normalizarReporte(respuesta);
  assert.equal(r.profesionales[0].nombre, "Laura García");
  assert.equal(r.total, 12);
  assert.deepEqual(r.totalesMes.slice(8), [2, 2, 4, 4]);
  assert.equal(r.mesPico, 10);
  assert.equal(r.maximo, 4);
});

test("KAN-56: un año sin citas produce un reporte vacío sin mes pico", () => {
  const r = normalizarReporte({ anio: 2021, profesionales: [] });
  assert.equal(r.total, 0);
  assert.equal(r.mesPico, -1);
});

test("KAN-57: barras agrupadas por mes y proporcionales a la escala", () => {
  const r = normalizarReporte(respuesta);
  const g = geometriaBarras(r, { ancho: 760, alto: 300 });
  assert.equal(g.barras.length, 24);
  assert.deepEqual(escalaY(4).marcas, [0, 1, 2, 3, 4]);
  const dic = g.barras.find(b => b.profesional === 0 && b.mes === 11);
  assert.equal(Math.round(dic.alto), Math.round(g.areaAlto));
  const vacia = g.barras.find(b => b.profesional === 1 && b.mes === 0);
  assert.equal(vacia.alto, 0);
});

test("CR-03: el reporte diferencia atendidas, no asistidas, canceladas y pendientes", () => {
  const conEstados = {
    anio: 2026,
    profesionales: [
      { profesionalId: 1, nombre: "Laura", apellido: "García", citasPorMes: Array(12).fill(0).map((_, i) => (i === 10 ? 6 : 0)), totalAnual: 6,
        porEstado: { atendidas: [0,0,0,0,0,0,0,0,0,0,3,0], inasistencias: [0,0,0,0,0,0,0,0,0,0,1,0], canceladas: [0,0,0,0,0,0,0,0,0,0,2,0], pendientes: Array(12).fill(0) } },
      { profesionalId: 2, nombre: "Pedro", apellido: "Ruiz", citasPorMes: Array(12).fill(0).map((_, i) => (i === 10 ? 1 : 0)), totalAnual: 1,
        porEstado: { atendidas: Array(12).fill(0), inasistencias: [0,0,0,0,0,0,0,0,0,0,1,0], canceladas: Array(12).fill(0), pendientes: Array(12).fill(0) } }
    ]
  };
  const r = normalizarReporte(conEstados);
  assert.deepEqual(ESTADOS_REPORTE.map(e => e.etiqueta), ["Atendidas", "Inasistencias", "Canceladas", "Pendientes"]);
  assert.deepEqual(r.totalesEstado, { atendidas: 3, inasistencias: 2, canceladas: 2, pendientes: 0 });
  assert.deepEqual(r.profesionales[0].totalesPorEstado, { atendidas: 3, inasistencias: 1, canceladas: 2, pendientes: 0 });
  const geo = geometriaApiladas(r, { ancho: 760, alto: 300 });
  const noviembre = geo.segmentos.filter(s => s.mes === 10);
  assert.deepEqual(noviembre.map(s => [s.clave, s.valor]), [["atendidas", 3], ["inasistencias", 2], ["canceladas", 2]]);
  // Los segmentos se apilan sin huecos: cada uno empieza donde termina el anterior.
  for (let i = 1; i < noviembre.length; i++) assert.ok(Math.abs(noviembre[i].y + noviembre[i].alto - noviembre[i - 1].y) < 1e-9);
});

test("CR-03: si la API no envía estados, el reporte sigue funcionando", () => {
  const r = normalizarReporte(respuesta);
  assert.deepEqual(r.totalesEstado, { atendidas: 0, inasistencias: 0, canceladas: 0, pendientes: 0 });
  assert.equal(geometriaApiladas(r, { ancho: 760, alto: 300 }).segmentos.length, 0);
});
