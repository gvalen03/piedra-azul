import { authorize } from "../../../shared/security/authorize.js";
import { citaParams, registrarControlSchema } from "../schemas/historial.schema.js";
export async function historialRoutes(app) {
  const identidad = campo => async (request, reply) => {
    const id = Number(request.user[campo]);
    if (!Number.isSafeInteger(id) || id <= 0) return reply.code(403).send({ error: "Tu cuenta no tiene un registro asociado. Contacta al administrador." });
    request.identidad = id;
  };
  const profesional = [app.authenticate, authorize("MEDICO_TERAPISTA"), identidad("profesionalId")];
  app.get("/mio", { preHandler: [app.authenticate, authorize("PACIENTE"), identidad("pacienteId")] },
    async request => ({
      antecedentes: await app.historialRepository.obtenerAntecedentes?.(request.identidad) ?? null,
      controles: await app.historialRepository.listarControlesPorPaciente(request.identidad)
    }));
  app.get("/citas/:citaId", { preHandler: profesional, schema: { params: citaParams } },
    async request => ({
      antecedentes: await app.historialService.obtenerAntecedentesPorCita?.(request.params.citaId, request.identidad) ?? null,
      controles: await app.historialService.obtenerPorCita(request.params.citaId, request.identidad)
    }));
  app.post("/citas/:citaId", { preHandler: profesional, schema: registrarControlSchema }, async (request, reply) => {
    const control = await app.historialService.registrarControl(request.params.citaId, request.identidad, request.body);
    return reply.code(201).send(control);
  });
}
