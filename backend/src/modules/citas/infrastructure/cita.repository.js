import { DisponibilidadRepository }
  from "../../disponibilidad/infrastructure/disponibilidad.repository.js";

import { DisponibilidadService }
  from "../../disponibilidad/application/disponibilidad.service.js";

// HE-06 HU-03: la base de datos impide citas superpuestas; aquí se convierte en un aviso claro.
export function traducirCruceDeHorario(error) {
  if (error?.code !== "23P01") return error;
  const mensaje = error.constraint === "ex_cita_paciente_solapamiento"
    ? "Conflicto de horarios: el paciente ya tiene otra cita en ese horario. Elige otro horario."
    : "El horario seleccionado ya no está disponible. Consulta de nuevo los horarios.";
  return Object.assign(new Error(mensaje), { statusCode: 409 });
}

export class CitaRepository {
  constructor(db) {
    this.db = db;
  }

  // =========================
  // Agenda del médico
  // =========================

  async listarAgendaProfesional(profesionalId, fecha) {
    const result = await this.db.query(
      `
      SELECT
        c.*,
        c.fecha::text AS fecha,
        pe.nombre AS paciente_nombre,
        pe.apellido AS paciente_apellido,
        pe.numero_documento AS paciente_documento,
        pe.tipo_documento AS paciente_tipo_documento,
        pr.tipo_profesional AS profesional_tipo
      FROM citas c
      JOIN pacientes p ON p.id = c.paciente_id
      JOIN personas pe ON pe.id = p.persona_id
      JOIN profesionales pr ON pr.id = c.profesional_id
      WHERE c.profesional_id = $1
        AND c.fecha = $2
      ORDER BY c.hora_inicio ASC
      `,
      [profesionalId, fecha]
    );

    return result.rows;
  }

  // =========================
  // Guardar cita
  // =========================

  async guardar(cita) {
    const client = await this.db.connect();

    try {
      await client.query("BEGIN");

      const profesional = await client.query(
        `
        SELECT id
        FROM profesionales
        WHERE id = $1
          AND activo = TRUE
        FOR UPDATE
        `,
        [cita.profesionalId]
      );

      if (!profesional.rows.length) {
        throw new Error(
          "El médico no está disponible"
        );
      }

      const paciente = await client.query(
        `
        SELECT id
        FROM pacientes
        WHERE id = $1
          AND estado = 'ACTIVO'
        FOR SHARE
        `,
        [cita.pacienteId]
      );

      if (!paciente.rows.length) {
        throw new Error(
          "El paciente no está disponible"
        );
      }

      // Revalidar disponibilidad dentro
      // de la misma transacción.
      const disponibilidadService =
        new DisponibilidadService({
          disponibilidadRepository:
            new DisponibilidadRepository(client),

          citaRepository:
            new CitaRepository(client)
        });

      const franjas =
        await disponibilidadService
          .obtenerFranjasDisponibles({
            profesionalId: cita.profesionalId,
            fecha: cita.fecha
          });

      const horarioDisponible =
        franjas.some(
          (franja) =>
            franja.horaInicio === cita.horaInicio &&
            franja.horaFin === cita.horaFin
        );

      if (!horarioDisponible) {
        throw new Error(
          "El horario seleccionado no está disponible"
        );
      }

      const result = await client.query(
        `
        INSERT INTO citas (
          paciente_id,
          profesional_id,
          fecha,
          hora_inicio,
          hora_fin,
          estado,
          motivo
        )
        VALUES (
          $1,
          $2,
          $3,
          $4,
          $5,
          $6,
          $7
        )
        RETURNING *
        `,
        [
          cita.pacienteId,
          cita.profesionalId,
          cita.fecha,
          cita.horaInicio,
          cita.horaFin,
          cita.estado,
          cita.motivo
        ]
      );

      await client.query("COMMIT");

      return result.rows[0];

    } catch (error) {
      await client.query("ROLLBACK");
      throw traducirCruceDeHorario(error);

    } finally {
      client.release();
    }
  }

  // =========================
  // Buscar por ID
  // =========================

  async buscarPorId(id) {
    const result = await this.db.query(
      `
      SELECT *
      FROM citas
      WHERE id = $1
      LIMIT 1
      `,
      [id]
    );

    return result.rows[0] ?? null;
  }

  // =========================
  // Listar por médico y fecha
  // =========================

  async listarPorProfesionalYFecha(
    profesionalId,
    fecha
  ) {
    const result = await this.db.query(
      `
      SELECT *
      FROM citas
      WHERE profesional_id = $1
        AND fecha = $2
        AND estado <> 'CANCELADA'
      ORDER BY hora_inicio ASC
      `,
      [
        profesionalId,
        fecha
      ]
    );

    return result.rows;
  }

  // RF-07 + CR-03: citas por mes y profesional, separadas por estado.
  // citasPorMes conserva el total (todas las citas) por compatibilidad.
  async obtenerReporteAnual(anio, profesionalId = null) {
    const result = await this.db.query(
      `
      SELECT
        pr.id AS profesional_id,
        pe.nombre,
        pe.apellido,
        EXTRACT(MONTH FROM c.fecha)::integer AS mes,
        COUNT(c.id)::integer AS cantidad,
        COUNT(c.id) FILTER (WHERE c.estado = 'ATENDIDA')::integer AS atendidas,
        COUNT(c.id) FILTER (WHERE c.estado = 'CANCELADA')::integer AS canceladas,
        COUNT(c.id) FILTER (WHERE c.estado = 'INASISTENCIA')::integer AS inasistencias,
        COUNT(c.id) FILTER (WHERE c.estado IN ('PROGRAMADA', 'CONFIRMADA'))::integer AS pendientes
      FROM citas c
      JOIN profesionales pr ON pr.id = c.profesional_id
      JOIN personas pe ON pe.id = pr.persona_id
      WHERE c.fecha >= make_date($1::integer, 1, 1)
        AND c.fecha < make_date($1::integer + 1, 1, 1)
        AND ($2::bigint IS NULL OR c.profesional_id = $2)
      GROUP BY pr.id, pe.nombre, pe.apellido, EXTRACT(MONTH FROM c.fecha)
      ORDER BY pr.id ASC, mes ASC
      `,
      [anio, profesionalId]
    );

    const estados = { atendidas: "atendidas", canceladas: "canceladas", inasistencias: "inasistencias", pendientes: "pendientes" };
    const profesionales = new Map();
    for (const row of result.rows) {
      const profesionalId = Number(row.profesional_id);
      let profesional = profesionales.get(profesionalId);

      if (!profesional) {
        profesional = {
          profesionalId,
          nombre: row.nombre,
          apellido: row.apellido,
          citasPorMes: Array(12).fill(0),
          totalAnual: 0,
          porEstado: Object.fromEntries(Object.keys(estados).map(clave => [clave, Array(12).fill(0)])),
          totalesPorEstado: Object.fromEntries(Object.keys(estados).map(clave => [clave, 0]))
        };
        profesionales.set(profesionalId, profesional);
      }

      const mes = Number(row.mes) - 1;
      const cantidad = Number(row.cantidad);
      profesional.citasPorMes[mes] = cantidad;
      profesional.totalAnual += cantidad;
      for (const [clave, columna] of Object.entries(estados)) {
        const valor = Number(row[columna] ?? 0);
        profesional.porEstado[clave][mes] = valor;
        profesional.totalesPorEstado[clave] += valor;
      }
    }

    return [...profesionales.values()];
  }

  // =========================
  // Verificar horario ocupado
  // =========================

  async existeCitaEnHorario(
    profesionalId,
    fecha,
    horaInicio
  ) {
    const result = await this.db.query(
      `
      SELECT EXISTS (
        SELECT 1
        FROM citas
        WHERE profesional_id = $1
          AND fecha = $2
          AND hora_inicio = $3
          AND estado <> 'CANCELADA'
      ) AS existe
      `,
      [
        profesionalId,
        fecha,
        horaInicio
      ]
    );

    return result.rows[0].existe;
  }

  // =========================
  // Cambio de estado por paciente
  // =========================

  async cambiarEstadoPaciente(
    id,
    pacienteId,
    estado
  ) {
    const result = await this.db.query(
      `
      UPDATE citas
      SET
        estado = $3,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
        AND paciente_id = $2
        AND (
          fecha + hora_inicio
        ) > (
          CURRENT_TIMESTAMP
          AT TIME ZONE 'America/Bogota'
        )
        AND (
          estado = 'PROGRAMADA'
          OR (
            estado = 'CONFIRMADA'
            AND $3 = 'CANCELADA'
          )
        )
      RETURNING *
      `,
      [
        id,
        pacienteId,
        estado
      ]
    );

    return result.rows[0] ?? null;
  }

  async cancelarPorPaciente(id, pacienteId, { motivo, justificacion, plazoHoras }) {
    const result = await this.db.query(
      `
      UPDATE citas
      SET estado = 'CANCELADA',
          motivo_cancelacion = $3,
          justificacion_cancelacion = $4,
          cancelada_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
        AND paciente_id = $2
        AND estado IN ('PROGRAMADA', 'CONFIRMADA')
        AND (fecha + hora_inicio) >= (
          (CURRENT_TIMESTAMP AT TIME ZONE 'America/Bogota')
          + make_interval(hours => $5::integer)
        )
      RETURNING *
      `,
      [id, pacienteId, motivo, justificacion, plazoHoras]
    );
    return result.rows[0] ?? null;
  }

  // HE-06 HU-04: el agendador cancela con motivo y respetando el plazo vigente.
  // Plazo, estado y cambio van en el mismo UPDATE; la auditoría en la misma transacción.
  async cancelarPorAgendador(id, { motivo, justificacion, plazoHoras }, actor) {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        `
        UPDATE citas
        SET estado = 'CANCELADA',
            motivo_cancelacion = $2,
            justificacion_cancelacion = $3,
            cancelada_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
          AND estado IN ('PROGRAMADA', 'CONFIRMADA')
          AND (fecha + hora_inicio) >= (
            (CURRENT_TIMESTAMP AT TIME ZONE 'America/Bogota')
            + make_interval(hours => $4::integer)
          )
        RETURNING *
        `,
        [id, motivo, justificacion, plazoHoras]
      );
      if (!result.rows.length) {
        await client.query("ROLLBACK");
        return null;
      }
      await this.auditar(client, id, actor, "CITA_CANCELADA", JSON.stringify({ motivo, justificacion }));
      await client.query("COMMIT");
      return result.rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // CR-03: marcar «No asistió». La regla va en el WHERE para que sea atómica
  // (cita del profesional, pendiente y del día o de días pasados en Colombia).
  // La auditoría la registra el observador del evento cita.inasistencias.
  async marcarInasistencia(id, profesionalId) {
    const result = await this.db.query(
      `
      UPDATE citas
      SET estado = 'INASISTENCIA',
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
        AND profesional_id = $2
        AND estado IN ('PROGRAMADA', 'CONFIRMADA')
        AND fecha <= (CURRENT_TIMESTAMP AT TIME ZONE 'America/Bogota')::date
      RETURNING *
      `,
      [id, profesionalId]
    );
    return result.rows[0] ?? null;
  }

  // =========================
  // Citas del paciente
  // =========================

  async listarPorPaciente(pacienteId) {
    const result = await this.db.query(
      `
      SELECT
        c.*,
        c.fecha::text AS fecha,
        pe.nombre AS medico_nombre,
        pe.apellido AS medico_apellido
      FROM citas c
      JOIN profesionales pr ON pr.id = c.profesional_id
      JOIN personas pe ON pe.id = pr.persona_id
      WHERE c.paciente_id = $1
      ORDER BY
        c.fecha DESC,
        c.hora_inicio DESC
      `,
      [pacienteId]
    );

    return result.rows;
  }

  // =========================
  // Auditoría
  // =========================

  async auditar(
    client,
    id,
    actor,
    evento,
    detalles = null
  ) {
    await client.query(
      `
      INSERT INTO auditorias (
        tipo_evento,
        descripcion,
        entidad_id,
        realizado_por,
        modulo_origen,
        datos_adicionales
      )
      VALUES (
        $1,
        $2,
        $3,
        $4,
        'CITAS',
        $5
      )
      `,
      [
        evento,
        "Gestión de cita desde agenda",
        String(id),
        actor || "SISTEMA",
        detalles
      ]
    );
  }

  // =========================
  // Actualizar estado
  // =========================

  async actualizarEstado(
    id,
    estado,
    actor
  ) {
    const client = await this.db.connect();

    try {
      await client.query("BEGIN");

      const result = await client.query(
        `
        UPDATE citas
        SET
          estado = $2,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
          AND (
            fecha + hora_inicio
          ) > (
            CURRENT_TIMESTAMP
            AT TIME ZONE 'America/Bogota'
          )
          AND (
            estado = 'PROGRAMADA'
            OR (
              estado = 'CONFIRMADA'
              AND $2 = 'CANCELADA'
            )
          )
        RETURNING *
        `,
        [
          id,
          estado
        ]
      );

      if (!result.rows.length) {
        throw Object.assign(
          new Error(
            "La cita cambió, ya inició o no admite esta acción. Actualiza la agenda."
          ),
          {
            statusCode: 409
          }
        );
      }

      await this.auditar(
        client,
        id,
        actor,
        `CITA_${estado}`
      );

      await client.query("COMMIT");

      return result.rows[0];

    } catch (error) {
      await client.query("ROLLBACK");
      throw error;

    } finally {
      client.release();
    }
  }

  // =========================
  // Reprogramar cita
  // =========================

  async reprogramar(
    id,
    { fecha, horaInicio },
    actor
  ) {
    const client = await this.db.connect();

    const fallo = (mensaje) =>
      Object.assign(
        new Error(mensaje),
        {
          statusCode: 409
        }
      );

    try {
      await client.query("BEGIN");

      const originalResult =
        await client.query(
          `
          SELECT profesional_id
          FROM citas
          WHERE id = $1
          `,
          [id]
        );

      const original =
        originalResult.rows[0];

      if (!original) {
        throw Object.assign(
          new Error(
            "Cita no encontrada"
          ),
          {
            statusCode: 404
          }
        );
      }

      // Mantener el mismo orden de bloqueo
      // utilizado al reservar.
      const medico =
        await client.query(
          `
          SELECT id
          FROM profesionales
          WHERE id = $1
            AND activo = TRUE
          FOR UPDATE
          `,
          [original.profesional_id]
        );

      if (!medico.rows.length) {
        throw fallo(
          "El médico no está disponible"
        );
      }

      const citaResult =
        await client.query(
          `
          SELECT
            *,
            fecha::text AS fecha,
            (
              fecha + hora_inicio
            ) > (
              CURRENT_TIMESTAMP
              AT TIME ZONE 'America/Bogota'
            ) AS futura
          FROM citas
          WHERE id = $1
          FOR UPDATE
          `,
          [id]
        );

      const cita =
        citaResult.rows[0];

      if (
        !cita ||
        !cita.futura ||
        ![
          "PROGRAMADA",
          "CONFIRMADA"
        ].includes(cita.estado)
      ) {
        throw fallo(
          "Solo se pueden reprogramar citas pendientes que aún no han iniciado"
        );
      }

      if (
        cita.fecha === fecha &&
        cita.hora_inicio.slice(0, 5) ===
          horaInicio
      ) {
        throw fallo(
          "Selecciona un horario diferente al actual"
        );
      }

      const paciente =
        await client.query(
          `
          SELECT id
          FROM pacientes
          WHERE id = $1
            AND estado = 'ACTIVO'
          FOR SHARE
          `,
          [cita.paciente_id]
        );

      if (!paciente.rows.length) {
        throw fallo(
          "El paciente no está disponible"
        );
      }

      const disponibilidadService =
        new DisponibilidadService({
          disponibilidadRepository:
            new DisponibilidadRepository(client),

          citaRepository:
            new CitaRepository(client)
        });

      const franjas =
        await disponibilidadService
          .obtenerFranjasDisponibles({
            profesionalId: cita.profesional_id,
            fecha,
            excluirCitaId: id
          });

      const franja =
        franjas.find(
          (item) =>
            item.horaInicio === horaInicio
        );

      if (!franja) {
        throw fallo(
          "El nuevo horario no está disponible. Consulta las franjas nuevamente."
        );
      }

      const result =
        await client.query(
          `
          UPDATE citas
          SET
            fecha = $2,
            hora_inicio = $3,
            hora_fin = $4,
            estado = 'PROGRAMADA',
            updated_at = CURRENT_TIMESTAMP
          WHERE id = $1
          RETURNING *
          `,
          [
            id,
            fecha,
            horaInicio,
            franja.horaFin
          ]
        );

      await this.auditar(
        client,
        id,
        actor,
        "CITA_REPROGRAMADA",
        {
          anterior: {
            fecha: cita.fecha,
            horaInicio:
              cita.hora_inicio
          },
          nuevo: {
            fecha,
            horaInicio
          }
        }
      );

      await client.query("COMMIT");

      return result.rows[0];

    } catch (error) {
      await client.query("ROLLBACK");

      if (error.code === "23505") {
        throw fallo(
          "El nuevo horario ya está reservado"
        );
      }

      throw error;

    } finally {
      client.release();
    }
  }
}
