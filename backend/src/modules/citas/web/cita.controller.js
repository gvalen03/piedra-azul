export function crearCitaController({ citaService }) {
  return {
    cancelar: async (request, reply) => {
      try {
        return reply.send(await citaService.cancelar(request.params.id, request.user.sub, request.body));
      } catch (error) {
        if (!error.statusCode) throw error;
        return reply.code(error.statusCode).send({
          error: error.message,
          ...(error.plazoMinimoHoras !== undefined && { plazoMinimoHoras: error.plazoMinimoHoras })
        });
      }
    },
    cancelarPorPaciente: async (request, reply) => {
      try {
        return reply.send(await citaService.cancelarPorPaciente(request.params.id, request.pacienteId, request.body));
      } catch (error) {
        if (!error.statusCode) throw error;
        return reply.code(error.statusCode).send({
          error: error.message,
          ...(error.plazoMinimoHoras !== undefined && { plazoMinimoHoras: error.plazoMinimoHoras })
        });
      }
    },
    reprogramar: async (request, reply) => reply.send(await citaService.reprogramar(request.params.id, request.body, request.user.sub)),
    franjasReprogramacion: async (request, reply) => reply.send(await citaService.franjasReprogramacion(request.params.id, request.query.fecha)),
    consultarPorProfesionalYFecha: async (request, reply) => {
      try {
        const { profesionalId, fecha } = request.query;

        const resultado =
          await citaService.consultarPorProfesionalYFecha(
            profesionalId,
            fecha
          );

        return reply.send(resultado);
      } catch (error) {
        const mensaje =
          error.message ||
          "Error al consultar las citas";

        return reply.code(500).send({
          error: mensaje
        });
      }
    },

    exportarCsv: async (request, reply) => {
      try {
        const { nombreArchivo, contenido } = await citaService.exportarCsv(
          request.query.profesionalId,
          request.query.fecha
        );

        return reply
          .header("Content-Type", "text/csv; charset=utf-8")
          .header("Content-Disposition", `attachment; filename="${nombreArchivo}"`)
          .header("Cache-Control", "no-store")
          .header("X-Content-Type-Options", "nosniff")
          .send(contenido);
      } catch (error) {
        return reply.code(error.statusCode || 500).send({
          error: error.message || "Error al exportar las citas"
        });
      }
    },

    agendar: async (request, reply) => {
      try {
        const cita =
          await citaService.agendar(
            request.body
          );

        return reply
          .code(201)
          .send(cita);

      } catch (error) {
        const mensaje =
          error.message ||
          "Error al agendar la cita";

        if (error.statusCode === 409) {
          return reply.code(409).send({ error: mensaje });
        }

        if (
          mensaje.includes(
            "no está disponible"
          ) ||
          mensaje.includes(
            "ya se encuentra reservado"
          )
        ) {
          return reply.code(409).send({
            error: mensaje
          });
        }

        return reply.code(500).send({
          error: mensaje
        });
      }
    },

    confirmar: async (request, reply) => {
      try {
        const { id } = request.params;

        const cita =
          await citaService.confirmar(id, request.user.sub);

        return reply.send(cita);

      } catch (error) {
        const mensaje = error.message || "Error al confirmar la cita";
        if (error.statusCode) return reply.code(error.statusCode).send({ error: mensaje });

        if (
          mensaje.includes(
            "Cita no encontrada"
          )
        ) {
          return reply.code(404).send({
            error: mensaje
          });
        }

        if (
          mensaje.includes(
            "ya se encuentra confirmada"
          ) ||
          mensaje.includes(
            "Solo se pueden confirmar"
          )
        ) {
          return reply.code(409).send({
            error: mensaje
          });
        }

        return reply.code(500).send({
          error: mensaje
        });
      }
    }
  };
}
