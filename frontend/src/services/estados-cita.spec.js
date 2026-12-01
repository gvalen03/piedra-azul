import { describe, expect, it } from "vitest";
import { claseEstado, etiquetaEstado } from "./estados-cita.js";

describe("Etiquetas de estado de las citas", () => {
  it("CF-10 traduce los estados del backend, incluido «Inasistencia» (CR-03)", () => {
    expect(etiquetaEstado("PROGRAMADA")).toBe("Programada");
    expect(etiquetaEstado("INASISTENCIA")).toBe("Inasistencia");
    expect(etiquetaEstado("DESCONOCIDO")).toBe("DESCONOCIDO");
    expect(claseEstado("INASISTENCIA")).toBe("estado-inasistencia");
  });
});
