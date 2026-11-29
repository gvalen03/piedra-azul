import { PacienteBuilder } from "./paciente.builder.js";
import { EstadoPaciente } from "./estado-paciente.js";

// Factory + Builder: la fábrica decide las reglas iniciales del registro
// (estado ACTIVO, opcionales en null) y delega el armado paso a paso del
// objeto Paciente en PacienteBuilder.
export class PacienteFactory {
  static crearDesdeDTO(dto) {
    return new PacienteBuilder(dto.nombre, dto.apellido, dto.numeroDocumento, dto.telefono, dto.genero)
      .fechaNacimiento(dto.fechaNacimiento)
      .email(dto.email ?? null)
      .direccion(dto.direccion ?? null)
      .eps(dto.eps ?? null)
      .estado(EstadoPaciente.ACTIVO)
      .build();
  }
}
