const fallo = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const perfiles = new Set(["profesionales", "pacientes"]);
const usuarioPublico = `u.id, u.username, pe.nombre, pe.apellido, pe.email, u.rol, u.activo,
  pr.id AS profesional_id, pa.id AS paciente_id`;
const perfilSelect = tipo => tipo === "profesionales"
  ? `SELECT pr.id, pr.persona_id, pe.nombre, pe.apellido, pe.numero_documento, pe.email, pe.telefono, pr.activo
     FROM profesionales pr JOIN personas pe ON pe.id=pr.persona_id`
  : `SELECT pa.id, pa.persona_id, pe.nombre, pe.apellido, pe.numero_documento, pe.fecha_nacimiento::text AS fecha_nacimiento,
       pe.email, pe.telefono, pe.direccion, pe.genero, pa.eps, pa.estado
     FROM pacientes pa JOIN personas pe ON pe.id=pa.persona_id`;

export class AdminRepository {
  constructor(db) { this.db = db; }
  async listarCuentasAcceso() {
    const result = await this.db.query(`SELECT u.id, u.username,
      CASE WHEN pr.id IS NOT NULL THEN u.activo AND pr.activo
        WHEN pa.id IS NOT NULL THEN u.activo AND pa.estado='ACTIVO'
        ELSE u.activo END AS activo,
      u.keycloak_subject,
      pe.nombre, pe.apellido, pe.numero_documento, pe.email,
      pr.id AS profesional_id, pa.id AS paciente_id, provision.rol
      FROM usuarios u JOIN personas pe ON pe.id=u.persona_id
      LEFT JOIN profesionales pr ON pr.persona_id=u.persona_id
      LEFT JOIN pacientes pa ON pa.persona_id=u.persona_id
      LEFT JOIN LATERAL (SELECT rol FROM aprovisionamientos_usuarios ap
        WHERE ap.username=u.username AND ap.estado='COMPLETADO' ORDER BY ap.id DESC LIMIT 1) provision ON TRUE
      ORDER BY pe.nombre, pe.apellido, u.id`);
    return result.rows;
  }
  async listar(tipo) {
    if (tipo === "usuarios") return (await this.db.query(`SELECT ${usuarioPublico} FROM usuarios u JOIN personas pe ON pe.id=u.persona_id
      LEFT JOIN profesionales pr ON pr.persona_id=u.persona_id LEFT JOIN pacientes pa ON pa.persona_id=u.persona_id ORDER BY pe.nombre, u.id`)).rows;
    if (!perfiles.has(tipo)) throw fallo("Recurso inválido");
    return (await this.db.query(`${perfilSelect(tipo)} ORDER BY pe.nombre, pe.apellido, id`)).rows;
  }
  async transaccion(accion) {
    const client = await this.db.connect();
    try { await client.query("BEGIN"); const result = await accion(client); await client.query("COMMIT"); return result; }
    catch (error) { await client.query("ROLLBACK");
      if (error.code === "23505") throw fallo("Ya existe un registro con ese usuario, correo o documento", 409);
      if (error.code === "23503") throw fallo("El perfil seleccionado ya no existe", 409); throw error;
    } finally { client.release(); }
  }
  async auditar(client, tipo, id, actor, accion) {
    await client.query(`INSERT INTO auditorias (tipo_evento, descripcion, entidad_id, realizado_por, modulo_origen)
      VALUES ($1,$2,$3,$4,'ADMINISTRACION')`, [`${tipo.toUpperCase()}_${accion}`, `${accion === "CREADO" ? "Creación" : "Actualización"} de ${tipo}`, String(id), actor]);
  }
  async verificarActor(client, actor) {
    // La autorización de administrador ya se validó con el token de Keycloak
    // en la ruta. Aquí solo confirmamos que el vínculo local siga activo.
    const result = await client.query("SELECT id FROM usuarios WHERE username=$1 AND activo=TRUE", [actor]);
    if (!result.rows.length) throw fallo("Tu cuenta ya no tiene permisos de administración", 403);
  }
  async guardarUsuario(id, datos, actor) {
    return this.transaccion(async client => {
      await client.query("LOCK TABLE usuarios IN SHARE ROW EXCLUSIVE MODE"); await this.verificarActor(client, actor);
      const esPerfil = ["MEDICO_TERAPISTA", "PACIENTE"].includes(datos.rol);
      const tabla = datos.rol === "MEDICO_TERAPISTA" ? "profesionales" : "pacientes";
      const perfilId = datos.rol === "MEDICO_TERAPISTA" ? datos.profesionalId : datos.pacienteId;
      let personaId;
      if (esPerfil) {
        if (!perfilId) throw fallo("Selecciona el perfil correspondiente al rol");
        const perfil = await client.query(`SELECT persona_id, ${datos.rol === "MEDICO_TERAPISTA" ? "activo" : "estado"} FROM ${tabla} WHERE id=$1 FOR UPDATE`, [perfilId]);
        if (!perfil.rows.length) throw fallo("El perfil seleccionado no existe");
        if (datos.activo && (datos.rol === "MEDICO_TERAPISTA" ? !perfil.rows[0].activo : perfil.rows[0].estado !== "ACTIVO")) throw fallo("Activa primero el perfil seleccionado");
        personaId = perfil.rows[0].persona_id;
      }
      let previo = null;
      if (id) {
        previo = (await client.query("SELECT id, username, rol, activo, persona_id FROM usuarios WHERE id=$1 FOR UPDATE", [id])).rows[0];
        if (!previo) throw fallo("Usuario no encontrado", 404);
        if (previo.username === actor && datos.rol !== previo.rol) throw fallo("No puedes cambiar tu propio rol desde administración", 403);
        if (previo.username === actor && datos.activo !== previo.activo) throw fallo("No puedes desactivar tu propia cuenta desde administración", 403);
        if (previo.rol === "ADMINISTRADOR" && previo.activo && (!datos.activo || datos.rol !== "ADMINISTRADOR")) {
          const otros = await client.query("SELECT id FROM usuarios WHERE rol='ADMINISTRADOR' AND activo=TRUE AND id<>$1", [id]);
          if (!otros.rows.length) throw fallo("Debe permanecer al menos un administrador activo", 409);
        }
      }
      if (!personaId) personaId = previo?.persona_id;
      if (!personaId) {
        const partes = datos.nombre.trim().split(/\s+/); const nombre = partes.shift(); const apellido = partes.join(" ") || "Sin apellido";
        const persona = await client.query(`INSERT INTO personas (nombre, apellido, numero_documento, email)
          VALUES ($1,$2,$3,$4) RETURNING id`, [nombre, apellido, `CUENTA-${datos.username}`, datos.email]);
        personaId = persona.rows[0].id;
      }
      const vinculada = await client.query("SELECT id FROM usuarios WHERE persona_id=$1 AND ($2::bigint IS NULL OR id<>$2)", [personaId, id || null]);
      if (vinculada.rows.length) throw fallo("Este perfil ya está vinculado a otra cuenta", 409);
      let result;
      if (id) {
        await client.query("UPDATE personas SET email=$1, updated_at=CURRENT_TIMESTAMP WHERE id=$2", [datos.email, personaId]);
        result = await client.query(`UPDATE usuarios SET username=$1, rol=$2, activo=$3, persona_id=$4,
          password=COALESCE($5,password), updated_at=GREATEST(CURRENT_TIMESTAMP, updated_at + INTERVAL '1 millisecond')
          WHERE id=$6 RETURNING id`, [datos.username, datos.rol, datos.activo, personaId, datos.passwordHash || null, id]);
      } else {
        result = await client.query("INSERT INTO usuarios (persona_id, username, rol, activo, password) VALUES ($1,$2,$3,$4,$5) RETURNING id", [personaId, datos.username, datos.rol, datos.activo, datos.passwordHash || null]);
      }
      const usuario = (await client.query(`SELECT ${usuarioPublico} FROM usuarios u JOIN personas pe ON pe.id=u.persona_id
        LEFT JOIN profesionales pr ON pr.persona_id=u.persona_id LEFT JOIN pacientes pa ON pa.persona_id=u.persona_id WHERE u.id=$1`, [result.rows[0].id])).rows[0];
      await this.auditar(client, "usuarios", usuario.id, actor, id ? "ACTUALIZADO" : "CREADO"); return usuario;
    });
  }
  async cuentaKeycloakPropia(id, actor) {
    const result = await this.db.query(`SELECT u.id, u.username, u.keycloak_subject, provision.rol
      FROM usuarios u LEFT JOIN LATERAL (SELECT rol FROM aprovisionamientos_usuarios ap
        WHERE ap.username=u.username AND ap.estado='COMPLETADO' ORDER BY ap.id DESC LIMIT 1) provision ON TRUE
      WHERE u.id=$1`, [id]);
    const cuenta = result.rows[0];
    if (!cuenta) throw fallo("Cuenta no encontrada", 404);
    if (cuenta.username !== actor) throw fallo("Solo puedes editar tu propia cuenta desde PiedraAzul", 403);
    if (!cuenta.keycloak_subject) throw fallo("La cuenta no está vinculada a Keycloak", 409);
    return cuenta;
  }
  async cuentaKeycloakEditable(id) {
    const result = await this.db.query(`SELECT u.id, u.username, u.keycloak_subject, provision.rol
      FROM usuarios u LEFT JOIN LATERAL (SELECT rol FROM aprovisionamientos_usuarios ap
        WHERE ap.username=u.username AND ap.estado='COMPLETADO' ORDER BY ap.id DESC LIMIT 1) provision ON TRUE
      WHERE u.id=$1`, [id]);
    const cuenta = result.rows[0];
    if (!cuenta) throw fallo("Cuenta no encontrada", 404);
    if (!cuenta.keycloak_subject) throw fallo("La cuenta no está vinculada a Keycloak", 409);
    if (!cuenta.rol) throw fallo("La cuenta no tiene un rol de aplicación registrado", 409);
    return cuenta;
  }
  async actualizarCuentaKeycloakPropia(id, datos, actor) {
    return this.transaccion(async client => {
      await this.verificarActor(client, actor);
      const previo = (await client.query(`SELECT u.id, u.username, u.keycloak_subject, provision.rol
        FROM usuarios u LEFT JOIN LATERAL (SELECT rol FROM aprovisionamientos_usuarios ap
          WHERE ap.username=u.username AND ap.estado='COMPLETADO' ORDER BY ap.id DESC LIMIT 1) provision ON TRUE
        WHERE u.id=$1 FOR UPDATE OF u`, [id])).rows[0];
      if (!previo) throw fallo("Cuenta no encontrada", 404);
      if (previo.username !== actor) throw fallo("Solo puedes editar tu propia cuenta desde PiedraAzul", 403);
      if (datos.rol !== previo.rol) throw fallo("No puedes cambiar tu propio rol desde administración", 403);
      await client.query(`UPDATE personas SET nombre=$1, apellido=$2, numero_documento=$3, email=$4, updated_at=CURRENT_TIMESTAMP
        WHERE id=(SELECT persona_id FROM usuarios WHERE id=$5)`, [datos.nombre, datos.apellido, datos.numeroDocumento, datos.email, id]);
      await client.query("UPDATE usuarios SET username=$1, updated_at=CURRENT_TIMESTAMP WHERE id=$2", [datos.username, id]);
      await this.auditar(client, "usuarios", id, datos.username, "ACTUALIZADO");
      return { id: Number(id), username: datos.username, nombre: datos.nombre, apellido: datos.apellido, email: datos.email, rol: previo.rol };
    });
  }
  async actualizarCuentaKeycloak(id, datos, actor) {
    return this.transaccion(async client => {
      await this.verificarActor(client, actor);
      const previo = (await client.query(`SELECT u.id, u.username, u.keycloak_subject, provision.rol
        FROM usuarios u LEFT JOIN LATERAL (SELECT rol FROM aprovisionamientos_usuarios ap
          WHERE ap.username=u.username AND ap.estado='COMPLETADO' ORDER BY ap.id DESC LIMIT 1) provision ON TRUE
        WHERE u.id=$1 FOR UPDATE OF u`, [id])).rows[0];
      if (!previo) throw fallo("Cuenta no encontrada", 404);
      if (!previo.keycloak_subject) throw fallo("La cuenta no está vinculada a Keycloak", 409);
      if (!previo.rol) throw fallo("La cuenta no tiene un rol de aplicación registrado", 409);
      if (datos.rol !== previo.rol) throw fallo("No puedes cambiar el rol de una cuenta desde esta edición", 403);
      await client.query(`UPDATE personas SET nombre=$1, apellido=$2, numero_documento=$3, email=$4, updated_at=CURRENT_TIMESTAMP
        WHERE id=(SELECT persona_id FROM usuarios WHERE id=$5)`, [datos.nombre, datos.apellido, datos.numeroDocumento, datos.email, id]);
      await client.query("UPDATE usuarios SET username=$1, updated_at=CURRENT_TIMESTAMP WHERE id=$2", [datos.username, id]);
      await client.query("UPDATE aprovisionamientos_usuarios SET username=$1, updated_at=CURRENT_TIMESTAMP WHERE keycloak_subject=$2 AND estado='COMPLETADO'", [datos.username, previo.keycloak_subject]);
      await this.auditar(client, "usuarios", id, actor, "ACTUALIZADO");
      return { id: Number(id), username: datos.username, nombre: datos.nombre, apellido: datos.apellido, email: datos.email, rol: previo.rol };
    });
  }
  async cuentaKeycloak(id, actor) {
    const result = await this.db.query("SELECT id, username, keycloak_subject, activo FROM usuarios WHERE id=$1", [id]);
    const cuenta = result.rows[0];
    if (!cuenta) throw fallo("Cuenta no encontrada", 404);
    if (cuenta.username === actor) throw fallo("No puedes cambiar el estado de tu propia cuenta", 403);
    if (!cuenta.keycloak_subject) throw fallo("La cuenta no está vinculada a Keycloak", 409);
    return cuenta;
  }
  async cambiarEstadoCuentaKeycloak(id, activo, actor) {
    return this.transaccion(async client => {
      await this.verificarActor(client, actor);
      const cuenta = (await client.query("SELECT id, username, keycloak_subject, persona_id FROM usuarios WHERE id=$1 FOR UPDATE", [id])).rows[0];
      if (!cuenta) throw fallo("Cuenta no encontrada", 404);
      if (cuenta.username === actor) throw fallo("No puedes cambiar el estado de tu propia cuenta", 403);
        if (!activo) {
        const profesional = await client.query(
          "SELECT id FROM profesionales WHERE persona_id = $1",
          [cuenta.persona_id]
        );
        if (profesional.rows.length) {
          throw fallo(
            "Para desactivar una cuenta vinculada a un profesional, utiliza la sección Profesionales y registra la justificación.",
            409
          );
        }
      }
      await client.query("UPDATE usuarios SET activo=$1, updated_at=CURRENT_TIMESTAMP WHERE id=$2", [activo, id]);
      await client.query("UPDATE profesionales SET activo=$1, updated_at=CURRENT_TIMESTAMP WHERE persona_id=$2", [activo, cuenta.persona_id]);
      await client.query("UPDATE pacientes SET estado=$1, updated_at=CURRENT_TIMESTAMP WHERE persona_id=$2", [activo ? "ACTIVO" : "INACTIVO", cuenta.persona_id]);
      await this.auditar(client, "usuarios", id, actor, activo ? "ACTIVADO" : "DESACTIVADO");
      return { id: Number(id), activo };
    });
  }

    async contarCitasFuturas(profesionalId) {
    const resultado = await this.db.query(`
      SELECT COUNT(*)::integer AS total
      FROM citas
      WHERE profesional_id = $1
        AND estado IN ('PROGRAMADA', 'CONFIRMADA')
        AND (fecha + hora_inicio) >
            (CURRENT_TIMESTAMP AT TIME ZONE 'America/Bogota')
    `, [profesionalId]);

    return { total: resultado.rows[0].total };
  }

  async cambiarEstadoPerfil(tipo, id, activo, actor, justificacion = null) {
    if (!perfiles.has(tipo)) throw fallo("Recurso inválido");

    return this.transaccion(async client => {
      await this.verificarActor(client, actor);

      const tabla = tipo === "profesionales" ? "profesionales" : "pacientes";

      const perfil = (await client.query(
        `SELECT persona_id FROM ${tabla} WHERE id = $1 FOR UPDATE`,
        [id]
      )).rows[0];

      if (!perfil) throw fallo("Registro no encontrado", 404);

      let citasCanceladas = 0;

      if (tipo === "profesionales" && !activo) {
        const motivo = typeof justificacion === "string"
          ? justificacion.trim()
          : "";

        if (motivo.length < 5 || motivo.length > 1000) {
          throw fallo(
            "Escribe una justificación de 5 a 1000 caracteres para desactivar al profesional.",
            400
          );
        }

        // La desactivación administrativa no está sometida al
        // plazo de cancelación voluntaria de CR-01.
        const citas = await client.query(`
          UPDATE citas
          SET estado = 'CANCELADA',
              motivo_cancelacion = 'OTRO',
              justificacion_cancelacion = $2,
              cancelada_at = CURRENT_TIMESTAMP,
              updated_at = CURRENT_TIMESTAMP
          WHERE profesional_id = $1
            AND estado IN ('PROGRAMADA', 'CONFIRMADA')
            AND (fecha + hora_inicio) >
                (CURRENT_TIMESTAMP AT TIME ZONE 'America/Bogota')
          RETURNING id
        `, [id, motivo]);

        citasCanceladas = citas.rows.length;

        // Auditoría individual de las citas afectadas.
        for (const cita of citas.rows) {
          await client.query(`
            INSERT INTO auditorias (
              tipo_evento,
              descripcion,
              entidad_id,
              realizado_por,
              modulo_origen,
              datos_adicionales
            )
            VALUES ($1, $2, $3, $4, $5, $6::jsonb)
          `, [
            "CITA_CANCELADA_DESACTIVACION",
            "Cita cancelada por desactivación del profesional",
            String(cita.id),
            actor,
            "ADMINISTRACION",
            JSON.stringify({
              profesionalId: Number(id),
              justificacion: motivo
            })
          ]);
        }

        // Registrar la razón de la desactivación.
        await client.query(`
          INSERT INTO auditorias (
            tipo_evento,
            descripcion,
            entidad_id,
            realizado_por,
            modulo_origen,
            datos_adicionales
          )
          VALUES ($1, $2, $3, $4, $5, $6::jsonb)
        `, [
          "PROFESIONALES_DESACTIVADO",
          "Desactivación administrativa de profesional",
          String(id),
          actor,
          "ADMINISTRACION",
          JSON.stringify({
            justificacion: motivo,
            citasCanceladas
          })
        ]);
      }

      if (tipo === "profesionales") {
        await client.query(
          `UPDATE profesionales
           SET activo = $1, updated_at = CURRENT_TIMESTAMP
           WHERE id = $2`,
          [activo, id]
        );
      } else {
        await client.query(
          `UPDATE pacientes
           SET estado = $1, updated_at = CURRENT_TIMESTAMP
           WHERE id = $2`,
          [activo ? "ACTIVO" : "INACTIVO", id]
        );
      }

      await client.query(
        `UPDATE usuarios
         SET activo = $1, updated_at = CURRENT_TIMESTAMP
         WHERE persona_id = $2
           AND activo IS DISTINCT FROM $1`,
        [activo, perfil.persona_id]
      );

      if (tipo !== "profesionales" || activo) {
        await this.auditar(
          client,
          tipo,
          id,
          actor,
          activo ? "ACTIVADO" : "DESACTIVADO"
        );
      }

      return {
        id: Number(id),
        activo,
        citasCanceladas
      };
    });
  }

  async guardarPerfil(tipo, id, datos, actor) {
    if (!perfiles.has(tipo)) throw fallo("Recurso inválido");
    return this.transaccion(async client => {
      await this.verificarActor(client, actor); const editando = Boolean(id); let personaId;
      if (id) {
        const tabla = tipo === "profesionales" ? "profesionales" : "pacientes";
        const perfil = await client.query(`SELECT persona_id, ${tipo === "profesionales" ? "activo" : "estado"} FROM ${tabla} WHERE id=$1 FOR UPDATE`, [id]);
                if (!perfil.rows.length) throw fallo("Registro no encontrado", 404);
                personaId = perfil.rows[0].persona_id;

                if (
                  tipo === "profesionales" &&
                  datos.activo !== perfil.rows[0].activo
                ) {
                  throw fallo(
                    "Para activar o desactivar un profesional, utiliza el botón correspondiente en la lista de Profesionales.",
                    409
                  );
                }

        await client.query(`UPDATE personas SET nombre=$1, apellido=$2, numero_documento=$3, email=$4, telefono=$5,
          fecha_nacimiento=$6, direccion=$7, genero=$8, updated_at=CURRENT_TIMESTAMP WHERE id=$9`,
          [datos.nombre, datos.apellido, datos.numeroDocumento, datos.email, datos.telefono, tipo === "pacientes" ? datos.fechaNacimiento : null,
            tipo === "pacientes" ? datos.direccion : null, tipo === "pacientes" ? datos.genero : null, personaId]);
        await client.query(tipo === "profesionales" ? "UPDATE profesionales SET activo=$1, updated_at=CURRENT_TIMESTAMP WHERE id=$2" : "UPDATE pacientes SET eps=$1, estado=$2, updated_at=CURRENT_TIMESTAMP WHERE id=$3",
          tipo === "profesionales" ? [datos.activo, id] : [datos.eps, datos.estado, id]);
        const estadoAnterior = tipo === "profesionales" ? perfil.rows[0].activo : perfil.rows[0].estado === "ACTIVO";
        const estadoNuevo = tipo === "profesionales" ? datos.activo : datos.estado === "ACTIVO";
        if (estadoAnterior !== estadoNuevo) {
          await client.query("UPDATE usuarios SET activo=$1, updated_at=CURRENT_TIMESTAMP WHERE persona_id=$2 AND activo IS DISTINCT FROM $1", [estadoNuevo, personaId]);
        }
      } else {
        const persona = await client.query(`INSERT INTO personas (nombre, apellido, numero_documento, email, telefono, fecha_nacimiento, direccion, genero)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [datos.nombre, datos.apellido, datos.numeroDocumento, datos.email, datos.telefono,
          tipo === "pacientes" ? datos.fechaNacimiento : null, tipo === "pacientes" ? datos.direccion : null, tipo === "pacientes" ? datos.genero : null]);
        personaId = persona.rows[0].id;
        const inserted = await client.query(tipo === "profesionales" ? "INSERT INTO profesionales (persona_id,tipo_profesional,activo) VALUES ($1,'MEDICO',$2) RETURNING id" : "INSERT INTO pacientes (persona_id,eps,estado) VALUES ($1,$2,$3) RETURNING id",
          tipo === "profesionales" ? [personaId, datos.activo] : [personaId, datos.eps, datos.estado]); id = inserted.rows[0].id;
      }
      const perfil = (await client.query(`${perfilSelect(tipo)} WHERE ${tipo === "profesionales" ? "pr.id" : "pa.id"}=$1`, [id])).rows[0];
      await this.auditar(client, tipo, id, actor, editando ? "ACTUALIZADO" : "CREADO"); return perfil;
    });
  }
  async eliminarPerfil(tipo, id, actor) {
    if (!perfiles.has(tipo)) throw fallo("Recurso inválido");
    return this.transaccion(async client => {
      await this.verificarActor(client, actor); const tabla = tipo === "profesionales" ? "profesionales" : "pacientes";
      const perfil = await client.query(`SELECT persona_id FROM ${tabla} WHERE id=$1 FOR UPDATE`, [id]); if (!perfil.rows.length) throw fallo("Registro no encontrado", 404);
      const dependencias = tipo === "profesionales"
        ? await client.query(`SELECT EXISTS(SELECT 1 FROM citas WHERE profesional_id=$1) AS citas, EXISTS(SELECT 1 FROM controles_clinicos WHERE profesional_id=$1) AS controles,
          EXISTS(SELECT 1 FROM disponibilidades WHERE profesional_id=$1) AS disponibilidad, EXISTS(SELECT 1 FROM usuarios WHERE persona_id=$2) AS cuenta`, [id, perfil.rows[0].persona_id])
        : await client.query(`SELECT EXISTS(SELECT 1 FROM citas WHERE paciente_id=$1) AS citas, EXISTS(SELECT 1 FROM historias_clinicas WHERE paciente_id=$1) AS historia,
          EXISTS(SELECT 1 FROM controles_clinicos WHERE paciente_id=$1) AS controles, EXISTS(SELECT 1 FROM usuarios WHERE persona_id=$2) AS cuenta`, [id, perfil.rows[0].persona_id]);
      const encontrados = Object.entries(dependencias.rows[0]).filter(([, value]) => value).map(([key]) => key);
      if (encontrados.length) throw fallo(`No se puede eliminar el perfil porque tiene: ${encontrados.join(", ")}. Desactívalo en lugar de eliminarlo.`, 409);
      await this.auditar(client, tipo, id, actor, "ELIMINADO"); await client.query(`DELETE FROM ${tabla} WHERE id=$1`, [id]);
      await client.query("DELETE FROM personas WHERE id=$1", [perfil.rows[0].persona_id]); return { id, tipo, eliminado: true };
    });
  }
}
