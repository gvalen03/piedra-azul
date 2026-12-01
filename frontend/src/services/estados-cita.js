// Etiquetas de los estados de una cita, compartidas por todas las vistas.
export const ETIQUETAS_ESTADO = Object.freeze({
  PROGRAMADA: "Programada",
  CONFIRMADA: "Confirmada",
  ATENDIDA: "Atendida",
  CANCELADA: "Cancelada",
  INASISTENCIA: "Inasistencia" // CR-03
});

export const etiquetaEstado = estado => ETIQUETAS_ESTADO[estado] || estado;
export const claseEstado = estado => `estado-${String(estado ?? "").toLowerCase()}`;
