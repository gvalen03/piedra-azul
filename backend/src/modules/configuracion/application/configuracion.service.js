import {
  motivosDisponibles,
  plazoDesdeParametro,
  validarPlazo
} from "../../citas/domain/politica-cancelacion.js";

export const CLAVE_PLAZO_CANCELACION = "cancelacion.plazo_minimo_horas";

// CR-01: el plazo se lee en cada solicitud, así un cambio del administrador
// aplica de inmediato sin volver a desplegar.
export class ConfiguracionService {
  constructor({ parametrosRepository, eventBus = null }) {
    this.parametrosRepository = parametrosRepository;
    this.eventBus = eventBus;
  }

  async obtenerPlazoCancelacionHoras() {
    const parametro = await this.parametrosRepository.obtener(CLAVE_PLAZO_CANCELACION);
    return plazoDesdeParametro(parametro?.valor);
  }

  async obtenerPoliticaCancelacion() {
    const parametro = await this.parametrosRepository.obtener(CLAVE_PLAZO_CANCELACION);
    return {
      plazoMinimoHoras: plazoDesdeParametro(parametro?.valor),
      motivos: motivosDisponibles(),
      actualizadoPor: parametro?.updated_by ?? null,
      actualizadoEn: parametro?.updated_at ?? null
    };
  }

  async actualizarPlazoCancelacion(horas, actor) {
    const plazo = validarPlazo(horas);
    await this.parametrosRepository.guardar(CLAVE_PLAZO_CANCELACION, plazo, actor);
    this.eventBus?.emit("configuracion.plazo_cancelacion_actualizado", { plazoMinimoHoras: plazo, actor });
    return this.obtenerPoliticaCancelacion();
  }
}
