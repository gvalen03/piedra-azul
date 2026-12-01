import { setupServer } from "msw/node";

// Servidor falso compartido; cada prueba registra sus respuestas con servidor.use(...).
export const API = "http://api.prueba/api";
export const servidor = setupServer();
