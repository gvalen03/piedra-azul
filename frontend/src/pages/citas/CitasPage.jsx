import Logo from "../../components/comunes/Logo.jsx";
import "../../styles/modules/citas.css";
import { ETIQUETAS_ESTADO, etiquetaEstado } from "../../services/estados-cita.js";
import Paginacion from "../../components/common/Paginacion.jsx";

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

// HE-06 HU-04: lista de motivos por defecto; la vigente llega de /configuracion/cancelacion.
const MOTIVOS_POR_DEFECTO = [
  { valor: "VIAJE", etiqueta: "Viaje" }, { valor: "SALUD", etiqueta: "Salud" },
  { valor: "TRABAJO", etiqueta: "Trabajo" }, { valor: "OTRO", etiqueta: "Otro" }
];

function CitasPage() {
  const auth = useAuth();
  const navigate = useNavigate();

  const [documentoPaciente, setDocumentoPaciente] =
    createSignal("");

  const [paciente, setPaciente] =
    createSignal(null);

  const [pacientesEncontrados, setPacientesEncontrados] =
    createSignal([]);

  const [buscandoPacientes, setBuscandoPacientes] =
    createSignal(false);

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

  // HE-06 HU-02: filtro por estado del historial del paciente.
  const [filtroEstadoPaciente, setFiltroEstadoPaciente] =
    createSignal("");

  // HE-06 HU-01: agenda consultada y horarios libres cuando no hay citas.
  const [agendaConsultada, setAgendaConsultada] =
    createSignal(false);
  const [franjasAgenda, setFranjasAgenda] =
    createSignal([]);

  // HE-06 HU-04: motivo y plazo de cancelación del agendador.
  const [motivoCancelacion, setMotivoCancelacion] =
    createSignal("");
  const [detalleCancelacion, setDetalleCancelacion] =
    createSignal("");
  const [cancelacionTocada, setCancelacionTocada] =
    createSignal(false);
  const [politica, setPolitica] =
    createSignal({ plazoMinimoHoras: 48, motivos: MOTIVOS_POR_DEFECTO });

  let temporizadorBusquedaPaciente;
  let temporizadorConsultaCitas;
  let solicitudCitas = 0;

  const profesionalesEncontrados = createMemo(() => {
    const termino = busquedaProfesional().trim().toLocaleLowerCase();

    if (!termino) return [];

    return medicos()
      .filter((profesional) =>
        `${profesional.nombre} ${profesional.apellido}`
          .toLocaleLowerCase()
          .includes(termino)
      );
  });

  // Paginación de los resultados de búsqueda (de dev): 5 por página.
  const TAMANO_PAGINA_BUSQUEDA = 5;
  const [paginaPacientes, setPaginaPacientes] = createSignal(1);
  const [paginaProfesionales, setPaginaProfesionales] = createSignal(1);
  const paginar = (lista, pagina) => {
    const total = Math.max(1, Math.ceil(lista.length / TAMANO_PAGINA_BUSQUEDA));
    const actual = Math.min(pagina, total);
    return { total, actual, items: lista.slice((actual - 1) * TAMANO_PAGINA_BUSQUEDA, actual * TAMANO_PAGINA_BUSQUEDA) };
  };
  const profesionalesPaginados = createMemo(() => paginar(profesionalesEncontrados(), paginaProfesionales()));

  // =========================
  // Utilidades
  // =========================

  const horasPara = (cita) =>
    (new Date(`${cita.fecha.slice(0, 10)}T${cita.hora_inicio.slice(0, 8)}-05:00`).getTime() - Date.now()) / 3_600_000;
  const cumplePlazo = (cita) => horasPara(cita) >= politica().plazoMinimoHoras;
  const textoHoras = (h) => `${h} ${h === 1 ? "hora" : "horas"}`;
  const cancelacionValida = () =>
    !!motivoCancelacion() &&
    (motivoCancelacion() !== "OTRO" || !!detalleCancelacion().trim());
  const limpiarCancelacion = () => {
    setCancelarId(null);
    setMotivoCancelacion("");
    setDetalleCancelacion("");
    setCancelacionTocada(false);
  };

  const historialFiltrado = createMemo(() =>
    historialPaciente().filter((cita) => !filtroEstadoPaciente() || cita.estado === filtroEstadoPaciente())
  );

  // HE-06 HU-02 (escenario 7): validación del campo de búsqueda.
  const avisoBusquedaPaciente = createMemo(() => {
    const valor = documentoPaciente().trim();
    if (!valor || paciente()) return "";
    if (valor.length < 2) return "Escribe al menos 2 caracteres del documento o del nombre.";
    if (!/^[\p{L}\p{N}\s@._'-]+$/u.test(valor)) return "El criterio tiene caracteres no válidos. Usa solo letras, números, espacios o el correo.";
    return "";
  });

  const pendiente = (cita) => {
    return (
      ["PROGRAMADA", "CONFIRMADA"].includes(cita.estado) &&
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

  onMount(() => {
    ejecutar(cargarMedicos);
    apiJson("/configuracion/cancelacion").then(setPolitica).catch(() => {});
  });

  onCleanup(() => {
    clearTimeout(temporizadorBusquedaPaciente);
    clearTimeout(temporizadorConsultaCitas);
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
    setAgendaConsultada(false);
    setFranjasAgenda([]);

    try {
      const data = await apiJson(
        `/citas?profesionalId=${profesionalId()}&fecha=${fecha()}`
      );

      let libres = [];
      if (!data.citas.length) {
        libres = await apiJson(
          `/disponibilidad/franjas?profesionalId=${profesionalId()}&fecha=${fecha()}`
        ).catch(() => []);
      }

      if (solicitud === solicitudCitas) {
        setCitas(data.citas);
        setCantidadCitas(data.cantidad);
        setFranjasAgenda(libres);
        setAgendaConsultada(true);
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
    setConsultandoCitas(false);
    limpiarFranjas();
    setCitas([]);
    setCantidadCitas(0);
    setAgendaConsultada(false);
    setFranjasAgenda([]);
    limpiarCancelacion();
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

  // =========================
  // Paciente
  // =========================

  const buscarPacientes = (valor) => {
    clearTimeout(temporizadorBusquedaPaciente);
    setPaciente(null);
    setHistorialPaciente([]);
    setErrorHistorialPaciente("");
    setFiltroEstadoPaciente("");

    const busqueda = valor.trim();

    if (busqueda.length < 2 || !/^[\p{L}\p{N}\s@._'-]+$/u.test(busqueda)) {
      setPacientesEncontrados([]);
      setBuscandoPacientes(false);
      return;
    }

    temporizadorBusquedaPaciente = setTimeout(async () => {
      setBuscandoPacientes(true);

      try {
        const data = await apiJson(
          `/pacientes?busqueda=${encodeURIComponent(busqueda)}`
        );

        if (documentoPaciente().trim() === busqueda) {
          setPacientesEncontrados(data);
          setPaginaPacientes(1);
        }
      } catch (error) {
        if (documentoPaciente().trim() === busqueda) {
          setPacientesEncontrados([]);
          setMensaje(error.message);
          setEsError(true);
        }
      } finally {
        if (documentoPaciente().trim() === busqueda) {
          setBuscandoPacientes(false);
        }
      }
    }, 250);
  };

  const seleccionarPaciente = (seleccionado) => {
    if (seleccionado.estado !== "ACTIVO") {
      setMensaje("El paciente está inactivo. Contacta al administrador.");
      setEsError(true);
      return;
    }

    setPaciente(seleccionado);
    setDocumentoPaciente(seleccionado.numero_documento);
    setPacientesEncontrados([]);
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
  };

  // =========================
  // Disponibilidad
  // =========================

  const consultarFranjas = () =>
    ejecutar(async () => {
      limpiarFranjas();
      validarSeleccion();

      const data = await apiJson(
        `/disponibilidad/franjas?profesionalId=${profesionalId()}&fecha=${fecha()}`
      );

      setFranjas(data);
      setHorariosConsultados(true);
    });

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

  // Tras reprogramar, la agenda muestra la nueva fecha para que la cita siga a la vista
  // y el aviso de confirmación se desplaza a la pantalla.
  const refrescarTrasReprogramar = async (texto, nuevaFecha) => {
    if (nuevaFecha) setFecha(nuevaFecha);
    await refrescarTrasCambio(texto);
    requestAnimationFrame(() => document.querySelector(".citas-notice")?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };

  const refrescarTrasCambio = async (texto) => {
    limpiarFranjas();

    limpiarCancelacion();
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
  // Confirmar cita
  // =========================

  const confirmarCita = (id) =>
    ejecutar(async () => {
      await apiJson(
        `/citas/${id}/confirmar`,
        {
          method: "PATCH"
        }
      );

      await refrescarTrasCambio(
        "Cita confirmada correctamente."
      );
    });

  // =========================
  // Cancelar cita
  // =========================

  const cancelarCita = (cita) =>
    ejecutar(async () => {
      if (!cancelacionValida()) {
        setCancelacionTocada(true);
        return;
      }

      if (!cumplePlazo(cita)) {
        throw new Error(`La cita se debe cancelar con mínimo ${textoHoras(politica().plazoMinimoHoras)} de anticipación.`);
      }

      await apiJson(
        `/citas/${cita.id}/cancelar`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            motivo: motivoCancelacion(),
            ...(detalleCancelacion().trim() && { detalle: detalleCancelacion().trim() })
          })
        }
      );

      limpiarCancelacion();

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
          <Logo />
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
        <Show when={vista() === "pacientes"}><RegistroPaciente documento={documentoPaciente()} onBusy={setOcupado} onCancel={() => setVista("citas")} onRegistered={p => { setPaciente(p); setDocumentoPaciente(p.numero_documento); setVista("citas"); setEsError(false); setMensaje("Paciente registrado y seleccionado. Ya puedes agendar su cita."); }} /></Show>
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
                        buscarPacientes(valor);
                      }}
                    />
                  </div>

                  <Show when={avisoBusquedaPaciente()}>
                    <small class="citas-search-status citas-search-invalid" role="alert">
                      {avisoBusquedaPaciente()}
                    </small>
                  </Show>

                  <Show when={buscandoPacientes()}>
                    <small class="citas-search-status" role="status">
                      Buscando pacientes…
                    </small>
                  </Show>

                  <Show when={pacientesEncontrados().length > 0}>
                    <ul class="citas-search-results" aria-label="Pacientes encontrados">
                      <For each={paginar(pacientesEncontrados(), paginaPacientes()).items}>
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
                    <Paginacion etiqueta="Paginación de pacientes" pagina={paginar(pacientesEncontrados(), paginaPacientes()).actual} totalPaginas={paginar(pacientesEncontrados(), paginaPacientes()).total} onCambiar={setPaginaPacientes} />
                  </Show>

                  <Show when={documentoPaciente().trim().length >= 2 && !avisoBusquedaPaciente() && !buscandoPacientes() && !pacientesEncontrados().length && !paciente()}>
                    <small class="citas-search-status">No se encontró un paciente asociado al documento o nombre ingresado.</small>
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
                        <small>Documento: {paciente().numero_documento}</small>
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
                        <label class="citas-history-filter">
                          Filtrar por estado
                          <select value={filtroEstadoPaciente()} onChange={(e) => setFiltroEstadoPaciente(e.currentTarget.value)}>
                            <option value="">Todos los estados</option>
                            <For each={Object.entries(ETIQUETAS_ESTADO)}>{([valor, etiqueta]) => <option value={valor}>{etiqueta}</option>}</For>
                          </select>
                        </label>
                        <Show when={!historialFiltrado().length}>
                          <p>No hay citas con el estado seleccionado.</p>
                        </Show>
                        <ul>
                          <For each={historialFiltrado()}>
                            {(cita) => (
                              <li>
                                <strong>{cita.fecha?.slice(0, 10)} · {cita.hora_inicio?.slice(0, 5)} – {cita.hora_fin?.slice(0, 5)}</strong>
                                <span>{cita.medico_nombre} {cita.medico_apellido} · {etiquetaEstado(cita.estado)}</span>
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
                          setPaginaProfesionales(1);
                          setProfesionalId("");
                          limpiarSeleccion();
                        }}
                      />

                      <Show when={profesionalesEncontrados().length > 0 && !profesionalId()}>
                        <ul class="citas-search-results" aria-label="Profesionales encontrados">
                          <For each={profesionalesPaginados().items}>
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
                        <Paginacion etiqueta="Paginación de profesionales" pagina={profesionalesPaginados().actual} totalPaginas={profesionalesPaginados().total} onCambiar={setPaginaProfesionales} />
                      </Show>

                      <Show when={busquedaProfesional().trim().length >= 2 && !profesionalId() && !profesionalesEncontrados().length}>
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
                        onInput={(event) => {
                          setFecha(
                            event.target.value
                          );
                          limpiarSeleccion();
                          programarConsultaCitas();
                        }}
                      />
                    </div>
                  </div>

                  <button
                    class="btn citas-btn-outline citas-availability"
                    type="button"
                    onClick={consultarFranjas}
                  >
                    Consultar horarios disponibles
                    <span aria-hidden="true">
                      →
                    </span>
                  </button>

                  <Show when={horariosConsultados() && franjas().length === 0}>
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
                    fallback={agendaConsultada() ? (
                      <div class="citas-empty">
                        <span aria-hidden="true">▦</span>
                        <h3>No existen citas programadas</h3>
                        <Show
                          when={franjasAgenda().length > 0}
                          fallback={<p>El profesional no tiene horarios de atención disponibles para esta fecha.</p>}
                        >
                          <p>Horarios disponibles para esta fecha:</p>
                          <ul class="citas-free-slots" aria-label="Horarios disponibles">
                            <For each={franjasAgenda()}>{(f) => <li>{f.horaInicio} – {f.horaFin}</li>}</For>
                          </ul>
                        </Show>
                      </div>
                    ) : (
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
                    )}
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

                              <span
                                class="citas-badge"
                                classList={{
                                  "is-confirmed":
                                    cita.estado ===
                                    "CONFIRMADA"
                                }}
                              >
                                {etiquetaEstado(cita.estado)}
                              </span>
                            </div>

                            <p><strong>{cita.paciente_nombre} {cita.paciente_apellido}</strong><br />Documento: {cita.paciente_documento}</p>
                            <p>
                              <strong>
                                {cita.estado === "CANCELADA"
                                  ? "Motivo de cancelación: "
                                  : "Motivo de consulta: "}
                              </strong>
                              {cita.estado === "CANCELADA"
                                ? (
                                    politica().motivos?.find(m => m.valor === cita.motivo_cancelacion)?.etiqueta ||
                                    MOTIVOS_POR_DEFECTO.find(m => m.valor === cita.motivo_cancelacion)?.etiqueta ||
                                    cita.motivo_cancelacion ||
                                    "Sin motivo registrado"
                                  )
                                : (cita.motivo || "Sin motivo registrado")}
                            </p>
                            <Show when={cita.estado === "CANCELADA" && cita.justificacion_cancelacion}>
                              <p>
                                <strong>Justificación: </strong>
                                {cita.justificacion_cancelacion}
                              </p>
                            </Show>


                            <Show
                              when={
                                cita.estado === "PROGRAMADA" && pendiente(cita)
                              }
                            >
                              <button
                                type="button"
                                class="btn citas-btn-outline"
                                onClick={() =>
                                  confirmarCita(
                                    cita.id
                                  )
                                }
                              >
                                Confirmar cita
                              </button>
                            </Show>
                            <Show when={pendiente(cita)}><div class="agendador-actions"><button class="btn citas-btn-outline" type="button" onClick={() => { setReprogramarId(cita.id); setCancelarId(null); }}>Reprogramar</button><button class="btn citas-btn-outline" type="button" onClick={() => { limpiarCancelacion(); setCancelarId(cita.id); setReprogramarId(null); }}>Cancelar cita</button></div></Show>
                            <Show when={cancelarId() === cita.id}>
                              <div class="agendador-reprogramar agendador-cancelar">
                                <p>¿Cancelar la cita de {cita.paciente_nombre}? El horario quedará libre.</p>
                                <p class="paciente-plazo">Plazo vigente: se puede cancelar hasta {textoHoras(politica().plazoMinimoHoras)} antes del inicio.</p>
                                <Show when={!cumplePlazo(cita)}>
                                  <p role="alert">No se puede cancelar: la cita se debe cancelar con mínimo {textoHoras(politica().plazoMinimoHoras)} de anticipación.</p>
                                </Show>
                                <label for={`agendador-motivo-${cita.id}`}>Motivo de la cancelación *</label>
                                <select
                                  id={`agendador-motivo-${cita.id}`}
                                  classList={{ "campo-invalido": cancelacionTocada() && !motivoCancelacion() }}
                                  value={motivoCancelacion()}
                                  onChange={(e) => { setMotivoCancelacion(e.currentTarget.value); setCancelacionTocada(false); }}
                                >
                                  <option value="">Selecciona un motivo</option>
                                  <For each={politica().motivos}>{(m) => <option value={m.valor}>{m.etiqueta}</option>}</For>
                                </select>
                                <Show when={motivoCancelacion() === "OTRO"}>
                                  <label for={`agendador-detalle-${cita.id}`}>Escribe el motivo *</label>
                                  <textarea
                                    id={`agendador-detalle-${cita.id}`}
                                    rows="2"
                                    maxLength="1000"
                                    classList={{ "campo-invalido": cancelacionTocada() && !detalleCancelacion().trim() }}
                                    value={detalleCancelacion()}
                                    onInput={(e) => setDetalleCancelacion(e.currentTarget.value)}
                                  />
                                </Show>
                                <Show when={cancelacionTocada() && !cancelacionValida()}>
                                  <p role="alert">{motivoCancelacion() ? "Si eliges «Otro», escribe el motivo de la cancelación." : "Selecciona el motivo de la cancelación."}</p>
                                </Show>
                                <button class="btn citas-btn-outline" disabled={ocupado() || !cumplePlazo(cita)} onClick={() => cancelarCita(cita)}>Sí, cancelar cita</button>{" "}
                                <button class="btn citas-btn-outline" onClick={limpiarCancelacion}>Conservar cita</button>
                              </div>
                            </Show>
                            <Show when={reprogramarId() === cita.id}><ReprogramarCita cita={cita} onBusy={setOcupado} onClose={() => setReprogramarId(null)} onSaved={refrescarTrasReprogramar} /></Show>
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
