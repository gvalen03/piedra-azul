import Logo from "../../components/comunes/Logo.jsx";
import { createSignal, createMemo, onMount, For, Show } from "solid-js";
import { A, useNavigate } from "@solidjs/router";
import { useAuth } from "../../stores/auth.store.js";
import { apiFetch } from "../../services/api.js";
import AdminEditor, { roles } from "../../components/admin/AdminEditor.jsx";
import DisponibilidadAdmin from "../../components/admin/DisponibilidadAdmin.jsx";
import PoliticaCancelacionAdmin from "../../components/admin/PoliticaCancelacionAdmin.jsx";
import Paginacion from "../../components/common/Paginacion.jsx";

const TAMANO_PAGINA = 10;
const mensajeLegible = mensaje => {
  if (/body\/password must NOT have fewer than 8 characters/i.test(mensaje || "")) return "La contraseña debe tener al menos 8 caracteres.";
  if (/body\/genero must be equal to one of the allowed values/i.test(mensaje || "")) return "Selecciona un género válido.";
  return mensaje;
};
import "../../styles/modules/medico.css";
import "../../styles/modules/admin.css";

const usaKeycloak = import.meta.env.VITE_AUTH_PROVIDER === "keycloak";
const secciones = usaKeycloak
  ? { usuarios: "Cuentas de acceso", profesionales: "Profesionales", pacientes: "Pacientes" }
  : { usuarios: "Usuarios", profesionales: "Profesionales", pacientes: "Pacientes" };
const activo = r => r.activo ?? r.estado === "ACTIVO";

export default function AdminPage() {
  const auth = useAuth(), navigate = useNavigate();
  const [tipo,setTipo] = createSignal("usuarios"), [datos,setDatos] = createSignal({ usuarios: [], profesionales: [], pacientes: [] });
  const [busqueda,setBusqueda] = createSignal(""), [estado,setEstado] = createSignal(""), [rol,setRol] = createSignal("");
  const [editor,setEditor] = createSignal(null), [busy,setBusy] = createSignal(false), [error,setError] = createSignal(""), [mensaje,setMensaje] = createSignal("");
  const [listo,setListo] = createSignal(false);

  const visibles = createMemo(() => (datos()[tipo()] || []).filter(r =>
    (!estado() || activo(r) === (estado() === "ACTIVO")) &&
    (tipo() !== "usuarios" || !rol() || r.rol === rol()) &&
    `${r.nombre} ${r.apellido || ""} ${r.username || ""} ${r.numero_documento || ""} ${r.email || ""}`.toLocaleLowerCase().includes(busqueda().trim().toLocaleLowerCase())
  ));
  const [pagina, setPagina] = createSignal(1);
  const totalPaginas = createMemo(() => Math.max(1, Math.ceil(visibles().length / TAMANO_PAGINA)));
  const registrosPaginados = createMemo(() => { const p = Math.min(pagina(), totalPaginas()); return visibles().slice((p - 1) * TAMANO_PAGINA, p * TAMANO_PAGINA); });

  const api = async (path, options) => {
    const res = await apiFetch(`/admin/${path}`, options); const data = await res.json();
    if (!res.ok) throw new Error(res.status === 401 ? "Tu sesión debe renovarse. Cierra sesión e ingresa nuevamente." : mensajeLegible(data.message || data.error || "No se pudo completar la operación"));
    return data;
  };

  const cargar = async () => {
    const respuestas = await Promise.all(Object.keys(secciones).map(async key => [key, await api(key)]));
    setDatos(Object.fromEntries(respuestas)); setListo(true);
  };

  const actualizar = async () => {
    if (busy()) return; setBusy(true); setError("");
    try { await cargar(); } catch(e) { setError(e.message); } finally { setBusy(false); }
  };

  onMount(actualizar);

  const cambiar = key => { setTipo(key); setEditor(null); setBusqueda(""); setEstado(""); setRol(""); setPagina(1); setMensaje(""); };

  const guardar = async payload => {
    if (busy()) return; setBusy(true); setMensaje(""); setError("");
    try {
      const id = editor().registro?.id;
      await api(`${tipo()}${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      setEditor(null); setMensaje(id ? "Cambios guardados correctamente." : "Registro creado correctamente.");
      if (tipo() === "usuarios" && Number(id) === Number(auth.user()?.usuarioId)) {
        auth.cerrarSesion();
        navigate("/", { replace: true });
        return;
      }
      try { await cargar(); } catch (e) { setError(`El registro se guardó, pero no se pudo actualizar el listado. ${e.message}`); }
    } catch (e) {
      const mensajeApi = e.message || "No se pudo completar la operación.";
      const perfilYaVinculado = /perfil.*vinculad|ya existe una persona con ese documento o correo/i.test(mensajeApi);
      setError(tipo() === "usuarios" && !editor().registro && perfilYaVinculado
        ? "No se pudo crear la cuenta: este perfil ya está vinculado a otra cuenta."
        : mensajeApi);
    } finally { setBusy(false); }
  };
  const eliminar = async registro => {
    if (busy() || !window.confirm("¿Eliminar permanentemente este perfil? La acción es irreversible. Si tiene relaciones o una cuenta vinculada, el sistema impedirá eliminarlo; considera desactivarlo.")) return;
    const categoria = tipo(), id = registro.id;
    setBusy(true); setError(""); setMensaje("");
    try {
      await api(`${categoria}/${id}`, { method: "DELETE" });
      setMensaje("Perfil eliminado permanentemente.");
      try { await cargar(); } catch (e) { setError(`El perfil se eliminó, pero no se pudo actualizar el listado. ${e.message}`); }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const cambiarEstado = async registro => {
    if (busy()) return;
    const categoria = tipo(), activoNuevo = !activo(registro);
    setBusy(true); setError(""); setMensaje("");
    try {
      await api(`${categoria}/${registro.id}/estado`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ activo: activoNuevo }) });
      const etiqueta = categoria === "usuarios" ? "Usuario" : categoria === "profesionales" ? "Profesional" : "Paciente";
      setMensaje(`${etiqueta} ${registro.nombre} ${registro.apellido || ""} ${activoNuevo ? "activo" : "inactivo"}.`);
      await cargar();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const perfilNombre = r => {
    const perfil = r.rol === "MEDICO_TERAPISTA" ? datos().profesionales.find(p => String(p.id) === String(r.profesional_id)) : r.rol === "PACIENTE" ? datos().pacientes.find(p => String(p.id) === String(r.paciente_id)) : null;
    return perfil ? `${perfil.nombre} ${perfil.apellido}` : "Sin perfil asociado";
  };

  return <div class="medico-page admin-page"><header class="medico-topbar"><div class="medico-container medico-topbar-inner"><A class="medico-brand" href="/admin"><Logo /></A><div class="medico-account"><span>{auth.user()?.nombre}<small>Administración</small></span><button class="medico-outline" disabled={busy()} onClick={() => { auth.cerrarSesion(); navigate("/", { replace:true }); }}>Cerrar sesión</button></div></div></header>

    <main class="medico-container medico-main"><div class="medico-heading"><div><span class="medico-eyebrow">ADMINISTRACIÓN</span><h1>Gestión de usuarios</h1><p>Administra las personas y sus accesos a Piedra Azul.</p></div><span class="medico-label">Gestión de personas y accesos</span></div>

      <div class="medico-stats"><For each={Object.entries(secciones)}>{([key,label]) => <div class="medico-stat"><span>{label} activos</span><strong>{listo() ? datos()[key].filter(activo).length : "—"}</strong><small>{listo() ? `${datos()[key].length} registros en total` : "Consultando registros"}</small></div>}</For></div>

      <nav class="medico-tabs" aria-label="Secciones de administración">
        <For each={Object.entries(secciones)}>{([key,label]) => <button class="medico-outline" disabled={busy()} aria-pressed={tipo() === key} onClick={() => cambiar(key)}>{label}</button>}</For>
        <button class="medico-outline" disabled={busy()} aria-pressed={tipo() === "disponibilidad"} onClick={() => cambiar("disponibilidad")}>Disponibilidad</button>
        <button class="medico-outline" disabled={busy()} aria-pressed={tipo() === "politicas"} onClick={() => cambiar("politicas")}>Política de cancelación</button>
      </nav>

      <Show when={error()}><div class="medico-error" role="alert">{error()}<button class="medico-outline" disabled={busy()} onClick={actualizar}>Reintentar</button></div></Show>
      <Show when={mensaje()}><p class="admin-success" role="status">{mensaje()}</p></Show>
      <Show when={busy()}><p class="admin-help" role="status">Procesando…</p></Show>
      <Show when={tipo() === "politicas"}><PoliticaCancelacionAdmin /></Show>
      <Show when={tipo() !== "politicas"}>
      <Show when={tipo() === "disponibilidad"} fallback={<div classList={{ "admin-grid": true, "admin-grid-editor": !!editor() }}>
        <section class="medico-card"><div class="medico-card-header"><span class="medico-icon" aria-hidden="true">☷</span><div><h2>{secciones[tipo()]}</h2><p>{tipo() === "usuarios" ? "Consulta quién puede ingresar y qué función tiene en el sistema." : "Registra y administra la información de las personas."}</p></div></div>
          <div class="admin-list-body"><div class="admin-actions"><button class="btn btn-primary" disabled={busy() || !listo()} onClick={() => setEditor({ registro:null })}>{tipo() === "usuarios" ? "＋ Crear cuenta" : `Crear ${tipo() === "profesionales" ? "profesional" : "paciente"}`}</button><button class="medico-outline" disabled={busy()} onClick={actualizar}>Actualizar</button></div>
            <Show when={tipo() === "usuarios" && usaKeycloak}><aside class="admin-info"><strong>¿Para qué sirve esta sección?</strong><p>Registrar una persona permite almacenar sus datos en el sistema. Crear una cuenta de acceso permite que esa persona inicie sesión y utilice las funcionalidades autorizadas según su rol.</p></aside></Show>
            <div class="admin-filters"><label for="admin-buscar">Buscar<input id="admin-buscar" type="search" placeholder="Nombre, correo, usuario o documento" value={busqueda()} onInput={e => { setBusqueda(e.currentTarget.value); setPagina(1); }} /></label><label for="admin-filtro-estado">Estado<select id="admin-filtro-estado" value={estado()} onChange={e => setEstado(e.currentTarget.value)}><option value="">Todos</option><option value="ACTIVO">Activos</option><option value="INACTIVO">Inactivos</option></select></label><Show when={tipo() === "usuarios"}><label for="admin-filtro-rol">Rol<select id="admin-filtro-rol" value={rol()} onChange={e => setRol(e.currentTarget.value)}><option value="">Todos los roles</option><For each={Object.entries(roles)}>{([value,label]) => <option value={value}>{label}</option>}</For></select></label></Show></div>
            <Show when={listo() && !visibles().length}><div class="medico-empty"><h3>{tipo() === "usuarios" ? "Todavía no hay cuentas de acceso" : "No hay registros que coincidan con la búsqueda"}</h3><p>{tipo() === "usuarios" ? "Crea una cuenta para permitir que una persona ingrese al sistema con los permisos correspondientes." : "Prueba con otra búsqueda o crea un registro."}</p></div></Show>
            <ul class="admin-list"><For each={registrosPaginados()}>{r => <li><div class="admin-record"><div><strong>{r.nombre} {r.apellido || ""}</strong><small>{tipo() === "usuarios" ? `${r.username} · ${roles[r.rol]}` : `Documento: ${r.numero_documento}`}</small><small>{r.email || "Sin correo registrado"}</small><Show when={tipo() === "usuarios" && ["MEDICO_TERAPISTA", "PACIENTE"].includes(r.rol)}><small>Perfil: {perfilNombre(r)}</small></Show></div><span class={`medico-badge ${activo(r) ? "estado-atendida" : "estado-cancelada"}`}>{activo(r) ? "Activo" : "Inactivo"}</span></div><Show when={tipo() === "usuarios" && Number(r.id) === Number(auth.user()?.usuarioId)} fallback={<div class="admin-actions"><button class="medico-outline" disabled={busy()} onClick={() => setEditor({ registro:r })}>Editar</button><button class={`medico-outline ${activo(r) ? "admin-action-deactivate" : "admin-action-activate"}`} disabled={busy()} onClick={() => cambiarEstado(r)}>{activo(r) ? "Desactivar" : "Activar"}</button><Show when={tipo() !== "usuarios"}><button class="medico-outline" disabled={busy()} onClick={() => eliminar(r)}>Eliminar</button></Show></div>}><div class="admin-actions"><button class="medico-outline" disabled={busy()} onClick={() => setEditor({ registro:r })}>Editar</button></div><small class="admin-help">No puedes cambiar tu propio rol, desactivar ni eliminar tu cuenta.</small></Show></li>}</For></ul><Paginacion etiqueta="Paginación de registros" pagina={Math.min(pagina(), totalPaginas())} totalPaginas={totalPaginas()} onCambiar={setPagina} />
          </div></section>
        <Show keyed when={editor()}>{ed => <AdminEditor tipo={tipo()} keycloak={usaKeycloak} esCuentaPropia={tipo() === "usuarios" && Number(ed.registro?.id) === Number(auth.user()?.usuarioId)} registro={ed.registro} profesionales={datos().profesionales} pacientes={datos().pacientes} busy={busy()} onSave={guardar} onClose={() => setEditor(null)} />}</Show>
      </div>}>
        <DisponibilidadAdmin profesionales={datos().profesionales} />
      </Show>
      </Show>
      <footer class="medico-footer">PiedraAzul · Atención y bienestar</footer>
    </main>
  </div>;
}
