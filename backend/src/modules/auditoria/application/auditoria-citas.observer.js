// Patrón Observer: suscriptor del bus de eventos de citas.
// CitaService (sujeto) publica eventos sin conocer a sus observadores; este
// observador los traduce en registros de auditoría. Un fallo aquí nunca
// interrumpe la operación de negocio que originó el evento.
import { TipoEvento } from "../domain/tipo-evento.js";

const EVENTOS = Object.freeze({
  "cita.creada": { tipo: TipoEvento.CITA_CREADA, texto: "Cita agendada" },
  "cita.confirmada": { tipo: TipoEvento.CITA_CONFIRMADA, texto: "Cita confirmada" },
  "cita.cancelada": { tipo: TipoEvento.CITA_CANCELADA, texto: "Cita cancelada" },
  "cita.inasistencia": { tipo: TipoEvento.CITA_INASISTENCIA, texto: "Paciente no asistió a la cita" }
});

const fechaTexto = f => f instanceof Date
  ? `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`
  : String(f ?? "").slice(0, 10);

export class AuditoriaCitasObserver {
  constructor({ auditoriaService, logger = console }) {
    this.auditoriaService = auditoriaService;
    this.logger = logger;
  }

  suscribir(eventBus) {
    for (const [evento, { tipo, texto }] of Object.entries(EVENTOS)) {
      eventBus.on(evento, cita => { void this.registrar(tipo, texto, cita); });
    }
    return this;
  }

  async registrar(tipoEvento, texto, cita) {
    if (!cita) return;
    try {
      await this.auditoriaService.registrar({
        tipoEvento,
        descripcion: `${texto} para el ${fechaTexto(cita.fecha)} a las ${String(cita.hora_inicio ?? cita.horaInicio ?? "").slice(0, 5)}`,
        entidadId: String(cita.id),
        realizadoPor: cita.actor || "sistema",
        moduloOrigen: "citas",
        datosAdicionales: JSON.stringify({
          estado: cita.estado,
          motivo: cita.motivo_cancelacion ?? null,
          justificacion: cita.justificacion_cancelacion ?? null
        })
      });
    } catch (error) {
      this.logger.error?.({ err: error, evento: tipoEvento }, "No se pudo auditar el evento de cita");
    }
  }
}
