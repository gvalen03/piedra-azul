export const EstadoCita = Object.freeze({
  PROGRAMADA: "PROGRAMADA",
  CONFIRMADA: "CONFIRMADA",
  ATENDIDA: "ATENDIDA",
  CANCELADA: "CANCELADA",
  NO_ASISTIO: "NO_ASISTIO"
});

export const ESTADOS_PENDIENTES = Object.freeze([EstadoCita.PROGRAMADA, EstadoCita.CONFIRMADA]);
