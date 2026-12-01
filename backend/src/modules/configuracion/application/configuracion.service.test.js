import test from "node:test";
import assert from "node:assert/strict";
import { ConfiguracionService, CLAVE_PLAZO_CANCELACION } from "./configuracion.service.js";

const repositorioEnMemoria = (inicial) => {
  const datos = new Map(inicial ? [[CLAVE_PLAZO_CANCELACION, { valor: inicial, updated_by: null, updated_at: null }]] : []);
  return {
    datos,
    obtener: async clave => datos.get(clave) ?? null,
    guardar: async (clave, valor, actor) => {
      const fila = { valor: String(valor), updated_by: actor, updated_at: new Date() };
      datos.set(clave, fila);
      return fila;
    }
  };
};

test("CR-01: sin parámetro guardado el plazo es 48 horas", async () => {
  const service = new ConfiguracionService({ parametrosRepository: repositorioEnMemoria() });
  assert.equal(await service.obtenerPlazoCancelacionHoras(), 48);
  const politica = await service.obtenerPoliticaCancelacion();
  assert.equal(politica.plazoMinimoHoras, 48);
  assert.deepEqual(politica.motivos.map(m => m.etiqueta), ["Viaje", "Salud", "Trabajo", "Otro"]);
});

test("CR-01: el cambio del administrador aplica de inmediato", async () => {
  const eventos = [];
  const repo = repositorioEnMemoria("48");
  const service = new ConfiguracionService({ parametrosRepository: repo, eventBus: { emit: (...e) => eventos.push(e) } });
  const politica = await service.actualizarPlazoCancelacion(24, "admin-sub");
  assert.equal(politica.plazoMinimoHoras, 24);
  assert.equal(politica.actualizadoPor, "admin-sub");
  assert.equal(await service.obtenerPlazoCancelacionHoras(), 24);
  assert.deepEqual(eventos, [["configuracion.plazo_cancelacion_actualizado", { plazoMinimoHoras: 24, actor: "admin-sub" }]]);
});

test("CR-01: rechaza plazos inválidos sin guardar nada", async () => {
  const repo = repositorioEnMemoria("48");
  const service = new ConfiguracionService({ parametrosRepository: repo });
  for (const malo of [-5, 1.5, 1000]) {
    await assert.rejects(() => service.actualizarPlazoCancelacion(malo, "admin"), { statusCode: 400 });
  }
  assert.equal(repo.datos.get(CLAVE_PLAZO_CANCELACION).valor, "48");
});
