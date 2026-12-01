import { test } from "node:test";
import assert from "node:assert/strict";

import { CitaService } from "./cita.service.js";

test(
  "consultarPorProfesionalYFecha retorna la cantidad y las citas",
  async () => {
    const citaRepository = {
      listarAgendaProfesional: async () => [
        { id: 1 },
        { id: 2 }
      ]
    };

    const service = new CitaService({
      citaRepository,
      disponibilidadService: {},
      eventBus: null
    });

    const resultado =
      await service.consultarPorProfesionalYFecha(
        1,
        "2026-09-28"
      );

    assert.equal(resultado.cantidad, 2);
    assert.equal(resultado.citas.length, 2);
  }
);

test(
  "agendar crea una cita usando la hora final de la franja disponible",
  async () => {
    const citaRepository = {
      existeCitaEnHorario: async () => false,

      guardar: async (cita) => ({
        ...cita,
        id: 1
      })
    };

    const disponibilidadService = {
      obtenerFranjasDisponibles: async () => [
        {
          horaInicio: "09:00",
          horaFin: "09:30"
        }
      ]
    };

    const service = new CitaService({
      citaRepository,
      disponibilidadService,
      eventBus: null
    });

    const cita = await service.agendar({
      pacienteId: 1,
      profesionalId: 1,
      fecha: "2026-09-28",
      horaInicio: "09:00",
      motivo: "Consulta de prueba"
    });

    assert.equal(cita.id, 1);
    assert.equal(cita.horaInicio, "09:00");
    assert.equal(cita.horaFin, "09:30");
    assert.equal(cita.estado, "PROGRAMADA");
  }
);

test(
  "agendar rechaza un horario que no esta disponible",
  async () => {
    const disponibilidadService = {
      obtenerFranjasDisponibles: async () => []
    };

    const service = new CitaService({
      citaRepository: {},
      disponibilidadService,
      eventBus: null
    });

    await assert.rejects(
      () =>
        service.agendar({
          pacienteId: 1,
          profesionalId: 1,
          fecha: "2026-09-28",
          horaInicio: "09:00",
          motivo: "Consulta"
        }),
      /no está disponible/
    );
  }
);

test(
  "agendar rechaza una cita cuando el horario ya esta ocupado",
  async () => {
    const disponibilidadService = {
      obtenerFranjasDisponibles: async () => [
        {
          horaInicio: "09:00",
          horaFin: "09:30"
        }
      ]
    };

    const citaRepository = {
      existeCitaEnHorario: async () => true
    };

    const service = new CitaService({
      citaRepository,
      disponibilidadService,
      eventBus: null
    });

    await assert.rejects(
      () =>
        service.agendar({
          pacienteId: 1,
          profesionalId: 1,
          fecha: "2026-09-28",
          horaInicio: "09:00",
          motivo: "Consulta"
        }),
      /ya se encuentra reservado/
    );
  }
);

test(
  "confirmar cambia una cita programada a confirmada",
  async () => {
    const citaRepository = {
      buscarPorId: async () => ({
        id: 1,
        estado: "PROGRAMADA"
      }),

      actualizarEstado: async (id, estado) => ({
        id,
        estado
      })
    };

    const service = new CitaService({
      citaRepository,
      disponibilidadService: {},
      eventBus: null
    });

    const cita = await service.confirmar(1);

    assert.equal(cita.id, 1);
    assert.equal(cita.estado, "CONFIRMADA");
  }
);

test(
  "confirmar rechaza una cita que ya esta confirmada",
  async () => {
    const citaRepository = {
      buscarPorId: async () => ({
        id: 1,
        estado: "CONFIRMADA"
      })
    };

    const service = new CitaService({
      citaRepository,
      disponibilidadService: {},
      eventBus: null
    });

    await assert.rejects(
      () => service.confirmar(1),
      /ya se encuentra confirmada/
    );
  }
);

test("CR-01: cancelarPorPaciente exige un motivo de la lista y delega con el plazo configurado", async () => {
  const llamadas = [];
  const service = new CitaService({
    citaRepository: { cancelarPorPaciente: async (...args) => { llamadas.push(args); return { id: args[0], estado: "CANCELADA" }; } },
    disponibilidadService: {}, eventBus: null,
    configuracionService: { obtenerPlazoCancelacionHoras: async () => 24 }
  });
  await assert.rejects(() => service.cancelarPorPaciente(1, 2, { motivo: "OTRO", detalle: "   " }), { statusCode: 400 });
  await assert.rejects(() => service.cancelarPorPaciente(1, 2, { motivo: "NO_EXISTE" }), { statusCode: 400 });
  assert.deepEqual(await service.cancelarPorPaciente(1, 2, { motivo: "TRABAJO" }), { id: 1, estado: "CANCELADA" });
  assert.deepEqual(await service.cancelarPorPaciente(1, 2, "  Viaje imprevisto  "), { id: 1, estado: "CANCELADA" });
  assert.deepEqual(llamadas, [
    [1, 2, { motivo: "TRABAJO", justificacion: "Trabajo", plazoHoras: 24 }],
    [1, 2, { motivo: "OTRO", justificacion: "Viaje imprevisto", plazoHoras: 24 }]
  ]);
});

test("CR-01: sin configuración usa 48 horas por defecto", async () => {
  const llamadas = [];
  const service = new CitaService({
    citaRepository: { cancelarPorPaciente: async (...args) => { llamadas.push(args); return { id: 1 }; } },
    disponibilidadService: {}, eventBus: null
  });
  await service.cancelarPorPaciente(1, 2, { motivo: "SALUD" });
  assert.equal(llamadas[0][2].plazoHoras, 48);
});

test("CR-01: si no cumple el plazo, el mensaje muestra el plazo vigente", async () => {
  for (const plazo of [12, 48, 72]) {
    const service = new CitaService({
      citaRepository: {
        cancelarPorPaciente: async () => null,
        buscarPorId: async () => ({ id: 1, paciente_id: 2, estado: "PROGRAMADA" })
      },
      disponibilidadService: {}, eventBus: null,
      configuracionService: { obtenerPlazoCancelacionHoras: async () => plazo }
    });
    await assert.rejects(() => service.cancelarPorPaciente(1, 2, { motivo: "VIAJE" }), error => {
      assert.equal(error.statusCode, 409);
      assert.equal(error.plazoMinimoHoras, plazo);
      assert.match(error.message, new RegExp(`al menos ${plazo} horas`));
      return true;
    });
  }
});

test("CR-01: distingue cita ajena y cita en un estado que no se cancela", async () => {
  const conCita = cita => new CitaService({
    citaRepository: { cancelarPorPaciente: async () => null, buscarPorId: async () => cita },
    disponibilidadService: {}, eventBus: null
  });
  await assert.rejects(() => conCita({ paciente_id: 99, estado: "PROGRAMADA" }).cancelarPorPaciente(1, 2, { motivo: "VIAJE" }), { statusCode: 409, message: /no aparece entre tus citas/ });
  await assert.rejects(() => conCita({ paciente_id: 2, estado: "ATENDIDA" }).cancelarPorPaciente(1, 2, { motivo: "VIAJE" }), /no está programada/);
});

test("obtenerReporteAnual valida el año y delega al repositorio", async () => {
  const llamadas = [];
  const service = new CitaService({
    citaRepository: {
      obtenerReporteAnual: async (...args) => {
        llamadas.push(args);
        return [];
      }
    },
    disponibilidadService: {},
    eventBus: null
  });

  assert.deepEqual(
    await service.obtenerReporteAnual("2026", 18),
    { anio: 2026, profesionales: [] }
  );
  assert.deepEqual(llamadas, [[2026, 18]]);

  for (const anio of [1899, 10000, "20a6", null]) {
    await assert.rejects(
      () => service.obtenerReporteAnual(anio),
      error => error.statusCode === 400
    );
  }
  assert.equal(llamadas.length, 1);
});

test("CR-03: marcarInasistencia publica el evento y devuelve la cita", async () => {
  const eventos = [];
  const service = new CitaService({
    citaRepository: { marcarInasistencia: async (id, profesionalId) => ({ id, profesional_id: profesionalId, estado: "INASISTENCIA" }) },
    disponibilidadService: {}, eventBus: { emit: (...e) => eventos.push(e) }
  });
  const cita = await service.marcarInasistencia(5, 7, "kc-medico1");
  assert.equal(cita.estado, "INASISTENCIA");
  assert.deepEqual(eventos, [["cita.inasistencia", { id: 5, profesional_id: 7, estado: "INASISTENCIA", actor: "kc-medico1" }]]);
});

test("CR-03: marcarInasistencia explica por qué no se puede marcar", async () => {
  const conCita = cita => new CitaService({
    citaRepository: { marcarInasistencia: async () => null, buscarPorId: async () => cita },
    disponibilidadService: {}, eventBus: null
  });
  await assert.rejects(() => conCita(null).marcarInasistencia(5, 7, "m"), { statusCode: 404 });
  await assert.rejects(() => conCita({ profesional_id: 7, estado: "ATENDIDA", fecha: "2020-01-01" }).marcarInasistencia(5, 7, "m"), { statusCode: 409 });
  await assert.rejects(() => conCita({ profesional_id: 7, estado: "PROGRAMADA", fecha: "2999-01-01" }).marcarInasistencia(5, 7, "m"), /del día o de días pasados/);
});
