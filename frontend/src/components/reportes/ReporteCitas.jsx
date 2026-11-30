import { createMemo, createSignal, For, onMount, Show } from "solid-js";
import { apiJson } from "../../services/api-json.js";
import { ESTADOS_REPORTE, MESES_CORTOS, aniosDisponibles, anioValido, escalaY, geometriaApiladas, geometriaBarras, normalizarReporte } from "./reporte-citas.js";
import "../../styles/modules/reportes.css";

const ANCHO = 760, ALTO = 300;
const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

// RF-07: reporte gráfico de citas por mes y profesional (KAN-55, KAN-56, KAN-57).
// El backend restringe al médico a sus propias citas; agendador y administrador ven todos.
function ReporteCitas(props) {
  const [anio, setAnio] = createSignal(new Date().getFullYear());
  const [reporte, setReporte] = createSignal(null);
  const [cargando, setCargando] = createSignal(false);
  const [error, setError] = createSignal("");
  const [vista, setVista] = createSignal("profesional"); // CR-03: "profesional" | "estado"
  let solicitud = 0;

  const consultar = async () => {
    if (!anioValido(anio())) { setError("Selecciona un año válido."); return; }
    const actual = ++solicitud;
    setError(""); setCargando(true);
    try {
      const datos = await apiJson(`/reportes/citas?anio=${encodeURIComponent(anio())}`);
      if (actual === solicitud) setReporte(normalizarReporte(datos));
    } catch (err) {
      if (actual === solicitud) { setReporte(null); setError(err.message || "No se pudo generar el reporte."); }
    } finally { if (actual === solicitud) setCargando(false); }
  };
  onMount(consultar);

  const geo = createMemo(() => reporte() && geometriaBarras(reporte(), { ancho: ANCHO, alto: ALTO }));
  const geoEstado = createMemo(() => reporte() && geometriaApiladas(reporte(), { ancho: ANCHO, alto: ALTO }));
  const resumenEstados = createMemo(() => {
    const r = reporte();
    if (!r || !r.total) return "";
    return ESTADOS_REPORTE.map(({ clave, etiqueta }) => `${etiqueta}: ${r.totalesEstado[clave]}`).join(" · ");
  });
  const resumen = createMemo(() => {
    const r = reporte();
    if (!r || !r.total) return "";
    return `${r.total} citas en ${r.anio}; el mes con más citas fue ${MESES_LARGOS[r.mesPico]} (${r.totalesMes[r.mesPico]}).`;
  });

  return (
    <section class="reporte-card" aria-labelledby="reporte-titulo" aria-busy={cargando()}>
      <div class="reporte-header">
        <div>
          <h2 id="reporte-titulo">Citas por mes y profesional</h2>
          <p>{props.descripcion || "Cantidad de citas registradas en cada mes del año elegido."}</p>
        </div>
        <div class="reporte-controles">
          <label for="reporte-anio">Año</label>
          <select id="reporte-anio" value={anio()} disabled={cargando()} onChange={e => { setAnio(Number(e.currentTarget.value)); consultar(); }}>
            <For each={aniosDisponibles()}>{a => <option value={a}>{a}</option>}</For>
          </select>
          <label for="reporte-vista">Ver</label>
          <select id="reporte-vista" value={vista()} onChange={e => setVista(e.currentTarget.value)}>
            <option value="profesional">Por profesional</option>
            <option value="estado">Por estado de la cita</option>
          </select>
          <button class="btn btn-primary" disabled={cargando()} onClick={consultar}>{cargando() ? "Consultando…" : "Actualizar"}</button>
        </div>
      </div>

      <Show when={error()}><div class="reporte-error" role="alert">{error()}</div></Show>
      <Show when={cargando() && !reporte()}><p class="reporte-vacio" role="status">Generando el reporte…</p></Show>

      <Show when={reporte()}>
        {r => <Show when={r().total} fallback={<p class="reporte-vacio" role="status">No hay citas registradas en {r().anio}.</p>}>
          <p class="reporte-resumen" aria-live="polite">{resumen()}</p>
          <Show when={vista() === "profesional"}>
          <ul class="reporte-leyenda" aria-label="Profesionales">
            <For each={r().profesionales}>{(p, j) => <li><span class={`reporte-color serie-${j() % 6}`} aria-hidden="true" />{p.nombre} · {p.total}</li>}</For>
          </ul>
          <svg class="reporte-grafico" viewBox={`0 0 ${ANCHO} ${ALTO}`} role="img" aria-labelledby="reporte-grafico-desc">
            <desc id="reporte-grafico-desc">Gráfico de barras de citas por mes en {r().anio}. {resumen()}</desc>
            <For each={escalaY(r().maximo).marcas}>{m => {
              const y = geo().margen.arriba + geo().areaAlto - (m / geo().techo) * geo().areaAlto;
              return <g><line class="reporte-guia" x1={geo().margen.izquierda} x2={ANCHO - geo().margen.derecha} y1={y} y2={y} /><text class="reporte-eje" x={geo().margen.izquierda - 8} y={y + 4} text-anchor="end">{m}</text></g>;
            }}</For>
            <For each={geo().barras}>{b => <rect class={`serie-${b.profesional % 6}`} x={b.x} y={b.y} width={Math.max(1, b.ancho)} height={b.alto} rx="2"><title>{`${r().profesionales[b.profesional].nombre} · ${MESES_LARGOS[b.mes]}: ${b.valor} citas`}</title></rect>}</For>
            <For each={MESES_CORTOS}>{(m, i) => <text class="reporte-eje" x={geo().margen.izquierda + geo().grupo * (i() + 0.5)} y={ALTO - 10} text-anchor="middle">{m}</text>}</For>
          </svg>
          <div class="reporte-tabla-wrap">
            <table class="reporte-tabla">
              <caption>Detalle del reporte {r().anio}</caption>
              <thead><tr><th scope="col">Profesional</th><For each={MESES_CORTOS}>{m => <th scope="col">{m}</th>}</For><th scope="col">Total</th></tr></thead>
              <tbody>
                <For each={r().profesionales}>{p => <tr><th scope="row">{p.nombre}</th><For each={p.citasPorMes}>{v => <td>{v}</td>}</For><td><strong>{p.total}</strong></td></tr>}</For>
              </tbody>
              <Show when={r().profesionales.length > 1}>
                <tfoot><tr><th scope="row">Total</th><For each={r().totalesMes}>{v => <td>{v}</td>}</For><td><strong>{r().total}</strong></td></tr></tfoot>
              </Show>
            </table>
          </div>
          </Show>
          <Show when={vista() === "estado"}>
            <p class="reporte-resumen">{resumenEstados()}</p>
            <ul class="reporte-leyenda" aria-label="Estados de la cita">
              <For each={ESTADOS_REPORTE}>{(e, i) => <li><span class={`reporte-color estado-serie-${i()}`} aria-hidden="true" />{e.etiqueta} · {r().totalesEstado[e.clave]}</li>}</For>
            </ul>
            <svg class="reporte-grafico" viewBox={`0 0 ${ANCHO} ${ALTO}`} role="img" aria-labelledby="reporte-estado-desc">
              <desc id="reporte-estado-desc">Barras apiladas por estado de la cita en cada mes de {r().anio}. {resumenEstados()}</desc>
              <For each={escalaY(geoEstado().maximo).marcas}>{m => {
                const y = geoEstado().margen.arriba + geoEstado().areaAlto - (m / geoEstado().techo) * geoEstado().areaAlto;
                return <g><line class="reporte-guia" x1={geoEstado().margen.izquierda} x2={ANCHO - geoEstado().margen.derecha} y1={y} y2={y} /><text class="reporte-eje" x={geoEstado().margen.izquierda - 8} y={y + 4} text-anchor="end">{m}</text></g>;
              }}</For>
              <For each={geoEstado().segmentos}>{sg => <rect class={`estado-serie-${sg.estado}`} x={sg.x} y={sg.y} width={sg.ancho} height={Math.max(1, sg.alto)}><title>{`${ESTADOS_REPORTE[sg.estado].etiqueta} · ${MESES_LARGOS[sg.mes]}: ${sg.valor} citas`}</title></rect>}</For>
              <For each={MESES_CORTOS}>{(m, i) => <text class="reporte-eje" x={geoEstado().margen.izquierda + geoEstado().grupo * (i() + 0.5)} y={ALTO - 10} text-anchor="middle">{m}</text>}</For>
            </svg>
            <div class="reporte-tabla-wrap">
              <table class="reporte-tabla">
                <caption>Citas por estado y profesional en {r().anio}</caption>
                <thead><tr><th scope="col">Profesional</th><For each={ESTADOS_REPORTE}>{e => <th scope="col">{e.etiqueta}</th>}</For><th scope="col">Total</th></tr></thead>
                <tbody>
                  <For each={r().profesionales}>{p => <tr><th scope="row">{p.nombre}</th><For each={ESTADOS_REPORTE}>{e => <td>{p.totalesPorEstado[e.clave]}</td>}</For><td><strong>{p.total}</strong></td></tr>}</For>
                </tbody>
                <Show when={r().profesionales.length > 1}>
                  <tfoot><tr><th scope="row">Total</th><For each={ESTADOS_REPORTE}>{e => <td>{r().totalesEstado[e.clave]}</td>}</For><td><strong>{r().total}</strong></td></tr></tfoot>
                </Show>
              </table>
            </div>
          </Show>
        </Show>}
      </Show>
    </section>
  );
}

export default ReporteCitas;
