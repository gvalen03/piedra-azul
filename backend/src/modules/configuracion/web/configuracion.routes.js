import { authorize } from "../../../shared/security/authorize.js";
import { PLAZO_MAXIMO_HORAS } from "../../citas/domain/politica-cancelacion.js";

const actualizarPlazoSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["plazoMinimoHoras"],
    properties: {
      plazoMinimoHoras: { type: "integer", minimum: 0, maximum: PLAZO_MAXIMO_HORAS }
    }
  }
};

// CR-01: cualquier usuario autenticado consulta la política vigente;
// solo el administrador la cambia.
export async function configuracionRoutes(fastify) {
  fastify.get("/cancelacion", { preHandler: [fastify.authenticate] },
    async () => fastify.configuracionService.obtenerPoliticaCancelacion());

  fastify.put("/cancelacion", {
    schema: actualizarPlazoSchema,
    preHandler: [fastify.authenticate, authorize("ADMINISTRADOR")]
  }, async request => fastify.configuracionService.actualizarPlazoCancelacion(
    request.body.plazoMinimoHoras,
    request.user.sub ?? request.user.username ?? null
  ));
}
