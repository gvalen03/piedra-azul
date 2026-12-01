// Marca de PiedraAzul: cruz médica sobre un mosaico con el degradado de la paleta.
let siguienteId = 0;

function Marca(props) {
  const id = `pa-marca-${++siguienteId}`;
  return (
    <svg class="marca-icono" viewBox="0 0 48 48" width={props.tam} height={props.tam} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#062B59" />
          <stop offset="0.6" stop-color="#074D8D" />
          <stop offset="1" stop-color="#18BED2" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill={`url(#${id})`} />
      <circle cx="38" cy="10" r="12" fill="#64EBD0" opacity="0.28" />
      <path d="M19 10h10v9h9v10h-9v9H19v-9h-9V19h9z" fill="#fff" />
    </svg>
  );
}

export default function Logo(props) {
  return props.completo
    ? (
      <span class={`marca-completa ${props.class ?? ""}`}>
        <Marca tam={76} />
        <span class="marca-texto marca-texto-grande">Piedra<b>Azul</b></span>
      </span>
    )
    : (
      <span class={`marca ${props.class ?? ""}`}>
        <Marca tam={38} />
        <span class="marca-texto">Piedra<b>Azul</b></span>
      </span>
    );
}
