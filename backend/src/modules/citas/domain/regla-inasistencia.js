// CR-03: el médico marca «No asistió» cuando el paciente no llega.
// Solo aplica a citas propias, pendientes (programada o confirmada) y del día o de días pasados.
import { ESTADOS_PENDIENTES } from "./estado-cita.js";

export const hoyEnColombia = (ahora = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(ahora);

const fechaDe = valor => valor instanceof Date
  ? `${valor.getFullYear()}-${String(valor.getMonth() + 1).padStart(2, "0")}-${String(valor.getDate()).padStart(2, "0")}`
  : String(valor ?? "").slice(0, 10);

// Devuelve null si se puede marcar, o el motivo por el que no.
export function motivoNoPuedeMarcarInasistencia(cita, profesionalId, ahora = new Date()) {
  if (!cita || Number(cita.profesional_id) !== Number(profesionalId)) {
    return { statusCode: 404, mensaje: "La cita no existe en tu agenda" };
  }
  if (!ESTADOS_PENDIENTES.includes(cita.estado)) {
    return { statusCode: 409, mensaje: "Solo puedes marcar la inasistencia en citas programadas o confirmadas" };
  }
  if (fechaDe(cita.fecha) > hoyEnColombia(ahora)) {
    return { statusCode: 409, mensaje: "Solo puedes marcar la inasistencia en citas del día o de días pasados" };
  }
  return null;
}
