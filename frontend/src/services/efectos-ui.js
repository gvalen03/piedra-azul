// Efectos visuales de la interfaz (solo presentación, no toca la lógica).
// - Sombra en la barra superior al desplazarse.
// - Onda al hacer clic en los botones.
// - Botón flotante para volver arriba.
// Respeta la preferencia del sistema de reducir el movimiento.

const reducirMovimiento = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const BARRAS = ".medico-topbar, .citas-header, .login-topbar";
const BOTONES = ".btn, .medico-outline, .citas-btn-outline, .pa-arriba";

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
