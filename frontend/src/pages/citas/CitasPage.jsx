import "../../styles/modules/citas.css";

import { A, useNavigate } from "@solidjs/router";
import { createMemo, createSignal, onCleanup, onMount, For, Show } from "solid-js";

import { useAuth } from "../../stores/auth.store.js";
import { apiJson } from "../../services/api-json.js";
import { descargarCsvAgenda } from "../../services/descarga-csv.js";

import RegistroPaciente
  from "../../components/pacientes/RegistroPaciente.jsx";

import ReprogramarCita
  from "../../components/citas/ReprogramarCita.jsx";

import ReporteCitas
  from "../../components/reportes/ReporteCitas.jsx";
import Paginacion from "../../components/common/Paginacion.jsx";

const TAMANO_PAGINA_BUSQUEDA = 5;
const hoyColombia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
const fechaMinima = () => {
  const fecha = new Date(`${hoyColombia()}T12:00:00`);
  fecha.setDate(fecha.getDate() + 1);
  return fecha.toISOString().slice(0, 10);
};

function CitasPage() {
  const auth = useAuth();
  const navigate = useNavigate();

  const [documentoPaciente, setDocumentoPaciente] =
    createSignal("");

  const [paciente, setPaciente] =
    createSignal(null);

  const [pacientes, setPacientes] =
    createSignal([]);

  const [paginaPacientes, setPaginaPacientes] = createSignal(1);
  const [paginaProfesionales, setPaginaProfesionales] = createSignal(1);

  const [historialPaciente, setHistorialPaciente] =
    createSignal([]);

  const [cargandoHistorialPaciente, setCargandoHistorialPaciente] =
    createSignal(false);

  const [errorHistorialPaciente, setErrorHistorialPaciente] =
    createSignal("");

  const [medicos, setMedicos] =
    createSignal([]);

  const [busquedaProfesional, setBusquedaProfesional] =
    createSignal("");

  const [profesionalId, setProfesionalId] =
    createSignal("");

  const [fecha, setFecha] =
    createSignal("");

  const [franjas, setFranjas] =
    createSignal([]);

  const [horaInicio, setHoraInicio] =
    createSignal("");

  const [motivo, setMotivo] =
    createSignal("");

  const [horariosConsultados, setHorariosConsultados] =
    createSignal(false);

  const [consultandoDisponibilidad, setConsultandoDisponibilidad] =
    createSignal(false);

  const [mensaje, setMensaje] =
    createSignal("");

  const [esError, setEsError] =
    createSignal(false);

  const [ocupado, setOcupado] =
    createSignal(false);

  const [guardando, setGuardando] =
    createSignal(false);

  const [consultandoCitas, setConsultandoCitas] =
    createSignal(false);

  const [citas, setCitas] =
    createSignal([]);

  const [cantidadCitas, setCantidadCitas] =
    createSignal(0);

  const [vista, setVista] =
    createSignal("citas");

  const [cancelarId, setCancelarId] =
    createSignal(null);

  const [reprogramarId, setReprogramarId] =
    createSignal(null);

  let temporizadorConsultaCitas;
  let temporizadorConsultaDisponibilidad;
  let solicitudCitas = 0;
  let solicitudDisponibilidad = 0;

  const profesionalesEncontrados = createMemo(() => {
    const termino = busquedaProfesional().trim().toLocaleLowerCase();

    return medicos()
      .filter((profesional) =>
        `${profesional.nombre} ${profesional.apellido}`
          .toLocaleLowerCase()
          .includes(termino)
      );
  });

  const totalPaginasProfesionales = createMemo(() =>
    Math.max(1, Math.ceil(profesionalesEncontrados().length / TAMANO_PAGINA_BUSQUEDA))
  );

  const profesionalesPaginados = createMemo(() => {
    const pagina = Math.min(paginaProfesionales(), totalPaginasProfesionales());
    const inicio = (pagina - 1) * TAMANO_PAGINA_BUSQUEDA;
    return profesionalesEncontrados().slice(inicio, inicio + TAMANO_PAGINA_BUSQUEDA);
  });

  const pacientesEncontrados = createMemo(() => {
    const termino = documentoPaciente().trim().toLocaleLowerCase();

    return pacientes().filter((registro) =>
      `${registro.nombre} ${registro.apellido} ${registro.numero_documento} ${registro.email || ""}`
        .toLocaleLowerCase()
        .includes(termino)
    );
  });

  const totalPaginasPacientes = createMemo(() =>
    Math.max(1, Math.ceil(pacientesEncontrados().length / TAMANO_PAGINA_BUSQUEDA))
  );

  const pacientesPaginados = createMemo(() => {
    const pagina = Math.min(paginaPacientes(), totalPaginasPacientes());
    const inicio = (pagina - 1) * TAMANO_PAGINA_BUSQUEDA;
    return pacientesEncontrados().slice(inicio, inicio + TAMANO_PAGINA_BUSQUEDA);
  });

  // =========================
  // Utilidades
  // =========================

  const pendiente = (cita) => {
    return (
      cita.estado === "PROGRAMADA" &&
      new Date(
        `${cita.fecha.slice(0, 10)}T${cita.hora_inicio.slice(0, 8)}-05:00`
      ) > new Date()
    );
  };

  const ejecutar = async (accion) => {
    if (ocupado()) return;

    setOcupado(true);
    setMensaje("");
    setEsError(false);

    try {
      await accion();
    } catch (error) {
      setEsError(true);
      setMensaje(
        error.message ||
        "Ocurrió un error inesperado."
      );
    } finally {
      setOcupado(false);
    }
  };

  // =========================
  // Médicos
  // =========================

  const cargarMedicos = async () => {
    const data = await apiJson("/profesionales");

    setMedicos(
      data.filter((medico) => medico.activo)
    );
  };

  const cargarPacientes = async () => {
    setPacientes(await apiJson("/pacientes"));
  };

  onMount(() => {
    ejecutar(async () => {
      await Promise.all([cargarMedicos(), cargarPacientes()]);
    });
  });

  onCleanup(() => {
    clearTimeout(temporizadorConsultaCitas);
    clearTimeout(temporizadorConsultaDisponibilidad);
  });

  // =========================
  // Validaciones
  // =========================

  const validarSeleccion = () => {
    if (!profesionalId() || !fecha()) {
      throw new Error(
        "Selecciona un profesional y una fecha."
      );
    }

    if (fecha() < fechaMinima()) {
      throw new Error("Selecciona una fecha futura.");
    }
  };

  // =========================
  // Citas
  // =========================

  const cargarCitas = async () => {
    validarSeleccion();

    const solicitud = ++solicitudCitas;

    setConsultandoCitas(true);
    setCitas([]);
    setCantidadCitas(0);

    try {
      const data = await apiJson(
        `/citas?profesionalId=${profesionalId()}&fecha=${fecha()}`
      );

      if (solicitud === solicitudCitas) {
        setCitas(data.citas);
        setCantidadCitas(data.cantidad);
      }
    } finally {
      if (solicitud === solicitudCitas) {
        setConsultandoCitas(false);
      }
    }
  };

  const limpiarFranjas = () => {
    setFranjas([]);
    setHoraInicio("");
    setHorariosConsultados(false);
  };

  const limpiarSeleccion = () => {
    solicitudCitas += 1;
    solicitudDisponibilidad += 1;
    setConsultandoCitas(false);
    setConsultandoDisponibilidad(false);
    limpiarFranjas();
    setCitas([]);
    setCantidadCitas(0);
    setCancelarId(null);
    setReprogramarId(null);
  };

  const programarConsultaCitas = () => {
    clearTimeout(temporizadorConsultaCitas);

    if (!profesionalId() || !fecha()) return;

    temporizadorConsultaCitas = setTimeout(() => {
      cargarCitas().catch((error) => {
        setEsError(true);
        setMensaje(error.message || "No se pudieron consultar las citas.");
      });
    }, 250);
  };

  const cargarFranjas = async () => {
    validarSeleccion();

    const solicitud = ++solicitudDisponibilidad;
    setConsultandoDisponibilidad(true);
    limpiarFranjas();

    try {
      const data = await apiJson(
        `/disponibilidad/franjas?profesionalId=${profesionalId()}&fecha=${fecha()}`
      );

      if (solicitud === solicitudDisponibilidad) {
        setFranjas(data);
        setHorariosConsultados(true);
      }
    } finally {
      if (solicitud === solicitudDisponibilidad) {
        setConsultandoDisponibilidad(false);
      }
    }
  };

  const programarConsultaFranjas = () => {
    clearTimeout(temporizadorConsultaDisponibilidad);

    if (!profesionalId() || !fecha() || fecha() < fechaMinima()) return;

    temporizadorConsultaDisponibilidad = setTimeout(() => {
      cargarFranjas().catch((error) => {
        setEsError(true);
        setMensaje(error.message || "No se pudieron consultar los horarios disponibles.");
      });
    }, 250);
  };

  // =========================
  // Paciente
  // =========================

  const buscarPacientes = () => {
    setPaciente(null);
    setHistorialPaciente([]);
    setErrorHistorialPaciente("");
    setPaginaPacientes(1);
  };

  const seleccionarPaciente = (seleccionado) => {
    if (seleccionado.estado !== "ACTIVO") {
      setMensaje("El paciente está inactivo. Contacta al administrador.");
      setEsError(true);
      return;
    }

    setPaciente(seleccionado);
    setDocumentoPaciente(seleccionado.numero_documento);
    setMensaje("");
    setEsError(false);

    cargarHistorialPaciente(seleccionado);
  };

  const cargarHistorialPaciente = async (seleccionado) => {
    setCargandoHistorialPaciente(true);
    setHistorialPaciente([]);
    setErrorHistorialPaciente("");

    try {
      const data = await apiJson(`/pacientes/${seleccionado.id}/citas`);

      if (paciente()?.id === seleccionado.id) {
        setHistorialPaciente(data.citas);
      }
    } catch (error) {
      if (paciente()?.id === seleccionado.id) {
        setErrorHistorialPaciente(error.message);
      }
    } finally {
      if (paciente()?.id === seleccionado.id) {
        setCargandoHistorialPaciente(false);
      }
    }
  };

  const seleccionarProfesional = (seleccionado) => {
    setProfesionalId(String(seleccionado.id));
    setBusquedaProfesional(
      `${seleccionado.nombre} ${seleccionado.apellido}`
    );
    limpiarSeleccion();
    programarConsultaCitas();
    programarConsultaFranjas();
  };

  // =========================
  // Disponibilidad
  // =========================

  const consultarCitas = () =>
    ejecutar(cargarCitas);

  const exportarCitasCsv = () =>
    ejecutar(async () => {
      validarSeleccion();
      await descargarCsvAgenda({
        profesionalId: profesionalId(),
        fecha: fecha()
      });
      setMensaje("Descarga del CSV iniciada.");
    });

  // =========================
  // Actualizar agenda
  // =========================

  const refrescarTrasCambio = async (texto) => {
    limpiarFranjas();

    setCancelarId(null);
    setReprogramarId(null);

    setMensaje(texto);
    setEsError(false);

    try {
      await cargarCitas();
    } catch (error) {
      setEsError(true);

      setMensaje(
        `${texto} No se pudo actualizar la agenda: ${error.message}`
      );
    }
  };

  // =========================
  // Cancelar cita
  // =========================

  const cancelarCita = (id) =>
    ejecutar(async () => {
      await apiJson(
        `/citas/${id}/cancelar`,
        {
          method: "PATCH"
        }
      );

      await refrescarTrasCambio(
        "Cita cancelada. El horario vuelve a estar disponible."
      );
    });

  // =========================
  // Agendar cita
  // =========================

  const agendarCita = () =>
    ejecutar(async () => {
      validarSeleccion();

      if (!paciente()) {
        throw new Error(
          "Busca o registra primero al paciente."
        );
      }

      if (!horaInicio()) {
        throw new Error(
          "Selecciona un horario disponible."
        );
      }

      setGuardando(true);

      try {
        await apiJson(
          "/citas",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              pacienteId: Number(
                paciente().id
              ),
              profesionalId: Number(
                profesionalId()
              ),
              fecha: fecha(),
              horaInicio: horaInicio(),
              motivo:
                motivo().trim() || null
            })
          }
        );

        setMotivo("");

        await refrescarTrasCambio(
          "Cita agendada correctamente."
        );
      } catch (error) {
        limpiarFranjas();
        throw error;
      } finally {
        setGuardando(false);
      }
    });

  // =========================
  // Sesión
  // =========================

  const cerrarSesion = () => {
    auth.cerrarSesion();

    navigate("/", {
      replace: true
    });
  };

  // =========================
  // Vista
  // =========================

  return (
    <main class="citas-page">
      <header class="citas-header">
        <A
          class="citas-brand"
          href="/citas"
        >
          <span aria-hidden="true">
            ✚
          </span>

          PiedraAzul
        </A>

        <div class="citas-header-actions">
          <span class="citas-area">
            Agenda médica
          </span>

          <button
            type="button"
            class="btn citas-btn-outline"
            disabled={ocupado()}
            onClick={cerrarSesion}
          >
            Cerrar sesión
          </button>
        </div>
      </header>

      <div class="citas-content">
        <div class="citas-heading">
          <p class="citas-eyebrow">
            ATENCIÓN Y BIENESTAR
          </p>

          <h1>
            Gestión de citas
          </h1>

          <p>
            Organiza cada encuentro, cuida cada detalle.
          </p>
        </div>

        <nav class="agendador-tabs" aria-label="Secciones del agendador">
          <button class="btn citas-btn-outline" disabled={ocupado()} aria-pressed={vista() === "citas"} onClick={() => setVista("citas")}>Gestión de citas</button>
          <button class="btn citas-btn-outline" disabled={ocupado()} aria-pressed={vista() === "pacientes"} onClick={() => setVista("pacientes")}>Registrar paciente</button>
          <button class="btn citas-btn-outline" disabled={ocupado()} aria-pressed={vista() === "reporte"} onClick={() => setVista("reporte")}>Reporte de citas</button>
        </nav>
        <Show when={mensaje()}>
          <div
            class="citas-notice"
            classList={{ "is-error": esError() }}
            role={esError() ? "alert" : "status"}
            aria-live="polite"
          >
            {mensaje()}
          </div>
        </Show>

        <Show when={esError()}><button class="btn citas-btn-outline" disabled={ocupado()} onClick={() => ejecutar(async () => { await cargarMedicos(); if (profesionalId() && fecha()) await cargarCitas(); })}>Actualizar datos</button></Show>
        <Show when={ocupado()}><p role="status">Procesando…</p></Show>
        <Show when={vista() === "pacientes"}><RegistroPaciente onBusy={setOcupado} onCancel={() => setVista("citas")} onRegistered={p => { setPaciente(p); setDocumentoPaciente(p.numero_documento); setProfesionalId(""); setBusquedaProfesional(""); setFecha(""); limpiarSeleccion(); setVista("citas"); setEsError(false); setMensaje("Paciente registrado y seleccionado. Ahora elige un profesional y una fecha futura."); }} /></Show>
        <Show when={vista() === "reporte"}><ReporteCitas descripcion="Citas de todos los profesionales en cada mes del año elegido." /></Show>
        <Show when={vista() === "citas"}>
          <fieldset class="agendador-workspace" disabled={ocupado()}>
            <div class="citas-layout">
              <section
                class="citas-card"
                aria-labelledby="nueva-cita"
              >
                <div class="citas-card-heading">
                  <span
                    class="citas-icon"
                    aria-hidden="true"
                  >
                    ＋
                  </span>

                  <div>
                    <h2 id="nueva-cita">
                      Agendar una cita
                    </h2>

                    <p>
                      Encuentra al paciente y elige un horario.
                    </p>
                  </div>
                </div>

                <div class="citas-step">
                  <h3>
                    <span>01</span>
                    Paciente
                  </h3>

                  <label for="documentoPaciente">
                    Buscar paciente
                  </label>

                  <div class="citas-reactive-search">
                    <input
                      id="documentoPaciente"
                      class="form-input"
                      type="search"
                      autocomplete="off"
                      placeholder="Nombre, correo o documento"
                      value={documentoPaciente()}
                      onInput={(event) => {
                        const valor = event.target.value;
                        setDocumentoPaciente(valor);
                        buscarPacientes();
                      }}
                    />
                  </div>

                  <Show when={pacientesPaginados().length > 0 && !paciente()}>
                    <ul class="citas-search-results" aria-label="Pacientes encontrados">
                      <For each={pacientesPaginados()}>
                        {(encontrado) => (
                          <li>
                            <button
                              type="button"
                              onClick={() => seleccionarPaciente(encontrado)}
                            >
                              <strong>{encontrado.nombre} {encontrado.apellido}</strong>
                              <span>{encontrado.numero_documento} · {encontrado.email || "Sin correo"}</span>
                              <small>{encontrado.estado === "ACTIVO" ? "Activo" : "Inactivo"}</small>
                            </button>
                          </li>
                        )}
                      </For>
                    </ul>
                    <Paginacion
                      etiqueta="Paginación de pacientes"
                      pagina={Math.min(paginaPacientes(), totalPaginasPacientes())}
                      totalPaginas={totalPaginasPacientes()}
                      onCambiar={setPaginaPacientes}
                    />
                  </Show>

                  <Show when={documentoPaciente().trim() && !pacientesEncontrados().length && !paciente()}>
                    <small class="citas-search-status">No se encontraron pacientes.</small>
                  </Show>

                  <button class="btn citas-btn-outline agendador-register" type="button" onClick={() => setVista("pacientes")}>Registrar un nuevo paciente</button>
                  <Show when={paciente()}>
                    <div class="citas-patient">
                      <span aria-hidden="true">
                        ✓
                      </span>

                      <div>
                        <small>
                          Paciente seleccionado
                        </small>

                        <strong>
                          {paciente().nombre}{" "}
                          {paciente().apellido}
                        </strong>
                      </div>
                    </div>
                  </Show>

                  <Show when={paciente()}>
                    <section class="citas-patient-history" aria-live="polite">
                      <div>
                        <small>HISTORIAL DE CITAS</small>
                        <strong>Citas registradas del paciente</strong>
                      </div>

                      <Show when={cargandoHistorialPaciente()}>
                        <p>Consultando historial…</p>
                      </Show>

                      <Show when={errorHistorialPaciente()}>
                        <p class="citas-history-error">{errorHistorialPaciente()}</p>
                      </Show>

                      <Show when={!cargandoHistorialPaciente() && !errorHistorialPaciente() && !historialPaciente().length}>
                        <p>Este paciente aún no tiene citas registradas.</p>
                      </Show>

                      <Show when={historialPaciente().length > 0}>
                        <ul>
                          <For each={historialPaciente()}>
                            {(cita) => (
                              <li>
                                <strong>{cita.fecha?.slice(0, 10)} · {cita.hora_inicio?.slice(0, 5)}</strong>
                                <span>{cita.medico_nombre} {cita.medico_apellido} · {cita.estado}</span>
                              </li>
                            )}
                          </For>
                        </ul>
                      </Show>
                    </section>
                  </Show>
                </div>

                <div class="citas-step">
                  <h3>
                    <span>02</span>
                    Fecha y disponibilidad
                  </h3>

                  <div class="citas-fields">
                    <div>
                      <label for="profesional">
                        Profesional
                      </label>

                      <input
                        id="profesional"
                        class="form-input"
                        type="search"
                        autocomplete="off"
                        placeholder="Nombre del profesional"
                        value={busquedaProfesional()}
                        onInput={(event) => {
                          setBusquedaProfesional(event.target.value);
                          setProfesionalId("");
                          setPaginaProfesionales(1);
                          limpiarSeleccion();
                        }}
                      />

                      <Show when={profesionalesPaginados().length > 0 && !profesionalId()}>
                        <ul class="citas-search-results" aria-label="Profesionales encontrados">
                          <For each={profesionalesPaginados()}>
                            {(profesional) => (
                              <li>
                                <button
                                  type="button"
                                  onClick={() => seleccionarProfesional(profesional)}
                                >
                                  <strong>{profesional.nombre} {profesional.apellido}</strong>
                                  <span>Profesional activo</span>
                                </button>
                              </li>
                            )}
                          </For>
                        </ul>
                        <Paginacion
                          etiqueta="Paginación de profesionales"
                          pagina={Math.min(paginaProfesionales(), totalPaginasProfesionales())}
                          totalPaginas={totalPaginasProfesionales()}
                          onCambiar={setPaginaProfesionales}
                        />
                      </Show>

                      <Show when={busquedaProfesional().trim() && !profesionalId() && !profesionalesEncontrados().length}>
                        <small class="citas-search-status">No se encontraron profesionales activos.</small>
                      </Show>
                    </div>

                    <div>
                      <label for="fechaCita">
                        Fecha de la cita
                      </label>

                      <input
                        id="fechaCita"
                        class="form-input"
                        type="date"
                        value={fecha()}
                        min={fechaMinima()}
                        onInput={(event) => {
                          setFecha(
                            event.target.value
                          );
                          limpiarSeleccion();
                          programarConsultaCitas();
                          programarConsultaFranjas();
                        }}
                      />
                    </div>
                  </div>

                  <Show when={consultandoDisponibilidad()}>
                    <p class="citas-search-status" role="status">Consultando horarios disponibles…</p>
                  </Show>

                  <Show when={horariosConsultados() && !consultandoDisponibilidad() && franjas().length === 0}>
                    <p class="citas-notice" role="status">No hay horarios disponibles para este médico en la fecha seleccionada. Prueba con otra fecha o con otro médico.</p>
                  </Show>
                  <Show when={franjas().length > 0}>
                    <fieldset class="citas-slots">
                      <legend>
                        Selecciona un horario
                      </legend>

                      <div>
                        <For each={franjas()}>
                          {(franja) => (
                            <button
                              type="button"
                              class="citas-slot"
                              classList={{
                                "is-selected":
                                  horaInicio() ===
                                  franja.horaInicio
                              }}
                              aria-pressed={
                                horaInicio() ===
                                franja.horaInicio
                              }
                              onClick={() =>
                                setHoraInicio(
                                  franja.horaInicio
                                )
                              }
                            >
                              {franja.horaInicio.slice(
                                0,
                                5
                              )}
                              {" – "}
                              {franja.horaFin.slice(
                                0,
                                5
                              )}
                            </button>
                          )}
                        </For>
                      </div>
                    </fieldset>
                  </Show>
                </div>

                <div class="citas-step citas-step-last">
                  <h3>
                    <span>03</span>
                    Detalles de la consulta
                  </h3>

                  <label for="motivo">
                    Motivo{" "}
                    <span class="citas-optional">
                      (opcional)
                    </span>
                  </label>

                  <textarea
                    id="motivo"
                    class="form-input"
                    rows="3"
                    placeholder="Describe brevemente el motivo de la cita…"
                    value={motivo()}
                    onInput={(event) =>
                      setMotivo(
                        event.target.value
                      )
                    }
                  />
                </div>

                <div class="citas-submit">
                  <p>
                    Verifica los datos antes de agendar.
                  </p>

                  <button
                    type="button"
                    class="btn btn-primary"
                    onClick={agendarCita}
                    disabled={guardando()}
                  >
                    {guardando()
                      ? "Agendando..."
                      : "Agendar cita"}

                    <span aria-hidden="true">
                      →
                    </span>
                  </button>
                </div>
              </section>

              <aside
                class="citas-card citas-agenda"
                aria-labelledby="agenda-title"
              >
                <div class="citas-card-heading">
                  <span
                    class="citas-icon"
                    aria-hidden="true"
                  >
                    ☷
                  </span>

                  <div>
                    <h2 id="agenda-title">
                      Citas del profesional
                    </h2>

                    <p>
                      Consulta la agenda de la fecha elegida.
                    </p>
                  </div>
                </div>

                <div class="citas-agenda-body">
                  <div class="citas-count">
                    <div>
                      <small>
                        CITAS CARGADAS
                      </small>

                      <strong>
                        {cantidadCitas()}
                      </strong>
                    </div>

                    <span class="citas-date">
                      {fecha()
                        ? new Date(
                          fecha() +
                          "T12:00:00"
                        ).toLocaleDateString(
                          "es-CO",
                          {
                            day: "numeric",
                            month: "short",
                            year: "numeric"
                          }
                        )
                        : "Sin fecha seleccionada"}
                    </span>
                  </div>

                  <button
                    type="button"
                    class="btn citas-btn-outline citas-query"
                    onClick={consultarCitas}
                    disabled={consultandoCitas()}
                  >
                    {consultandoCitas()
                      ? "Consultando..."
                      : "Consultar citas"}
                  </button>

                  <button
                    type="button"
                    class="btn citas-btn-outline citas-query"
                    onClick={exportarCitasCsv}
                    disabled={ocupado() || !profesionalId() || !fecha()}
                    title="Descarga las citas activas de la fecha en formato CSV"
                  >
                    Exportar CSV
                  </button>

                  <Show
                    when={citas().length > 0}
                    fallback={
                      <div class="citas-empty">
                        <span aria-hidden="true">
                          ▦
                        </span>

                        <h3>
                          Tu agenda, en un solo lugar
                        </h3>

                        <p>
                          Selecciona un profesional y una fecha.
                          Luego consulta sus citas para
                          verlas aquí.
                        </p>
                      </div>
                    }
                  >
                    <ul class="citas-list">
                      <For each={citas()}>
                        {(cita) => (
                          <li>
                            <div class="citas-item-top">
                              <strong>
                                {cita.hora_inicio?.slice(
                                  0,
                                  5
                                )}
                                {" – "}
                                {cita.hora_fin?.slice(
                                  0,
                                  5
                                )}
                              </strong>

                              <span class="citas-badge">
                                {cita.estado}
                              </span>
                            </div>

                            <p><strong>{cita.paciente_nombre} {cita.paciente_apellido}</strong><br />Documento: {cita.paciente_documento}</p>
                            <p>
                              {cita.motivo ||
                                "Sin motivo registrado"}
                            </p>

                            <Show when={pendiente(cita)}><div class="agendador-actions"><button class="btn citas-btn-outline" type="button" onClick={() => { setReprogramarId(cita.id); setCancelarId(null); }}>Reprogramar</button><button class="btn citas-btn-outline" type="button" onClick={() => { setCancelarId(cita.id); setReprogramarId(null); }}>Cancelar cita</button></div></Show>
                            <Show when={cancelarId() === cita.id}><div class="agendador-reprogramar"><p>¿Cancelar la cita de {cita.paciente_nombre}? El horario quedará libre.</p><button class="btn citas-btn-outline" onClick={() => cancelarCita(cita.id)}>Sí, cancelar cita</button> <button class="btn citas-btn-outline" onClick={() => setCancelarId(null)}>Conservar cita</button></div></Show>
                            <Show when={reprogramarId() === cita.id}><ReprogramarCita cita={cita} onBusy={setOcupado} onClose={() => setReprogramarId(null)} onSaved={refrescarTrasCambio} /></Show>
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>

                  <p class="citas-agenda-note">
                    La disponibilidad se consulta según el
                    profesional y la fecha seleccionados.
                  </p>
                </div>
              </aside>
            </div>

          </fieldset>
        </Show>
        <footer class="citas-footer">
          PiedraAzul
          <span>•</span>
          Cuidamos de ti en cada paso.
        </footer>
      </div>
    </main>
  );
}

export default CitasPage;
