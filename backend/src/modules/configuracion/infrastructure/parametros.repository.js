// CR-01: acceso a parametros_sistema (clave → valor).
export class ParametrosRepository {
  constructor(db) {
    this.db = db;
  }

  async obtener(clave) {
    const { rows } = await this.db.query(
      "SELECT valor, updated_by, updated_at FROM parametros_sistema WHERE clave = $1",
      [clave]
    );
    return rows[0] ?? null;
  }

  async guardar(clave, valor, actor) {
    const { rows } = await this.db.query(
      `INSERT INTO parametros_sistema (clave, valor, updated_by, updated_at)
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
       ON CONFLICT (clave) DO UPDATE
         SET valor = EXCLUDED.valor, updated_by = EXCLUDED.updated_by, updated_at = CURRENT_TIMESTAMP
       RETURNING valor, updated_by, updated_at`,
      [clave, String(valor), actor ?? null]
    );
    return rows[0];
  }
}
