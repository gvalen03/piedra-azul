#!/usr/bin/env bash
# Crea el esquema y los datos de prueba en una base vacía (CI y entorno local).
# Las migraciones 010 y 011 solo aplican a bases heredadas con la tabla "medicos".
set -euo pipefail
cd "$(dirname "$0")/.."
PSQL="psql -v ON_ERROR_STOP=1 -q -h ${DB_HOST:-localhost} -p ${DB_PORT:-5432} -U ${DB_USER:-postgres} -d ${DB_NAME:-piedra_azul_test}"
for f in src/shared/db/migrations/*.sql src/shared/db/seeds/*.sql; do
  case "$f" in *010_migrate_legacy*|*011_cleanup_legacy*) continue ;; esac
  $PSQL -f "$f" > /dev/null
done
# Vincula las cuentas sembradas con los sujetos que emite el IdP de prueba.
$PSQL -c "UPDATE usuarios SET keycloak_subject = 'kc-' || username WHERE keycloak_subject IS NULL"
echo "Base de datos de pruebas lista"
