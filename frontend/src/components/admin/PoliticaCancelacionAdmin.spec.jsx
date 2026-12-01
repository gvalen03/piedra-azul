import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { http, HttpResponse } from "msw";
import { API, servidor } from "../../test/servidor.js";
import PoliticaCancelacionAdmin from "./PoliticaCancelacionAdmin.jsx";

const MOTIVOS = [{ valor: "SALUD", etiqueta: "Salud" }, { valor: "OTRO", etiqueta: "Otro" }];
const politica = plazo => http.get(`${API}/configuracion/cancelacion`, () =>
  HttpResponse.json({ plazoMinimoHoras: plazo, motivos: MOTIVOS }));

const mostrar = async (plazo = 48) => {
  servidor.use(politica(plazo));
  render(() => <PoliticaCancelacionAdmin />);
  const campo = await screen.findByLabelText(/Plazo mínimo de cancelación/);
  await screen.findByDisplayValue(String(plazo));
  return campo;
};
const escribir = (campo, valor) => fireEvent.input(campo, { target: { value: valor } });
const botonGuardar = () => screen.getByRole("button", { name: /Guardar plazo/ });

describe("PoliticaCancelacionAdmin (CR-01)", () => {
  it("CF-05 muestra el plazo vigente que entrega el servidor", async () => {
    await mostrar(48);
    expect(screen.getByText("48 horas")).toBeInTheDocument();
  });

  it("CF-06 valor límite 1: escribe «hora» en singular", async () => {
    await mostrar(1);
    expect(screen.getByText("1 hora")).toBeInTheDocument();
  });

  it("CF-07 valores límite 0 y 720 son válidos: el botón se habilita y no hay alerta", async () => {
    const campo = await mostrar(48);
    for (const valor of ["0", "720"]) {
      escribir(campo, valor);
      expect(botonGuardar()).toBeEnabled();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    }
  });

  it("CF-08 valor límite 721 es inválido: muestra la alerta y desactiva el botón", async () => {
    const campo = await mostrar(48);
    escribir(campo, "721");
    expect(botonGuardar()).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("entre 0 y 720");
  });

  it("CF-09 guarda con PUT y confirma el nuevo plazo", async () => {
    let enviado;
    const campo = await mostrar(48);
    servidor.use(http.put(`${API}/configuracion/cancelacion`, async ({ request }) => {
      enviado = await request.json();
      return HttpResponse.json({ plazoMinimoHoras: enviado.plazoMinimoHoras, motivos: MOTIVOS });
    }));

    escribir(campo, "24");
    fireEvent.click(botonGuardar());

    expect(await screen.findByRole("status")).toHaveTextContent("hasta 24 horas antes de la cita");
    expect(enviado).toEqual({ plazoMinimoHoras: 24 });
  });
});
