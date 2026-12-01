export const DURACION_INACTIVIDAD_MS = 15 * 60 * 1000;
export const CLAVE_ULTIMA_ACTIVIDAD = "piedra-azul.ultima-actividad";

const eventosActividad = ["pointerdown", "keydown", "scroll", "touchstart"];

export function crearControlInactividad({
  estaAutenticado,
  alExpirar,
  alRegistrarActividad = () => {},
  almacenamiento = sessionStorage,
  objetivo = window,
  ahora = () => Date.now(),
  programar = (callback, demora) => setTimeout(callback, demora),
  cancelar = temporizador => clearTimeout(temporizador)
}) {
  let temporizador;
  let activo = false;

  const programarCierre = restante => {
    cancelar(temporizador);
    temporizador = programar(alExpirar, restante);
  };

  const registrarActividad = () => {
    if (!estaAutenticado()) return;

    const ultimaActividad = Number(almacenamiento.getItem(CLAVE_ULTIMA_ACTIVIDAD));
    const instanteActual = ahora();
    if (ultimaActividad && instanteActual - ultimaActividad >= DURACION_INACTIVIDAD_MS) {
      alExpirar();
      return;
    }

    almacenamiento.setItem(CLAVE_ULTIMA_ACTIVIDAD, String(instanteActual));
    programarCierre(DURACION_INACTIVIDAD_MS);
    alRegistrarActividad();
  };

  const iniciar = () => {
    if (!estaAutenticado()) return;

    if (!activo) {
      eventosActividad.forEach(evento => objetivo.addEventListener(evento, registrarActividad, { passive: true }));
      activo = true;
    }

    const ultimaActividad = Number(almacenamiento.getItem(CLAVE_ULTIMA_ACTIVIDAD));
    const restante = ultimaActividad
      ? DURACION_INACTIVIDAD_MS - (ahora() - ultimaActividad)
      : DURACION_INACTIVIDAD_MS;

    if (restante <= 0) {
      alExpirar();
      return;
    }

    if (ultimaActividad) programarCierre(restante);
    else registrarActividad();
  };

  const detener = () => {
    cancelar(temporizador);
    temporizador = undefined;

    if (!activo) return;
    eventosActividad.forEach(evento => objetivo.removeEventListener(evento, registrarActividad));
    activo = false;
  };

  return { iniciar, detener };
}
