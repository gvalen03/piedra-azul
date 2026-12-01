import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { API, servidor } from "../test/servidor.js";
import { apiFetch } from "./api.js";
import { apiJson } from "./api-json.js";

describe("Servicio que habla con la API (apiFetch / apiJson)", () => {
  it("CF-01 envía el token del usuario en la cabecera Authorization", async () => {
    let cabecera;
    servidor.use(http.get(`${API}/citas/mis-citas`, ({ request }) => {
      cabecera = request.headers.get("authorization");
      return HttpResponse.json([{ id: 1, estado: "PROGRAMADA" }]);
    }));
    localStorage.setItem("token", "token-de-prueba");

    const respuesta = await apiFetch("/citas/mis-citas");

    expect(cabecera).toBe("Bearer token-de-prueba");
    expect(await respuesta.json()).toEqual([{ id: 1, estado: "PROGRAMADA" }]);
  });

  it("CF-02 apiJson entrega el mensaje del servidor cuando responde 409 (regla de negocio)", async () => {
    servidor.use(http.patch(`${API}/citas/mis-citas/7/cancelar`, () =>
      HttpResponse.json({ error: "La cita solo se puede cancelar con al menos 48 horas de anticipación" }, { status: 409 })));

    await expect(apiJson("/citas/mis-citas/7/cancelar", { method: "PATCH", body: JSON.stringify({ motivo: "SALUD" }) }))
      .rejects.toThrow("48 horas");
  });

  it("CF-03 apiJson envía el cuerpo como JSON y devuelve la cita creada", async () => {
    let recibido;
    servidor.use(http.post(`${API}/citas/mis-citas`, async ({ request }) => {
      recibido = { tipo: request.headers.get("content-type"), cuerpo: await request.json() };
      return HttpResponse.json({ id: 9, estado: "PROGRAMADA" }, { status: 201 });
    }));

    const cita = await apiJson("/citas/mis-citas", { method: "POST", body: JSON.stringify({ profesionalId: 1 }) });

    expect(recibido).toEqual({ tipo: "application/json", cuerpo: { profesionalId: 1 } });
    expect(cita.estado).toBe("PROGRAMADA");
  });

  it("CF-04 informa un error claro cuando el servidor no está disponible", async () => {
    servidor.use(http.get(`${API}/health`, () => HttpResponse.error()));

    await expect(apiFetch("/health")).rejects.toThrow("No se pudo conectar con el servidor");
  });
});
