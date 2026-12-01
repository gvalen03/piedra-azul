import test from "node:test";
import assert from "node:assert/strict";
import { crearControlInactividad, CLAVE_ULTIMA_ACTIVIDAD } from "./inactividad.js";

const QUINCE_MINUTOS_MS = 15 * 60 * 1000;

class RelojFalso {
  constructor() {
    this.instante = 1000000;
    this.siguienteId = 1;
    this.temporizadores = new Map();
  }

  programar = (callback, demora) => {
    const id = this.siguienteId++;
    this.temporizadores.set(id, { callback, vence: this.instante + demora });
    return id;
  };

  cancelar = id => this.temporizadores.delete(id);

  avanzar = demora => {
    const limite = this.instante + demora;
    let proximo;

    while ((proximo = [...this.temporizadores.entries()]
      .filter(([, temporizador]) => temporizador.vence <= limite)
      .sort((a, b) => a[1].vence - b[1].vence)[0])) {
      const [id, temporizador] = proximo;
      this.instante = temporizador.vence;
      this.temporizadores.delete(id);
      temporizador.callback();
    }

    this.instante = limite;
  };
}

class AlmacenamientoFalso {
  valores = new Map();

  getItem(clave) {
    return this.valores.get(clave) ?? null;
  }

  setItem(clave, valor) {
    this.valores.set(clave, valor);
  }
}

class ObjetivoFalso {
  listeners = new Map();

  addEventListener(evento, callback) {
    if (!this.listeners.has(evento)) this.listeners.set(evento, new Set());
    this.listeners.get(evento).add(callback);
  }

  removeEventListener(evento, callback) {
    this.listeners.get(evento)?.delete(callback);
  }

  emitir(evento) {
    for (const callback of this.listeners.get(evento) || []) callback();
  }
}

function prepararControl({ ultimaActividad } = {}) {
  const reloj = new RelojFalso();
  const almacenamiento = new AlmacenamientoFalso();
  const objetivo = new ObjetivoFalso();
  let autenticado = true;
  let expiraciones = 0;
  if (ultimaActividad !== undefined) almacenamiento.setItem(CLAVE_ULTIMA_ACTIVIDAD, String(ultimaActividad));

  const control = crearControlInactividad({
    estaAutenticado: () => autenticado,
    alExpirar: () => { expiraciones++; },
    almacenamiento,
    objetivo,
    ahora: () => reloj.instante,
    programar: reloj.programar,
    cancelar: reloj.cancelar
  });

  return {
    control,
    reloj,
    almacenamiento,
    objetivo,
    expiraciones: () => expiraciones,
    desautenticar: () => { autenticado = false; }
  };
}

test("cierra la sesión al completar 15 minutos sin actividad", () => {
  const { control, reloj, expiraciones } = prepararControl();
  control.iniciar();

  reloj.avanzar(QUINCE_MINUTOS_MS - 1);
  assert.equal(expiraciones(), 0);

  reloj.avanzar(1);
  assert.equal(expiraciones(), 1);
});

for (const evento of ["pointerdown", "keydown", "scroll", "touchstart"]) {
  test(`reinicia el plazo de inactividad al recibir ${evento}`, () => {
    const { control, reloj, objetivo, expiraciones, almacenamiento } = prepararControl();
    control.iniciar();
    reloj.avanzar(14 * 60 * 1000);
    objetivo.emitir(evento);

    assert.equal(Number(almacenamiento.getItem(CLAVE_ULTIMA_ACTIVIDAD)), reloj.instante);
    reloj.avanzar(QUINCE_MINUTOS_MS - 1);
    assert.equal(expiraciones(), 0);

    reloj.avanzar(1);
    assert.equal(expiraciones(), 1);
  });
}

test("reanuda el temporizador con el tiempo restante de la última actividad guardada", () => {
  const relojInicial = 1000000;
  const restante = 5000;
  const { control, reloj, expiraciones } = prepararControl({
    ultimaActividad: relojInicial - QUINCE_MINUTOS_MS + restante
  });
  control.iniciar();

  reloj.avanzar(restante - 1);
  assert.equal(expiraciones(), 0);

  reloj.avanzar(1);
  assert.equal(expiraciones(), 1);
});

test("detener el control cancela el cierre y elimina los listeners", () => {
  const { control, reloj, objetivo, expiraciones } = prepararControl();
  control.iniciar();
  control.detener();
  objetivo.emitir("pointerdown");
  reloj.avanzar(QUINCE_MINUTOS_MS);

  assert.equal(expiraciones(), 0);
  assert.equal([...objetivo.listeners.values()].every(listeners => listeners.size === 0), true);
});
