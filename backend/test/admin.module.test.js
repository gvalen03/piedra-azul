import test from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import jwt from "jsonwebtoken";
import { AdminService } from "../src/modules/admin/application/admin.service.js";
import { AdminRepository } from "../src/modules/admin/infrastructure/admin.repository.js";
import { adminRoutes } from "../src/modules/admin/web/admin.routes.js";
import { authPlugin } from "../src/modules/auth/plugins/auth.js";

const usuario = { username: "nuevo", nombre: "Nuevo", email: "nuevo@example.com", rol: "AGENDADOR", activo: true };
test("crear usuario exige contraseña y solo entrega su hash al repositorio", async () => {
  let recibido;
  const service = new AdminService({ repository: { guardarUsuario: async (_id, d) => { recibido = d; return { id: 1 }; } }, passwordService: { hash: async p => { assert.equal(p, "clave-segura"); return "hash"; } } });
  await assert.rejects(service.guardar("usuarios", null, usuario, "admin"), { statusCode: 400 });
  await service.guardar("usuarios", null, { ...usuario, password: "clave-segura" }, "admin");
  assert.equal(recibido.passwordHash, "hash"); assert.equal("password" in recibido, false);
  await service.guardar("usuarios", 1, usuario, "admin");
  assert.equal(recibido.passwordHash, undefined);
  await assert.rejects(service.guardar("usuarios", 1, { ...usuario, password: "á".repeat(40) }, "admin"), { statusCode: 400 });
});
test("edita la cuenta propia en Keycloak sin permitir cambiar su rol", async () => {
  const llamadas = [];
  const service = new AdminService({
    repository: {
      cuentaKeycloakPropia: async () => ({ id: 1, username: "admin", keycloak_subject: "sub-admin", rol: "ADMINISTRADOR" }),
      actualizarCuentaKeycloakPropia: async (...args) => { llamadas.push(["local", ...args]); return { id: 1 }; }
    },
    passwordService: {},
    keycloakClient: { actualizarUsuario: async (...args) => llamadas.push(["keycloak", ...args]) }
  });
  const datos = { username: "admin", nombre: "Admin", apellido: "Piedra", numeroDocumento: "1", email: "admin@example.com", rol: "ADMINISTRADOR", password: "clave-segura" };
  await service.guardarCuentaKeycloakPropia(1, datos, "admin");
  assert.equal(llamadas[0][0], "keycloak");
  await assert.rejects(() => service.guardarCuentaKeycloakPropia(1, { ...datos, rol: "AGENDADOR" }, "admin"), /propio rol/);
});
test("un administrador actualiza una cuenta existente sin permitir cambiar su rol", async () => {
  const llamadas = [];
  const service = new AdminService({
    repository: {
      cuentaKeycloakEditable: async () => ({ id: 7, username: "paciente1", keycloak_subject: "sub-paciente", rol: "PACIENTE" }),
      actualizarCuentaKeycloak: async (...args) => { llamadas.push(["local", ...args]); return { id: 7 }; }
    },
    passwordService: {},
    keycloakClient: { actualizarUsuario: async (...args) => llamadas.push(["keycloak", ...args]) }
  });
  const datos = { username: "paciente1", nombre: "Juan", apellido: "Pérez", numeroDocumento: "99990001", email: "paciente1@example.test", rol: "PACIENTE", password: "clave-segura" };

  await service.guardarCuentaKeycloak(7, datos, "administrador1");
  assert.deepEqual(llamadas.map(([origen]) => origen), ["keycloak", "local"]);
  await assert.rejects(() => service.guardarCuentaKeycloak(7, { ...datos, rol: "AGENDADOR" }, "administrador1"), /cambiar el rol/);
});
test("cambia el estado de una cuenta sin depender de Keycloak", async () => {
  const llamadas = [];
  const service = new AdminService({
    repository: { cambiarEstadoCuentaKeycloak: async (...args) => { llamadas.push(args); return { id: 2, activo: false }; } },
    passwordService: {}
  });
  assert.deepEqual(await service.cambiarEstadoCuentaKeycloak(2, false, "admin"), { id: 2, activo: false });
  assert.deepEqual(llamadas, [[2, false, "admin"]]);
});
test("sincroniza los perfiles vinculados al cambiar el estado de una cuenta", async () => {
  const llamadas = [];
  const client = { query: async (sql, params) => {
    llamadas.push([sql, params]);
    if (sql.startsWith("SELECT id FROM usuarios WHERE username=")) return { rows: [{ id: 1 }] };
    if (sql.startsWith("SELECT id, username, keycloak_subject, persona_id")) return { rows: [{ id: 2, username: "paciente1", persona_id: 30 }] };
    return { rows: [{ id: 1 }] };
  }, release() {} };
  const repo = new AdminRepository({ connect: async () => client });
  await repo.cambiarEstadoCuentaKeycloak(2, true, "admin");
  assert.deepEqual(llamadas.find(([sql]) => sql.startsWith("UPDATE profesionales SET activo"))[1], [true, 30]);
  assert.deepEqual(llamadas.find(([sql]) => sql.startsWith("UPDATE pacientes SET estado"))[1], ["ACTIVO", 30]);
});
function repositorio({
  propio = false,
  ultimo = false,
  vinculado = false,
  falloAuditoria = false,
  dependencias = {},
  perfilExiste = true,
  actorAdmin = true,
  falloFk = false
} = {}) {
  const llamadas = [];
  const client = { query: async (sql, params) => {
    llamadas.push([sql, params]);
    if (sql.startsWith("SELECT id, username")) return { rows: [{ id: 1, username: propio ? "admin" : "otro", rol: "ADMINISTRADOR", activo: true }] };
    if (sql.includes("rol='ADMINISTRADOR' AND activo=TRUE AND id<>")) return { rows: ultimo ? [] : [{ id: 2 }] };
    if (sql.startsWith("SELECT id FROM usuarios WHERE persona_id=")) return { rows: vinculado ? [{ id: 8 }] : [] };
    if (sql.startsWith("SELECT id FROM usuarios WHERE username=")) return { rows: actorAdmin ? [{ id: 1 }] : [] };
    if (sql.includes("FOR UPDATE")) return { rows: perfilExiste ? [{ id: 3, persona_id: 30, activo: true }] : [] };
    if (/^\s*SELECT\s+EXISTS/.test(sql)) {
      const campos = [...sql.matchAll(/AS (\w+)/g)].map(([, campo]) => campo);
      return { rows: [Object.fromEntries(campos.map(campo => [campo, Boolean(dependencias[campo])]))] };
    }
    if (sql.startsWith("DELETE FROM")) {
      if (falloFk) throw Object.assign(new Error("foreign key violation"), { code: "23503" });
      return { rows: [{ id: 3 }] };
    }
    if (sql.startsWith("INSERT INTO auditorias") && falloAuditoria) throw new Error("Auditoría no disponible");
    return { rows: [{ id: 1 }] };
  }, release: () => llamadas.push(["release"]) };
  return { repo: new AdminRepository({ connect: async () => client }), llamadas };
}
test("no permite que el administrador cambie su propio rol", async () => {
  const { repo, llamadas } = repositorio({ propio: true });
  await assert.rejects(repo.guardarUsuario(1, usuario, "admin"), /propio rol/);
  assert.deepEqual(llamadas.slice(-2).map(x => x[0]), ["ROLLBACK", "release"]);
});
test("no permite que el administrador desactive su propia cuenta", async () => {
  const { repo, llamadas } = repositorio({ propio: true });
  await assert.rejects(repo.guardarUsuario(1, { ...usuario, rol: "ADMINISTRADOR", activo: false }, "admin"), /desactivar tu propia cuenta/);
  assert.deepEqual(llamadas.slice(-2).map(x => x[0]), ["ROLLBACK", "release"]);
});
test("no permite eliminar el último administrador activo", async () => {
  const { repo } = repositorio({ ultimo: true });
  await assert.rejects(repo.guardarUsuario(1, usuario, "admin"), { statusCode: 409 });
});
test("rechaza perfiles faltantes y vinculados a otras cuentas", async () => {
  const { repo } = repositorio({ vinculado: true });
  await assert.rejects(repo.guardarUsuario(null, { ...usuario, rol: "MEDICO_TERAPISTA" }, "admin"), /Selecciona el perfil/);
  await assert.rejects(repo.guardarUsuario(null, { ...usuario, rol: "MEDICO_TERAPISTA", profesionalId: 3 }, "admin"), { statusCode: 409 });
});
test("guarda usuario y auditoría juntos sin exponer contraseña", async () => {
  const { repo, llamadas } = repositorio();
  await repo.guardarUsuario(null, { ...usuario, passwordHash: "hash-secreto" }, "admin");
  const insert = llamadas.find(([sql]) => sql.startsWith("INSERT INTO usuarios"));
  assert.ok(!insert[0].split("RETURNING")[1].includes("password"));
  const audit = llamadas.find(([sql]) => sql.startsWith("INSERT INTO auditorias"));
  assert.equal(audit[1].includes("hash-secreto"), false);
  assert.deepEqual(llamadas.slice(-2).map(x => x[0]), ["COMMIT", "release"]);
});
test("revierte cambios si falla auditoría", async () => {
  const { repo, llamadas } = repositorio({ falloAuditoria: true });
  await assert.rejects(repo.guardarPerfil("profesionales", null, { nombre: "Ana", apellido: "G", numeroDocumento: "1", activo: true }, "admin"), /Auditoría/);
  assert.deepEqual(llamadas.slice(-2).map(x => x[0]), ["ROLLBACK", "release"]);
});

test("impide desactivar un profesional desde la edición del perfil", async () => {
  const { repo } = repositorio();

  await assert.rejects(
    repo.guardarPerfil(
      "profesionales",
      3,
      {
        nombre: "Ana",
        apellido: "G",
        numeroDocumento: "1",
        activo: false
      },
      "admin"
    ),
    { statusCode: 409 }
  );
});

test("desactiva al profesional, cancela sus citas y sincroniza la cuenta", async () => {
  const llamadas = [];

  const client = {
    query: async (sql, params) => {
      llamadas.push([sql, params]);

      if (sql.startsWith("SELECT id FROM usuarios WHERE username=")) {
        return { rows: [{ id: 1 }] };
      }

      if (sql.includes("FROM profesionales") && sql.includes("FOR UPDATE")) {
        return { rows: [{ persona_id: 30, activo: true }] };
      }

      if (/UPDATE\s+citas/.test(sql)) {
        return { rows: [{ id: 4 }] };
      }

      return { rows: [{ id: 1 }] };
    },
    release() {}
  };

  const repo = new AdminRepository({ connect: async () => client });

  const resultado = await repo.cambiarEstadoPerfil(
    "profesionales",
    3,
    false,
    "admin",
    "Baja administrativa justificada"
  );

  assert.equal(resultado.activo, false);
  assert.equal(resultado.citasCanceladas, 1);

  const sincronizacion = llamadas.find(([sql]) =>
    /UPDATE usuarios\s+SET activo\s*=\s*\$1/.test(sql)
  );

  assert.deepEqual(sincronizacion[1], [false, 30]);

  const auditorias = llamadas.filter(([sql]) =>
    sql.includes("INSERT INTO auditorias")
  );

  assert.equal(auditorias.length, 2);
  assert.equal(auditorias[0][1][0], "CITA_CANCELADA_DESACTIVACION");
  assert.equal(auditorias[1][1][0], "PROFESIONALES_DESACTIVADO");
});

for (const [tipo, campos] of [
  ["profesionales", ["citas", "controles", "disponibilidad", "cuenta"]],
  ["pacientes", ["citas", "historia", "controles", "cuenta"]]
]) {
  for (const campo of campos) {
    test(`bloquea la eliminación de ${tipo} con dependencia ${campo}`, async () => {
      const { repo, llamadas } = repositorio({ dependencias: { [campo]: true } });
      await assert.rejects(repo.eliminarPerfil(tipo, 3, "admin"), {
        statusCode: 409,
        message: /Desactívalo en lugar de eliminarlo/
      });
      const consulta = llamadas.find(([sql]) => /^\s*SELECT\s+EXISTS/.test(sql))[0];
      assert.match(consulta, /FROM citas/);
      assert.doesNotMatch(consulta, /estado\s*=/i);
      assert.equal(llamadas.some(([sql]) => sql.startsWith("DELETE FROM")), false);
      assert.equal(llamadas.some(([sql]) => sql.startsWith("INSERT INTO auditorias")), false);
      assert.deepEqual(llamadas.slice(-2).map(x => x[0]), ["ROLLBACK", "release"]);
    });
  }
}
test("elimina perfiles libres y conserva auditoría mínima dentro de la transacción", async () => {
  const { repo, llamadas } = repositorio();
  assert.deepEqual(await repo.eliminarPerfil("profesionales", 3, "admin"), { id: 3, tipo: "profesionales", eliminado: true });
  const auditoria = llamadas.findIndex(([sql]) => sql.startsWith("INSERT INTO auditorias"));
  const eliminacion = llamadas.findIndex(([sql]) => sql.startsWith("DELETE FROM profesionales"));
  assert.ok(auditoria >= 0 && auditoria < eliminacion);
  assert.deepEqual(llamadas[auditoria][1], [
    "PROFESIONALES_ELIMINADO",
    "Actualización de profesionales",
    "3",
    "admin",
  ]);
  assert.deepEqual(llamadas.slice(-2).map(x => x[0]), ["COMMIT", "release"]);
});
test("no elimina si falla la auditoría", async () => {
  const { repo, llamadas } = repositorio({ falloAuditoria: true });
  await assert.rejects(repo.eliminarPerfil("pacientes", 3, "admin"), /Auditoría/);
  assert.equal(llamadas.some(([sql]) => sql.startsWith("DELETE FROM")), false);
  assert.deepEqual(llamadas.slice(-2).map(x => x[0]), ["ROLLBACK", "release"]);
});
test("una FK no inventariada también bloquea y revierte la eliminación", async () => {
  const { repo, llamadas } = repositorio({ falloFk: true });
  await assert.rejects(repo.eliminarPerfil("profesionales", 3, "admin"), {
    statusCode: 409,
    message: /perfil seleccionado ya no existe/
  });
  assert.deepEqual(llamadas.slice(-2).map(x => x[0]), ["ROLLBACK", "release"]);
});
test("no permite eliminar sin perfil ni con actor sin privilegios", async () => {
  const faltante = repositorio({ perfilExiste: false });
  await assert.rejects(faltante.repo.eliminarPerfil("profesionales", 3, "admin"), { statusCode: 404 });
  const sinPermiso = repositorio({ actorAdmin: false });
  await assert.rejects(sinPermiso.repo.eliminarPerfil("pacientes", 3, "admin"), { statusCode: 403 });
});
test("administración requiere sesión vigente de administrador", async t => {
  const previo = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "secreto-solo-pruebas-admin";
  const fecha = "2026-09-27T10:00:00Z";
  let cuenta = { id: 1, username: "admin", rol: "ADMINISTRADOR", activo: true, updated_at: fecha };
  const app = Fastify();
  t.after(async () => { await app.close(); if (previo === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previo; });
  await app.register(authPlugin, { db: { query: async () => ({ rows: [cuenta] }) } });
  app.decorate("adminRepository", { listar: async () => [] });
  const eliminaciones = [];
  app.decorate("adminService", {
    guardar: async () => ({ id: 1 }),
    eliminarPerfil: async (...args) => { eliminaciones.push(args); return { id: 3, eliminado: true }; }
  });
  await app.register(adminRoutes, { prefix: "/admin" });
  const token = rol => ({ authorization: `Bearer ${jwt.sign({ rol, version: Date.parse(fecha) }, process.env.JWT_SECRET, { subject: "admin" })}` });
  assert.equal((await app.inject("/admin/usuarios")).statusCode, 401);
  assert.equal((await app.inject({ url: "/admin/usuarios", headers: token("ADMINISTRADOR") })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/admin/profesionales", headers: token("ADMINISTRADOR"), payload: { nombre: " ", apellido: "G", numeroDocumento: "1", activo: true } })).statusCode, 400);
  assert.equal((await app.inject({ method: "DELETE", url: "/admin/profesionales/3", headers: token("ADMINISTRADOR") })).statusCode, 200);
  assert.deepEqual(eliminaciones, [["profesionales", 3, "admin"]]);
  assert.equal((await app.inject({ method: "DELETE", url: "/admin/usuarios/3", headers: token("ADMINISTRADOR") })).statusCode, 404);
  cuenta = { ...cuenta, rol: "AGENDADOR" };
  assert.equal((await app.inject({ url: "/admin/usuarios", headers: token("AGENDADOR") })).statusCode, 403);
  assert.equal((await app.inject({ method: "DELETE", url: "/admin/pacientes/3", headers: token("AGENDADOR") })).statusCode, 403);
  cuenta = { ...cuenta, rol: "ADMINISTRADOR", activo: false };
  assert.equal((await app.inject({ url: "/admin/usuarios", headers: token("ADMINISTRADOR") })).statusCode, 401);
  cuenta = { ...cuenta, activo: true, updated_at: "2026-09-27T10:01:00Z" };
  assert.equal((await app.inject({ url: "/admin/usuarios", headers: token("ADMINISTRADOR") })).statusCode, 401);
});
