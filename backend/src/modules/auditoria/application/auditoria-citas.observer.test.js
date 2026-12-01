import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { AuditoriaCitasObserver } from "./auditoria-citas.observer.js";

const esperar = () => new Promise(r => setImmediate(r));

test("Observer: registra en auditoría cada evento de cita publicado en el bus", async () => {
  const registros = [];
  const bus = new EventEmitter();
  new AuditoriaCitasObserver({ auditoriaService: { registrar: async r => registros.push(r) } }).suscribir(bus);
  bus.emit("cita.creada", { id: 7, fecha: "2026-12-02", hora_inicio: "09:00:00", estado: "PROGRAMADA" });
  bus.emit("cita.cancelada", { id: 7, fecha: "2026-12-02", hora_inicio: "09:00:00", estado: "CANCELADA", justificacion_cancelacion: "Viaje" });
  await esperar();
  assert.deepEqual(registros.map(r => r.tipoEvento), ["CITA_CREADA", "CITA_CANCELADA"]);
  assert.equal(registros[1].entidadId, "7");
  assert.match(registros[1].datosAdicionales, /Viaje/);
});

test("Observer: un fallo del observador no se propaga al sujeto", async () => {
  const bus = new EventEmitter();
  const errores = [];
  new AuditoriaCitasObserver({ auditoriaService: { registrar: async () => { throw new Error("BD caída"); } }, logger: { error: (...a) => errores.push(a) } }).suscribir(bus);
  assert.doesNotThrow(() => bus.emit("cita.confirmada", { id: 1, fecha: "2026-12-02", hora_inicio: "09:00" }));
  await esperar();
  assert.equal(errores.length, 1);
});

test("CR-03: el observador audita cita.inasistencias", async () => {
  const registros = [];
  const bus = new EventEmitter();
  new AuditoriaCitasObserver({ auditoriaService: { registrar: async r => registros.push(r) } }).suscribir(bus);
  bus.emit("cita.inasistencia", { id: 9, fecha: "2026-12-01", hora_inicio: "08:00:00", estado: "INASISTENCIA", actor: "kc-medico1" });
  await new Promise(r => setImmediate(r));
  assert.equal(registros[0].tipoEvento, "CITA_INASISTENCIA");
  assert.equal(registros[0].realizadoPor, "kc-medico1");
  assert.match(registros[0].descripcion, /no asistió/);
});
