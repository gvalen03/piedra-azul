// Efectos visuales de la interfaz (solo presentación, no toca la lógica).
// - Sombra en la barra superior al desplazarse.
// - Onda al hacer clic en los botones.
// - Botón flotante para volver arriba.
// - Cualquier aviso nuevo (éxito o error) se desplaza a la vista si quedó fuera de pantalla.
// Respeta la preferencia del sistema de reducir el movimiento.

const reducirMovimiento = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const BARRAS = ".medico-topbar, .citas-header, .login-topbar";
const BOTONES = ".btn, .medico-outline, .citas-btn-outline, .pa-arriba";
// Avisos generales del programa (no incluye las validaciones junto a cada campo).
export const AVISOS = [
  ".citas-notice", ".medico-error", ".admin-success", ".paciente-success",
  ".disponibilidad-success", ".reporte-error", ".login-error", ".notice", ".error[role=alert]"
].join(", ");

const fueraDeVista = elemento => {
  const caja = elemento.getBoundingClientRect();
  const alto = window.innerHeight || document.documentElement.clientHeight;
  const barra = document.querySelector(BARRAS)?.getBoundingClientRect().height ?? 0;
  return caja.top < barra || caja.bottom > alto;
};

function vigilarAvisos() {
  const pendientes = new Set();
  let programado = false;
  const mostrar = () => {
    programado = false;
    const aviso = [...pendientes].find(el => el.isConnected);
    pendientes.clear();
    if (aviso && fueraDeVista(aviso)) {
      aviso.scrollIntoView({ behavior: reducirMovimiento() ? "auto" : "smooth", block: "center" });
    }
  };
  const registrar = elemento => {
    if (!(elemento instanceof Element)) return;
    const aviso = elemento.matches(AVISOS) ? elemento : elemento.closest(AVISOS) || elemento.querySelector?.(AVISOS);
    if (!aviso) return;
    pendientes.add(aviso);
    if (!programado) { programado = true; requestAnimationFrame(() => requestAnimationFrame(mostrar)); }
  };
  new MutationObserver(cambios => {
    for (const cambio of cambios) {
      if (cambio.type === "characterData") registrar(cambio.target.parentElement);
      else cambio.addedNodes.forEach(nodo => registrar(nodo.nodeType === 3 ? nodo.parentElement : nodo));
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}

// La página de inicio de sesión desplaza su propio contenedor; el resto, la ventana.
const contenedorDesplazable = () => document.querySelector(".login-page") || window;
const desplazamiento = contenedor => (contenedor === window ? window.scrollY : contenedor.scrollTop);

function crearBotonArriba() {
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "pa-arriba";
  boton.setAttribute("aria-label", "Volver arriba");
  boton.title = "Volver arriba";
  boton.textContent = "↑";
  boton.addEventListener("click", () => {
    contenedorDesplazable().scrollTo({ top: 0, behavior: reducirMovimiento() ? "auto" : "smooth" });
  });
  document.body.appendChild(boton);
  return boton;
}

export function iniciarEfectosUi() {
  if (typeof window === "undefined" || window.__efectosPiedraAzul) return;
  window.__efectosPiedraAzul = true;

  const botonArriba = crearBotonArriba();
  vigilarAvisos();
  let pendiente = false;
  const actualizar = () => {
    pendiente = false;
    const y = desplazamiento(contenedorDesplazable());
    document.querySelectorAll(BARRAS).forEach(barra => barra.classList.toggle("pa-con-sombra", y > 8));
    botonArriba.classList.toggle("visible", y > 420);
  };
  const alDesplazar = () => {
    if (!pendiente) { pendiente = true; requestAnimationFrame(actualizar); }
  };
  // capture: también recibe el desplazamiento de contenedores internos (login).
  document.addEventListener("scroll", alDesplazar, { passive: true, capture: true });
  window.addEventListener("resize", alDesplazar, { passive: true });

  document.addEventListener("pointerdown", evento => {
    if (reducirMovimiento() || evento.button !== 0) return;
    const boton = evento.target.closest?.(BOTONES);
    if (!boton || boton.disabled) return;
    const caja = boton.getBoundingClientRect();
    const tam = Math.max(caja.width, caja.height);
    const onda = document.createElement("span");
    onda.className = "pa-onda";
    onda.style.width = onda.style.height = `${tam}px`;
    onda.style.left = `${evento.clientX - caja.left - tam / 2}px`;
    onda.style.top = `${evento.clientY - caja.top - tam / 2}px`;
    boton.appendChild(onda);
    onda.addEventListener("animationend", () => onda.remove(), { once: true });
  });
}
