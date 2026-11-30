#!/usr/bin/env bash
# Aplica las migraciones a una base de datos (local o Neon) — KAN-60.
# Uso:  DATABASE_URL="postgresql://usuario:clave@host/piedra_azul?sslmode=require" ./scripts/migrar.sh [--con-datos]
# --con-datos carga además los datos de demostración (profesionales, usuarios y disponibilidad).
# Las migraciones 010 y 011 solo aplican a bases heredadas con la tabla "medicos".
set -euo pipefail
cd "$(dirname "$0")/.."
: "${DATABASE_URL:?Define DATABASE_URL con la cadena de conexión}"
PSQL=(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q)
for f in src/shared/db/migrations/*.sql; do
  case "$f" in *010_migrate_legacy*|*011_cleanup_legacy*) continue ;; esac
  echo "Migración: $(basename "$f")"; "${PSQL[@]}" -f "$f" > /dev/null
done
if [[ "${1:-}" == "--con-datos" ]]; then
  for f in src/shared/db/seeds/*.sql; do echo "Datos: $(basename "$f")"; "${PSQL[@]}" -f "$f" > /dev/null; done
fi
echo "Base de datos lista"
