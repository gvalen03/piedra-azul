// CR-01: regla de cancelación configurable. La regla vive en el dominio;
// el plazo lo define el administrador y se lee en cada solicitud.

export const MotivoCancelacion = Object.freeze({
  VIAJE: "VIAJE",
  SALUD: "SALUD",
  TRABAJO: "TRABAJO",
  OTRO: "OTRO"
});

export const ETIQUETAS_MOTIVO = Object.freeze({
  VIAJE: "Viaje",
  SALUD: "Salud",
  TRABAJO: "Trabajo",
  OTRO: "Otro"
});

export const PLAZO_POR_DEFECTO_HORAS = 48;
export const PLAZO_MAXIMO_HORAS = 720; // 30 días
export const MAX_DETALLE = 1000;

const errorValidacion = (mensaje, statusCode = 400) =>
  Object.assign(new Error(mensaje), { statusCode });

export function validarPlazo(horas) {
  const valor = horas === null || horas === "" ? NaN : Number(horas);
  if (!Number.isInteger(valor) || valor < 0 || valor > PLAZO_MAXIMO_HORAS) {
    throw errorValidacion(`El plazo debe ser un número entero de horas entre 0 y ${PLAZO_MAXIMO_HORAS}`);
  }
  return valor;
}

// Valor guardado → plazo usable. Un valor dañado no debe bloquear las cancelaciones.
export function plazoDesdeParametro(valor) {
  try {
    return valor === undefined || valor === null ? PLAZO_POR_DEFECTO_HORAS : validarPlazo(valor);
  } catch {
    return PLAZO_POR_DEFECTO_HORAS;
  }
}

export function motivosDisponibles() {
  return Object.values(MotivoCancelacion).map(valor => ({ valor, etiqueta: ETIQUETAS_MOTIVO[valor] }));
}

// Convierte el cuerpo de la petición en { motivo, justificacion }.
// Compatibilidad: { justificacion } (contrato anterior) se trata como motivo «Otro».
export function normalizarSolicitudCancelacion({ motivo, detalle, justificacion } = {}) {
  const motivoFinal = motivo ?? (justificacion !== undefined ? MotivoCancelacion.OTRO : undefined);
  if (!Object.values(MotivoCancelacion).includes(motivoFinal)) {
    throw errorValidacion("Elige el motivo de la cancelación: Viaje, Salud, Trabajo u Otro");
  }

  const texto = (detalle ?? (motivo ? undefined : justificacion))?.trim() || "";
  if (texto.length > MAX_DETALLE) {
    throw errorValidacion(`El motivo no puede superar ${MAX_DETALLE} caracteres`);
  }
  if (motivoFinal === MotivoCancelacion.OTRO && !texto) {
    throw errorValidacion("Si eliges «Otro», escribe el motivo de la cancelación");
  }

  return { motivo: motivoFinal, justificacion: texto || ETIQUETAS_MOTIVO[motivoFinal] };
}

// Horas que faltan para la cita (fecha y hora en Colombia, UTC-5 sin horario de verano).
export function horasHastaCita(fecha, horaInicio, ahora = new Date()) {
  const inicio = new Date(`${String(fecha).slice(0, 10)}T${String(horaInicio).slice(0, 8).padEnd(8, ":00")}-05:00`);
  return (inicio.getTime() - ahora.getTime()) / 3_600_000;
}

export function cumplePlazo(fecha, horaInicio, plazoHoras, ahora = new Date()) {
  return horasHastaCita(fecha, horaInicio, ahora) >= plazoHoras;
}

export function mensajePlazo(plazoHoras) {
  return `Solo puedes cancelar con al menos ${plazoHoras} ${plazoHoras === 1 ? "hora" : "horas"} de anticipación`;
}
