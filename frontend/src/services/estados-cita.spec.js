import { describe, expect, it } from "vitest";
import { claseEstado, etiquetaEstado } from "./estados-cita.js";

describe("Etiquetas de estado de las citas", () => {
  it("CF-10 traduce los estados del backend, incluido «No asistió» (CR-03)", () => {
    expect(etiquetaEstado("PROGRAMADA")).toBe("Programada");
    expect(etiquetaEstado("NO_ASISTIO")).toBe("No asistió");
    expect(etiquetaEstado("DESCONOCIDO")).toBe("DESCONOCIDO");
    expect(claseEstado("NO_ASISTIO")).toBe("estado-no_asistio");
  });
});
