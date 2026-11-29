// Lógica pura del reporte anual (RF-07): años disponibles, escala y series.
// Separada del componente para poder probarla sin navegador.

export const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
export const ANIO_MINIMO = 2020;

// KAN-55: años que ofrece el selector, del más reciente al más antiguo.
export function aniosDisponibles(anioActual = new Date().getFullYear(), minimo = ANIO_MINIMO) {
  const anios = [];
  for (let a = anioActual + 1; a >= minimo; a--) anios.push(a);
  return anios;
}

export function anioValido(valor) {
  return /^(19|[2-9][0-9])[0-9]{2}$/.test(String(valor ?? ""));
}

// Tope "redondo" del eje Y y sus marcas (mínimo 4 para que el gráfico no quede vacío).
export function escalaY(maximo) {
  const tope = Math.max(4, maximo);
  const paso = Math.max(1, Math.ceil(tope / 4));
  const techo = paso * 4;
  return { techo, marcas: [0, paso, paso * 2, paso * 3, techo] };
}

// KAN-56: normaliza la respuesta de GET /api/reportes/citas.
export function normalizarReporte(datos) {
  const profesionales = (datos?.profesionales ?? []).map(p => ({
    id: p.profesionalId,
    nombre: `${p.nombre ?? ""} ${p.apellido ?? ""}`.trim() || `Profesional ${p.profesionalId}`,
    citasPorMes: Array.from({ length: 12 }, (_, i) => Number(p.citasPorMes?.[i] ?? 0)),
    total: Number(p.totalAnual ?? 0)
  }));
  const totalesMes = Array.from({ length: 12 }, (_, i) => profesionales.reduce((s, p) => s + p.citasPorMes[i], 0));
  const maximo = Math.max(0, ...profesionales.flatMap(p => p.citasPorMes));
  const total = profesionales.reduce((s, p) => s + p.total, 0);
  const mesPico = total ? totalesMes.indexOf(Math.max(...totalesMes)) : -1;
  return { anio: datos?.anio, profesionales, totalesMes, maximo, total, mesPico };
}

// KAN-57: geometría de las barras agrupadas (una por profesional en cada mes).
export function geometriaBarras(reporte, { ancho, alto, margen = { arriba: 16, derecha: 12, abajo: 32, izquierda: 40 } }) {
  const { techo } = escalaY(reporte.maximo);
  const areaAncho = ancho - margen.izquierda - margen.derecha;
  const areaAlto = alto - margen.arriba - margen.abajo;
  const grupo = areaAncho / 12;
  const n = Math.max(1, reporte.profesionales.length);
  const barra = Math.min(28, (grupo * 0.8) / n);
  const barras = [];
  reporte.profesionales.forEach((p, j) => {
    p.citasPorMes.forEach((valor, mes) => {
      const h = (valor / techo) * areaAlto;
      const x = margen.izquierda + mes * grupo + (grupo - barra * n) / 2 + j * barra;
      barras.push({ profesional: j, mes, valor, x, y: margen.arriba + areaAlto - h, ancho: barra - 2, alto: h });
    });
  });
  return { barras, grupo, areaAlto, techo, margen };
}
