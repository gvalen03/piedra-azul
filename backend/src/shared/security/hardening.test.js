import test from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import { registrarEndurecimiento, acotarEnteros, MAX_ID } from "./hardening.js";

async function app() {
  const a = Fastify();
  await registrarEndurecimiento(a, { CORS_ORIGINS: "https://gvalen03.github.io" });
  a.get("/x", { schema: { querystring: { type: "object", properties: { id: { type: "integer" } } } } }, async () => ({ ok: true }));
  a.get("/boom", async () => { throw Object.assign(new Error('value "1e40" is out of range for type bigint'), { code: "22003" }); });
  a.get("/falla", async () => { throw new Error("detalle interno de PostgreSQL"); });
  return a;
}

test("acotarEnteros agrega límites seguros a enteros anidados", () => {
  const s = { type: "object", properties: { id: { type: "integer" }, n: { type: ["integer", "null"], maximum: 5 } } };
  acotarEnteros(s);
  assert.equal(s.properties.id.maximum, MAX_ID);
  assert.equal(s.properties.n.maximum, 5);
});

test("ZAP 30003: un entero desbordado se rechaza con 400 y no llega a la base de datos", async () => {
  const a = await app();
  assert.equal((await a.inject("/x?id=79638656178170766043191066767823892277152058")).statusCode, 400);
  assert.equal((await a.inject("/x?id=7")).statusCode, 200);
  assert.equal((await a.inject("/boom")).statusCode, 400);
});

test("ZAP 40040: CORS no refleja orígenes desconocidos", async () => {
  const a = await app();
  const ajeno = await a.inject({ url: "/x", headers: { origin: "http://nGOmg9Zc.com" } });
  assert.equal(ajeno.headers["access-control-allow-origin"], undefined);
  const propio = await a.inject({ url: "/x", headers: { origin: "https://gvalen03.github.io" } });
  assert.equal(propio.headers["access-control-allow-origin"], "https://gvalen03.github.io");
});

test("ZAP 10038/10020/10021: la API envía CSP, anti-clickjacking y nosniff", async () => {
  const r = await (await app()).inject("/x");
  assert.match(r.headers["content-security-policy"], /frame-ancestors 'none'/);
  assert.equal(r.headers["x-frame-options"], "SAMEORIGIN");
  assert.equal(r.headers["x-content-type-options"], "nosniff");
});

test("los errores 500 no exponen mensajes internos", async () => {
  const r = await (await app()).inject("/falla");
  assert.equal(r.statusCode, 500);
  assert.equal(r.json().error, "Error interno del servidor");
});
