import { createSignal } from "solid-js";
import { cerrarSesionKeycloak, isKeycloakAuthEnabled, renovarTokenKeycloak } from "../services/keycloak.service.js";
import { crearControlInactividad, CLAVE_ULTIMA_ACTIVIDAD } from "./inactividad.js";

const [user, setUser] = createSignal(null);
const [token, setToken] = createSignal(null);
let renovandoToken = false;

const limpiarDatosLocales = () => {
  setUser(null);
  setToken(null);
  localStorage.removeItem("token");
  localStorage.removeItem("usuario");
  sessionStorage.removeItem(CLAVE_ULTIMA_ACTIVIDAD);
};

let controlInactividad;
const detenerControlInactividad = () => controlInactividad.detener();

const cerrarSesionGlobal = () => {
  detenerControlInactividad();
  limpiarDatosLocales();
  if (isKeycloakAuthEnabled()) cerrarSesionKeycloak();
};

controlInactividad = crearControlInactividad({
  estaAutenticado: () => Boolean(token()),
  alExpirar: cerrarSesionGlobal,
  alRegistrarActividad: () => void renovarSesionActivaSiHaceFalta(),
  almacenamiento: sessionStorage,
  objetivo: window,
  programar: (callback, demora) => window.setTimeout(callback, demora),
  cancelar: temporizador => window.clearTimeout(temporizador)
});

const iniciarControlInactividad = () => controlInactividad.iniciar();

export const actualizarToken = tokenNuevo => {
  if (!tokenNuevo) return;
  setToken(tokenNuevo);
  localStorage.setItem("token", tokenNuevo);
};

export const cerrarSesionPorSeguridad = () => cerrarSesionGlobal();

const tokenExpiraPronto = tokenActual => {
  try {
    const payloadCodificado = tokenActual?.split(".")[1];
    if (!payloadCodificado) return false;
    const base64 = payloadCodificado.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(payloadCodificado.length / 4) * 4, "=");
    const { exp } = JSON.parse(atob(base64));
    return Number.isFinite(exp) && exp * 1000 - Date.now() <= 60 * 1000;
  } catch {
    return false;
  }
};

const renovarSesionActivaSiHaceFalta = async () => {
  if (!isKeycloakAuthEnabled() || renovandoToken || !tokenExpiraPronto(token())) return;

  renovandoToken = true;
  try {
    const tokenNuevo = await renovarTokenKeycloak();
    if (!tokenNuevo) {
      cerrarSesionGlobal();
      return;
    }
    actualizarToken(tokenNuevo);
  } catch {
    cerrarSesionGlobal();
  } finally {
    renovandoToken = false;
  }
};

export function useAuth() {
  const iniciarSesion = (data) => {
    const usuario = {
      usuarioId: data.usuarioId,
      nombre: data.nombre,
      rol: data.rol,
      pacienteId: data.pacienteId,
      profesionalId: data.profesionalId
    };

    setUser(usuario);
    actualizarToken(data.token);

    localStorage.setItem(
      "usuario",
      JSON.stringify(usuario)
    );

    iniciarControlInactividad();
  };

  const cerrarSesion = () => {
    cerrarSesionGlobal();
  };

  const restaurarSesion = () => {
    const tokenGuardado =
      localStorage.getItem("token");

    const usuarioGuardado =
      localStorage.getItem("usuario");

    if (
      !tokenGuardado ||
      !usuarioGuardado
    ) {
      return;
    }

    try {
      const usuario = JSON.parse(usuarioGuardado);
      if (!usuario || typeof usuario.rol !== "string") {
        cerrarSesion();
        return;
      }
      setUser(usuario);
      actualizarToken(tokenGuardado);
      iniciarControlInactividad();
    } catch {
      cerrarSesion();
    }
  };

  const estaAutenticado = () => {
    return Boolean(token());
  };

  return {
    user,
    token,
    iniciarSesion,
    cerrarSesion,
    restaurarSesion,
    detenerControlInactividad,
    estaAutenticado
  };
}
