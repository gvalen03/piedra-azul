import { createMemo, createSignal, For, onMount, Show } from "solid-js";
import { apiFetch } from "../../services/api.js";
import "../../styles/modules/historial.css";

const anioDe = control => String(control.fecha_cita || control.fecha || "").slice(0, 4);

// HE-08: antecedentes primero, atenciones de la más reciente a la más antigua,
// filtro por año y detalle que se muestra u oculta sin perder el filtro.
export default function HistorialClinico(props) {
  const [controles, setControles] = createSignal([]), [antecedentes, setAntecedentes] = createSignal(null);
  const [cargando, setCargando] = createSignal(true), [error, setError] = createSignal("");
  const [anio, setAnio] = createSignal(""), [abiertos, setAbiertos] = createSignal(new Set());
  const cargar = async () => {
    setCargando(true); setError("");
    try {
      const response = await apiFetch(props.endpoint);
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || data.error || "No se pudo consultar el historial");
      setControles(data.controles);
      setAntecedentes(data.antecedentes ?? null);
    } catch (e) { setError(e.message); } finally { setCargando(false); }
  };
  onMount(cargar);
  const anios = createMemo(() => [...new Set(controles().map(anioDe).filter(Boolean))].sort().reverse());
  const visibles = createMemo(() => controles().filter(c => !anio() || anioDe(c) === anio()));
  const alternar = id => {
    const siguiente = new Set(abiertos());
    if (siguiente.has(id)) siguiente.delete(id); else siguiente.add(id);
    setAbiertos(siguiente);
  };
  return <section class="historial-section" aria-label="Historial de atenciones" aria-busy={cargando()}>
    <div class="historial-heading"><h3>Historial de atenciones</h3><button class="medico-outline" disabled={cargando()} onClick={cargar}>Actualizar</button></div>
    <Show when={error()}><p class="medico-error" role="alert">{error()}</p></Show>
    <Show when={!cargando()} fallback={<p role="status">Consultando historial…</p>}><Show when={!error()}>
      <div class="historial-antecedentes"><h4>Antecedentes</h4><p>{antecedentes() || "No hay antecedentes registrados."}</p></div>
      <Show when={controles().length} fallback={<p class="medico-empty">Aún no tienes atenciones clínicas disponibles para consultar.</p>}>
        <div class="historial-filtros">
          <label for={`historial-anio-${props.endpoint}`}>Filtrar por año</label>
          <select id={`historial-anio-${props.endpoint}`} value={anio()} onChange={e => setAnio(e.currentTarget.value)}>
            <option value="">Todos los años</option>
            <For each={anios()}>{a => <option value={a}>{a}</option>}</For>
          </select>
          <Show when={anio()}><button class="medico-outline" onClick={() => setAnio("")}>Restablecer filtro</button></Show>
        </div>
        <Show when={visibles().length} fallback={<p class="medico-empty">Aún no tienes atenciones clínicas disponibles para consultar con ese filtro.</p>}>
          <For each={visibles()}>{control => <article class="historial-entry">
            <div class="historial-entry-head"><strong>{control.fecha_cita}</strong><span>{control.profesional_nombre} {control.profesional_apellido}</span>
              <button class="medico-outline" aria-expanded={abiertos().has(control.id)} onClick={() => alternar(control.id)}>{abiertos().has(control.id) ? "Ocultar detalle" : "Ver detalle"}</button></div>
            <Show when={abiertos().has(control.id)}>
              <dl><For each={[["Motivo de consulta", "motivo_consulta"], ["Observaciones", "observaciones"], ["Diagnóstico", "diagnostico"], ["Tratamiento", "tratamiento"], ["Recomendaciones", "recomendaciones"]]}>{([label, key]) => <div><dt>{label}</dt><dd>{control[key] || "No registrado"}</dd></div>}</For></dl>
            </Show>
          </article>}</For>
        </Show>
      </Show>
    </Show></Show>
  </section>;
}
