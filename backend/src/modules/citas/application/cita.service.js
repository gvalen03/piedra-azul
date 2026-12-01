import { Cita } from "../domain/cita.entity.js";
import { EstadoCita } from "../domain/estado-cita.js";
import { motivoNoPuedeMarcarInasistencia } from "../domain/regla-inasistencia.js";
import { serializarCsv } from "../../../shared/csv/csv.js";
import {
  PLAZO_POR_DEFECTO_HORAS,
  mensajePlazo,
  normalizarSolicitudCancelacion
} from "../domain/politica-cancelacion.js";

// HE-09 HU-06: columnas pedidas por la historia de usuario (más el motivo de consulta).
const ENCABEZADOS_CSV = [
  "Fecha",
  "Hora inicio",
  "Hora fin",
  "Paciente",
  "Tipo de documento",
  "Documento",
  "Servicio",
  "Estado",
  "Motivo"
];

const SERVICIO_POR_TIPO = { MEDICO: "Consulta médica", TERAPISTA: "Terapia" };
const ETIQUETA_ESTADO_CSV = {
  PROGRAMADA: "Programada", CONFIRMADA: "Confirmada", ATENDIDA: "Atendida",
  CANCELADA: "Cancelada", INASISTENCIA: "Inasistencia"
};

const esFechaValida = (fecha) => {
  if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return false;
  }

  const [anio, mes, dia] = fecha.split("-").map(Number);
  const fechaUtc = new Date(Date.UTC(anio, mes - 1, dia));

  return fechaUtc.getUTCFullYear() === anio &&
    fechaUtc.getUTCMonth() === mes - 1 &&
    fechaUtc.getUTCDate() === dia;
};

export class CitaService {
  constructor({
    citaRepository,
    disponibilidadService,
    eventBus,
    profesionalRepository,
    configuracionService = null
  }) {
    this.configuracionService = configuracionService;
    this.citaRepository = citaRepository;
    this.disponibilidadService = disponibilidadService;
    this.eventBus = eventBus;
    this.profesionalRepository = profesionalRepository;
  }

  async consultarPorProfesionalYFecha(profesionalId, fecha) {
    const citas =
      await this.citaRepository.listarAgendaProfesional(
        profesionalId,
        fecha
      );

    return {
      cantidad: citas.length,
      citas
    };
  }

  async obtenerReporteAnual(anio, profesionalId = null) {
    const anioValido = Number(anio);
    if (
      !Number.isInteger(anioValido) ||
      anioValido < 1900 ||
      anioValido > 9999
    ) {
      throw Object.assign(
        new Error("El año debe ser un número entero entre 1900 y 9999"),
        { statusCode: 400 }
      );
    }

    const profesionales =
      await this.citaRepository.obtenerReporteAnual(
        anioValido,
        profesionalId
      );

    return {
      anio: anioValido,
      profesionales
    };
  }

  async exportarCsv(profesionalId, fecha) {
    const id = Number(profesionalId);

    if (!Number.isSafeInteger(id) || id <= 0) {
      throw Object.assign(new Error("El profesional es obligatorio"), { statusCode: 400 });
    }

    if (!esFechaValida(fecha)) {
      throw Object.assign(new Error("La fecha debe tener el formato AAAA-MM-DD"), { statusCode: 400 });
    }

    const profesional = await this.profesionalRepository.buscarPorId(id);

    if (!profesional) {
      throw Object.assign(new Error("Profesional no encontrado"), { statusCode: 404 });
    }

    const citas = await this.citaRepository.listarAgendaProfesional(id, fecha);
    const filas = citas
      .filter((cita) => cita.estado !== EstadoCita.CANCELADA)
      .sort((a, b) => String(a.hora_inicio).localeCompare(String(b.hora_inicio)))
      .map((cita) => [
        cita.fecha,
        String(cita.hora_inicio ?? "").slice(0, 5),
        String(cita.hora_fin ?? "").slice(0, 5),
        `${cita.paciente_nombre ?? ""} ${cita.paciente_apellido ?? ""}`.trim(),
        cita.paciente_tipo_documento ?? "CC",
        cita.paciente_documento,
        SERVICIO_POR_TIPO[cita.profesional_tipo ?? profesional.tipo_profesional] ?? "Consulta",
        ETIQUETA_ESTADO_CSV[cita.estado] ?? cita.estado,
        cita.motivo
      ]);

    if (!filas.length) {
      throw Object.assign(new Error("No hay citas para exportar en la fecha seleccionada"), { statusCode: 404 });
    }

    return {
      nombreArchivo: `citas_profesional-${id}_${fecha}.csv`,
      contenido: serializarCsv(ENCABEZADOS_CSV, filas),
      cantidad: filas.length
    };
  }

  async agendar({
    pacienteId,
    profesionalId,
    fecha,
    horaInicio,
    motivo
  }) {
    const franjasDisponibles =
      await this.disponibilidadService
        .obtenerFranjasDisponibles({
          profesionalId,
          fecha
        });

    const franjaSeleccionada =
      franjasDisponibles.find(
        (franja) =>
          franja.horaInicio === horaInicio
      );

    if (!franjaSeleccionada) {
      throw new Error(
        "El horario seleccionado no está disponible"
      );
    }

    const ocupada =
      await this.citaRepository.existeCitaEnHorario(
        profesionalId,
        fecha,
        horaInicio
      );

    if (ocupada) {
      throw new Error(
        "El horario ya se encuentra reservado"
      );
    }

    const cita = new Cita({
      pacienteId,
      profesionalId,
      fecha,
      horaInicio,
      horaFin: franjaSeleccionada.horaFin,
      estado: EstadoCita.PROGRAMADA,
      motivo
    });

    const guardada =
      await this.citaRepository.guardar(cita);

    if (this.eventBus) {
      this.eventBus.emit(
        "cita.creada",
        guardada
      );
    }

    return guardada;
  }

  // HE-06 HU-04: el agendador también indica el motivo y respeta el plazo de cancelación.
  async cancelar(id, actor, solicitud) {
    const { motivo, justificacion } = normalizarSolicitudCancelacion(solicitud);
    const plazoHoras = await this.plazoCancelacionHoras();
    const cita = await this.citaRepository.cancelarPorAgendador(id, { motivo, justificacion, plazoHoras }, actor);
    if (!cita) throw await this.motivoRechazoCancelacion(id, null, plazoHoras);
    this.publicar("cita.cancelada", { ...cita, actor });
    return cita;
  }

  publicar(evento, cita) {
    if (this.eventBus && cita) this.eventBus.emit(evento, cita);
  }

  async plazoCancelacionHoras() {
    return this.configuracionService
      ? this.configuracionService.obtenerPlazoCancelacionHoras()
      : PLAZO_POR_DEFECTO_HORAS;
  }

  // CR-01: el plazo es configurable y el motivo se elige de una lista.
  // La verificación del plazo y el cambio de estado van en el mismo UPDATE (atómico).
  async cancelarPorPaciente(id, pacienteId, solicitud) {
    const { motivo, justificacion } = normalizarSolicitudCancelacion(
      typeof solicitud === "string" ? { justificacion: solicitud } : solicitud
    );
    const plazoHoras = await this.plazoCancelacionHoras();
    const cita = await this.citaRepository.cancelarPorPaciente(id, pacienteId, { motivo, justificacion, plazoHoras });
    if (!cita) throw await this.motivoRechazoCancelacion(id, pacienteId, plazoHoras);
    this.publicar("cita.cancelada", { ...cita, actor: `paciente:${pacienteId}` });
    return cita;
  }

  async motivoRechazoCancelacion(id, pacienteId, plazoHoras) {
    const fallo = (mensaje, statusCode) => Object.assign(new Error(mensaje), { statusCode, plazoMinimoHoras: plazoHoras });
    const actual = this.citaRepository.buscarPorId ? await this.citaRepository.buscarPorId(id) : null;
    if (!actual && pacienteId === null) return fallo("Cita no encontrada", 404);
    if (actual && pacienteId !== null && Number(actual.paciente_id) !== Number(pacienteId)) return fallo("No puedes cancelar esta cita porque no aparece entre tus citas", 409);
    if (actual && !["PROGRAMADA", "CONFIRMADA"].includes(actual.estado)) {
      return fallo("Esta cita ya no se puede cancelar porque no está programada ni confirmada", 409);
    }
    return fallo(`${mensajePlazo(plazoHoras)}. Esta cita ya no cumple el plazo vigente.`, 409);
  }

  // CR-03: el médico marca que el paciente no llegó a la cita.
  async marcarInasistencia(id, profesionalId, actor) {
    const cita = await this.citaRepository.marcarInasistencia(id, profesionalId);
    if (!cita) {
      const actual = await this.citaRepository.buscarPorId(id);
      const motivo = motivoNoPuedeMarcarInasistencia(actual, profesionalId) ??
        { statusCode: 409, mensaje: "La cita cambió. Actualiza tu agenda." };
      throw Object.assign(new Error(motivo.mensaje), { statusCode: motivo.statusCode });
    }
    this.publicar("cita.inasistencia", { ...cita, actor });
    return cita;
  }

  async reprogramar(id, datos, actor) {
    return this.citaRepository.reprogramar(id, datos, actor);
  }

  async franjasReprogramacion(id, fecha) {
    const cita = await this.citaRepository.buscarPorId(id);
    if (!cita) throw Object.assign(new Error("Cita no encontrada"), { statusCode: 404 });
    if (!["PROGRAMADA", "CONFIRMADA"].includes(cita.estado)) throw Object.assign(new Error("La cita ya no admite reprogramación"), { statusCode: 409 });
    return this.disponibilidadService.obtenerFranjasDisponibles({ profesionalId: cita.profesional_id, fecha, excluirCitaId: id });
  }

    async confirmar(id, actor) {
    const cita =
      await this.citaRepository.buscarPorId(id);

    if (!cita) {
      throw new Error("Cita no encontrada");
    }

    if (cita.estado === EstadoCita.CONFIRMADA) {
      throw new Error(
        "La cita ya se encuentra confirmada"
      );
    }

    if (cita.estado !== EstadoCita.PROGRAMADA) {
      throw new Error(
        "Solo se pueden confirmar citas programadas"
      );
    }

    const actualizada =
      await this.citaRepository.actualizarEstado(
        id,
        EstadoCita.CONFIRMADA,
        actor
      );

    if (this.eventBus) {
      this.eventBus.emit(
        "cita.confirmada",
        actualizada
      );
    }

    return actualizada;
  }
}
