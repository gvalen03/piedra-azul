import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { http, HttpResponse } from "msw";
import { API, servidor } from "../../test/servidor.js";
import HistorialClinico from "./HistorialClinico.jsx";

const control = (id, fecha, motivo) => ({
  id, fecha_cita: fecha, profesional_nombre: "Laura", profesional_apellido: "García",
  motivo_consulta: motivo, observaciones: "Estable", diagnostico: "Sano"
});
const historial = cuerpo => http.get(`${API}/historial/mio`, () => HttpResponse.json(cuerpo));

describe("HistorialClinico (HE-08)", () => {
  it("CF-11 muestra los antecedentes antes de las atenciones y avisa cuando no hay atenciones", async () => {
    servidor.use(historial({ antecedentes: "Alergia a la penicilina", controles: [] }));
    render(() => <HistorialClinico endpoint="/historial/mio" />);

    expect(await screen.findByText("Alergia a la penicilina")).toBeInTheDocument();
    expect(screen.getByText(/Aún no tienes atenciones clínicas/)).toBeInTheDocument();
  });

  it("CF-12 filtra por año, abre y cierra el detalle sin perder el filtro", async () => {
    servidor.use(historial({ antecedentes: null, controles: [control(2, "2026-02-11", "Control anual"), control(1, "2025-03-10", "Dolor de cabeza")] }));
    render(() => <HistorialClinico endpoint="/historial/mio" />);
    await screen.findByText("2026-02-11");
    expect(screen.getByText("No hay antecedentes registrados.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filtrar por año"), { target: { value: "2025" } });
    expect(screen.queryByText("2026-02-11")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ver detalle" }));
    expect(screen.getByText("Dolor de cabeza")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ocultar detalle" }));
    expect(screen.queryByText("Dolor de cabeza")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Filtrar por año")).toHaveValue("2025");
  });

  it("CF-13 muestra el error del servidor", async () => {
    servidor.use(http.get(`${API}/historial/mio`, () => HttpResponse.json({ error: "Paciente no encontrado" }, { status: 404 })));
    render(() => <HistorialClinico endpoint="/historial/mio" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Paciente no encontrado");
  });
});
