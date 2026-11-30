import { createSignal, For, onMount, Show } from "solid-js";
import { apiFetch } from "../../services/api.js";

const MAXIMO_HORAS = 720;
const textoHoras = h => `${h} ${Number(h) === 1 ? "hora" : "horas"}`;

// CR-01: el administrador define con cuántas horas de anticipación se puede cancelar.
export default function PoliticaCancelacionAdmin() {
  const [politica, setPolitica] = createSignal(null);
  const [horas, setHoras] = createSignal("");
  const [ocupado, setOcupado] = createSignal(false);
  const [error, setError] = createSignal("");
  const [mensaje, setMensaje] = createSignal("");

  const pedir = async (opciones) => {
    const res = await apiFetch("/configuracion/cancelacion", opciones);
    const data = await res.json();
    if (!res.ok) throw new Error(res.status === 401 ? "Tu sesión debe renovarse. Ingresa nuevamente." : data.message || data.error || "No se pudo completar la operación");
    setPolitica(data);
    setHoras(String(data.plazoMinimoHoras));
    return data;
  };

  const cargar = async () => {
    setOcupado(true); setError("");
    try { await pedir(); } catch (e) { setError(e.message); } finally { setOcupado(false); }
  };
  onMount(cargar);

  const valido = () => /^\d+$/.test(horas().trim()) && Number(horas()) <= MAXIMO_HORAS;

  const guardar = async (evento) => {
    evento.preventDefault();
    if (!valido() || ocupado()) return;
    setOcupado(true); setError(""); setMensaje("");
    try {
      const data = await pedir({
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plazoMinimoHoras: Number(horas()) })
      });
      setMensaje(`Plazo actualizado: los pacientes podrán cancelar hasta ${textoHoras(data.plazoMinimoHoras)} antes de la cita. Aplica de inmediato.`);
    } catch (e) { setError(e.message); } finally { setOcupado(false); }
  };

  return (
    <section class="medico-card admin-politica" aria-labelledby="politica-title">
      <div class="medico-card-header">
        <span class="medico-icon" aria-hidden="true">⏱</span>
        <div><h2 id="politica-title">Política de cancelación</h2><p>Define con cuántas horas de anticipación un paciente puede cancelar su cita.</p></div>
      </div>
      <div class="admin-list-body">
        <Show when={error()}><div class="medico-error" role="alert">{error()}<button class="medico-outline" disabled={ocupado()} onClick={cargar}>Reintentar</button></div></Show>
        <Show when={mensaje()}><p class="admin-success" role="status">{mensaje()}</p></Show>
        <form onSubmit={guardar}>
          <label for="plazo-cancelacion">Plazo mínimo de cancelación (horas)
            <input id="plazo-cancelacion" type="number" min="0" max={MAXIMO_HORAS} step="1" required
              value={horas()} onInput={e => setHoras(e.currentTarget.value)} disabled={ocupado() || !politica()} />
          </label>
          <Show when={horas() !== "" && !valido()}><p role="alert">Escribe un número entero de horas entre 0 y {MAXIMO_HORAS}.</p></Show>
          <div class="admin-actions">
            <button class="btn btn-primary" type="submit" disabled={ocupado() || !valido() || String(politica()?.plazoMinimoHoras) === horas().trim()}>
              {ocupado() ? "Guardando…" : "Guardar plazo"}
            </button>
          </div>
        </form>
        <Show when={politica()}>
          <dl class="admin-politica-resumen">
            <dt>Plazo vigente</dt><dd>{textoHoras(politica().plazoMinimoHoras)}</dd>
            <dt>Motivos que puede elegir el paciente</dt>
            <dd><For each={politica().motivos}>{(m, i) => <>{i() ? ", " : ""}{m.etiqueta}</>}</For> (con «Otro» debe escribir el motivo)</dd>
          </dl>
        </Show>
      </div>
    </section>
  );
}
