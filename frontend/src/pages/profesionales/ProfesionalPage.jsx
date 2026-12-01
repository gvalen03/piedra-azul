import Logo from "../../components/comunes/Logo.jsx";
import AtencionProfesional from "../../components/profesionales/AtencionProfesional.jsx";
import ReporteCitas from "../../components/reportes/ReporteCitas.jsx";
import Paginacion from "../../components/common/Paginacion.jsx";
import { createMemo, createSignal, For, onMount, Show } from "solid-js";
import { A, useNavigate } from "@solidjs/router";
import { apiFetch } from "../../services/api.js";
import { ETIQUETAS_ESTADO } from "../../services/estados-cita.js";
import { descargarCsvAgenda } from "../../services/descarga-csv.js";
import { useAuth } from "../../stores/auth.store.js";
import "../../styles/modules/medico.css";

const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
const estados = ETIQUETAS_ESTADO;
const nombre = (cita) => `${cita.paciente_nombre} ${cita.paciente_apellido}`;
const hora = (valor) => valor?.slice(0, 5) || "—";
const MOTIVOS_CANCELACION = { VIAJE: "Viaje", SALUD: "Salud", TRABAJO: "Trabajo", OTRO: "Otro" };
// HE-09 HU-04: etiqueta del filtro tal como la pide la historia de usuario.
const ETIQUETA_FILTRO = { PROGRAMADA: "Pendiente de confirmación" };
const fechaHora = (valor) => valor ? new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeStyle: "short", timeZone: "America/Bogota" }).format(new Date(String(valor).replace(" ", "T"))) : "Sin registrar";

function ProfessionalPage() {
  const [vista, setVista] = createSignal("agenda");
  const [guardandoAtencion, setGuardandoAtencion] = createSignal(false);
  const [aviso, setAviso] = createSignal("");
  const auth = useAuth();
  const navigate = useNavigate();
  const [fecha, setFecha] = createSignal(hoy());
  const [citas, setCitas] = createSignal([]);
  const [estado, setEstado] = createSignal("");
  const [busqueda, setBusqueda] = createSignal("");
  const [seleccion, setSeleccion] = createSignal(null);
  const [cargando, setCargando] = createSignal(false);
  const [error, setError] = createSignal("");
  const [exportando, setExportando] = createSignal(false);
  const [marcando, setMarcando] = createSignal(false);
  const [confirmarInasistencia, setConfirmarInasistencia] = createSignal(false);
  // CR-03: «No asistió» solo para citas pendientes del día o de días pasados.
  const puedeMarcarInasistencia = cita => ["PROGRAMADA", "CONFIRMADA"].includes(cita.estado) && cita.fecha?.slice(0, 10) <= hoy();
  const marcarInasistencia = async (cita) => {
    if (marcando()) return;
    setMarcando(true); setError(""); setAviso("");
    try {
      const response = await apiFetch(`/citas/mi-agenda/${cita.id}/inasistencia`, { method: "PATCH" });
      const data = await response.json();
      if (!response.ok) throw new Error(response.status === 401 ? "Tu sesión expiró. Cierra sesión e ingresa nuevamente." : data.error || "No se pudo marcar la inasistencia.");
      setConfirmarInasistencia(false);
      setAviso(`Se registró que ${nombre(cita)} no asistió a la cita de las ${hora(cita.hora_inicio)}.`);
      await consultar();
    } catch (err) {
      setError(err.message);
    } finally { setMarcando(false); }
  };
  const [errorCsv, setErrorCsv] = createSignal("");
  let solicitud = 0;
  const visibles = createMemo(() => citas().filter(cita =>
    (!estado() || cita.estado === estado()) &&
    `${nombre(cita)} ${cita.paciente_documento}`.toLocaleLowerCase().includes(busqueda().trim().toLocaleLowerCase())
  ));
  const TAMANO_PAGINA = 8;
  const [pagina, setPagina] = createSignal(1);
  const totalPaginas = createMemo(() => Math.max(1, Math.ceil(visibles().length / TAMANO_PAGINA)));
  const citasPaginadas = createMemo(() => { const p = Math.min(pagina(), totalPaginas()); return visibles().slice((p - 1) * TAMANO_PAGINA, p * TAMANO_PAGINA); });
  const consultar = async () => {
    const actual = ++solicitud;
    setError(""); setCitas([]); setSeleccion(null); setPagina(1);
    if (!fecha()) { setCargando(false); setError("Selecciona una fecha para consultar tu agenda."); return; }
    setCargando(true);
    try {
      const response = await apiFetch(`/citas/mi-agenda?fecha=${encodeURIComponent(fecha())}`);
      const data = await response.json();
      if (!response.ok) throw new Error(response.status === 401 ? "Tu sesión expiró. Cierra sesión e ingresa nuevamente." : data.error || "No se pudo cargar la agenda.");
      if (actual === solicitud) setCitas(data.citas);
    } catch (err) {
      if (actual === solicitud) setError(err.message);
    } finally { if (actual === solicitud) setCargando(false); }
  };
  const cambiarFecha = (valor) => { setFecha(valor); consultar(); };
  const moverDia = (dias) => {
    const date = new Date(`${fecha() || hoy()}T12:00:00`);
    date.setDate(date.getDate() + dias);
    cambiarFecha(`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`);
  };
  const citasExportables = () => citas().filter(c => c.estado !== "CANCELADA").length;
  const exportarCsv = async () => {
    if (!fecha()) {
      setErrorCsv("Selecciona una fecha para exportar tu agenda.");
      return;
    }
    if (!citasExportables()) {
      setErrorCsv("No hay citas para exportar en la fecha seleccionada.");
      return;
    }

    setErrorCsv("");
    setExportando(true);
    try {
      await descargarCsvAgenda({ fecha: fecha() });
    } catch (err) {
      setErrorCsv(err.message);
    } finally {
      setExportando(false);
    }
  };
  onMount(consultar);

  return (
    <div class="medico-page">
      <header class="medico-topbar"><div class="medico-container medico-topbar-inner">
        <A href="/profesional" class="medico-brand"><Logo /></A>
        <div class="medico-account"><span>{auth.user()?.nombre}<small>Profesional de salud</small></span><button class="medico-outline" onClick={() => { auth.cerrarSesion(); navigate("/", { replace: true }); }}>Cerrar sesión</button></div>
      </div></header>
      <main class="medico-container medico-main">
        <div class="medico-heading"><div><span class="medico-eyebrow">ATENCIÓN Y BIENESTAR</span><h1>Mi agenda profesional</h1><p>Organiza cada encuentro, cuida cada detalle.</p></div><span class="medico-label">Portal profesional</span></div>
        <Show when={aviso()}><p class="disponibilidad-success" role="status">{aviso()}</p></Show>
        <nav class="medico-tabs" aria-label="Secciones del panel">
          <button disabled={guardandoAtencion()} class="medico-outline" aria-pressed={vista() === "agenda"} onClick={() => { setVista("agenda"); consultar(); }}>Mi agenda</button>
          <button disabled={guardandoAtencion()} class="medico-outline" aria-pressed={vista() === "reporte"} onClick={() => setVista("reporte")}>Reporte de citas</button>
        </nav>
        <Show when={vista() === "agenda"}>
        <section class="medico-toolbar" aria-label="Fecha de la agenda">
          <div><label for="agenda-fecha">Fecha de consulta</label><input disabled={guardandoAtencion()} id="agenda-fecha" type="date" value={fecha()} onInput={e => cambiarFecha(e.currentTarget.value)} /></div>
          <div class="medico-day-controls"><button disabled={guardandoAtencion()} class="medico-outline" aria-label="Día anterior" onClick={() => moverDia(-1)}>←</button><button disabled={guardandoAtencion()} class="medico-outline" onClick={() => cambiarFecha(hoy())}>Hoy</button><button disabled={guardandoAtencion()} class="medico-outline" aria-label="Día siguiente" onClick={() => moverDia(1)}>→</button></div>
          <button class="btn btn-primary medico-refresh" disabled={cargando() || guardandoAtencion()} onClick={consultar}>{cargando() ? "Consultando…" : "Actualizar agenda"}</button>
          <button class="medico-outline" disabled={exportando() || cargando() || guardandoAtencion() || !citasExportables()} onClick={exportarCsv} title="Descarga tus citas activas de la fecha en formato CSV">{exportando() ? "Exportando…" : "Exportar CSV"}</button>
        </section>
        <Show when={errorCsv()}><div class="medico-error" role="alert">{errorCsv()}</div></Show>
        <div class="medico-stats">
          <For each={[["Citas del día", null], ["Por atender", "pendientes"], ["Atendidas", "ATENDIDA"], ["No asistieron", "INASISTENCIA"]]}>{([label, filtro]) => <div class="medico-stat"><span>{label}</span><strong>{cargando() || error() ? "—" : citas().filter(c => !filtro || (filtro === "pendientes" ? ["PROGRAMADA", "CONFIRMADA"].includes(c.estado) : c.estado === filtro)).length}</strong><small>En la fecha seleccionada</small></div>}</For>
        </div>
        <Show when={error()}><div class="medico-error" role="alert">{error()} <button class="medico-outline" onClick={consultar}>Reintentar</button></div></Show>
        <div class="medico-grid">
          <section class="medico-card" aria-labelledby="agenda-title" aria-busy={cargando()}>
            <div class="medico-card-header"><span class="medico-icon" aria-hidden="true">☷</span><div><h2 id="agenda-title">Mis citas</h2><p>Consulta los pacientes y horarios de tu jornada.</p></div></div>
            <div class="medico-filters"><div><label for="agenda-busqueda">Buscar paciente</label><input id="agenda-busqueda" type="search" placeholder="Nombre o documento" value={busqueda()} onInput={e => { setBusqueda(e.currentTarget.value); setPagina(1); }} /></div><div><label for="agenda-estado">Estado</label><select id="agenda-estado" value={estado()} onChange={e => { setEstado(e.currentTarget.value); setPagina(1); }}><option value="">Todos los estados</option><For each={Object.entries(estados)}>{([value, label]) => <option value={value}>{ETIQUETA_FILTRO[value] || label}</option>}</For></select></div></div>
            <Show when={!cargando()} fallback={<p class="medico-empty" role="status">Cargando tu agenda…</p>}>
              <Show when={!error()}>
                <Show when={visibles().length} fallback={<div class="medico-empty"><span class="medico-icon" aria-hidden="true">▦</span><h3>{citas().length ? "Sin coincidencias" : "Tu agenda tiene espacio"}</h3><p>{citas().length ? "No hay citas disponibles para consultar con ese filtro. Prueba con otro nombre, documento o estado." : "No tienes citas registradas para esta fecha."}</p></div>}>
                  <ul class="medico-appointments"><For each={citasPaginadas()}>{cita => <li><button disabled={guardandoAtencion()} class="medico-appointment" aria-pressed={seleccion()?.id === cita.id} onClick={() => { setSeleccion(cita); setConfirmarInasistencia(false); }}><span class="medico-time">{hora(cita.hora_inicio)}<small>{hora(cita.hora_fin)}</small></span><span class="medico-patient"><strong>{nombre(cita)}</strong><small>Documento: {cita.paciente_documento}</small></span><span class={`medico-badge estado-${cita.estado.toLowerCase()}`}>{estados[cita.estado] || cita.estado}</span><span aria-hidden="true">→</span></button></li>}</For></ul><Paginacion etiqueta="Paginación de la agenda" pagina={Math.min(pagina(), totalPaginas())} totalPaginas={totalPaginas()} onCambiar={setPagina} />
                </Show>
              </Show>
            </Show>
          </section>
          <aside class="medico-card medico-detail" aria-labelledby="detalle-title">
            <div class="medico-card-header"><span class="medico-icon" aria-hidden="true">＋</span><div><h2 id="detalle-title">Detalle de la cita</h2><p>La información para tu próximo encuentro.</p></div></div>
            <div aria-live="polite"><Show keyed when={seleccion()} fallback={<div class="medico-empty"><span class="medico-icon" aria-hidden="true">▤</span><h3>Cada atención empieza aquí</h3><p>Selecciona una cita de tu agenda para ver la información del paciente.</p></div>}>{cita => <div class="medico-detail-body"><span class="medico-eyebrow">PACIENTE</span><h3>{nombre(cita)}</h3><dl><dt>Documento</dt><dd>{cita.paciente_documento}</dd><dt>Fecha</dt><dd>{new Intl.DateTimeFormat("es-CO", { dateStyle: "long" }).format(new Date(`${fecha()}T12:00:00`))}</dd><dt>Horario</dt><dd>{hora(cita.hora_inicio)} – {hora(cita.hora_fin)}</dd><dt>Estado</dt><dd>{estados[cita.estado] || cita.estado}</dd><dt>Motivo de consulta</dt><dd class="medico-reason">{cita.motivo || "No se registró un motivo de consulta."}</dd><Show when={cita.estado === "CANCELADA"}><dt>Motivo de cancelación</dt><dd class="medico-reason">{[MOTIVOS_CANCELACION[cita.motivo_cancelacion], cita.justificacion_cancelacion].filter((v, i, a) => v && a.indexOf(v) === i).join(" — ") || "No se registró un motivo."}</dd><dt>Fecha de cancelación</dt><dd>{fechaHora(cita.cancelada_at)}</dd></Show></dl><AtencionProfesional cita={cita} onBusy={setGuardandoAtencion} onSaved={async () => { setAviso("Atención registrada. La cita quedó marcada como atendida."); await consultar(); }} />
            <Show when={puedeMarcarInasistencia(cita)}>
              <div class="medico-no-asistio">
                <Show when={confirmarInasistencia()} fallback={<button class="medico-outline" disabled={guardandoAtencion() || marcando()} onClick={() => setConfirmarInasistencia(true)}>El paciente no asistió</button>}>
                  <p>¿Confirmas que {nombre(cita)} no llegó a la cita? La cita quedará como «Inasistencia» y aparecerá así en el historial y en el reporte.</p>
                  <div class="medico-no-asistio-acciones">
                    <button class="btn btn-primary" disabled={marcando()} onClick={() => marcarInasistencia(cita)}>{marcando() ? "Guardando…" : "Sí, marcar «No asistió»"}</button>
                    <button class="medico-outline" disabled={marcando()} onClick={() => setConfirmarInasistencia(false)}>Volver</button>
                  </div>
                </Show>
              </div>
            </Show>
            <button disabled={guardandoAtencion() || marcando()} class="medico-outline" onClick={() => { setSeleccion(null); setConfirmarInasistencia(false); }}>Cerrar detalle</button></div>}</Show></div>
          </aside>
        </div>
        </Show>
        <Show when={vista() === "reporte"}><ReporteCitas descripcion="Tus citas registradas en cada mes del año elegido." /></Show>
        <footer class="medico-footer">PiedraAzul · Atención y bienestar</footer>
      </main>
    </div>
  );
}
export default ProfessionalPage;
