#!/usr/bin/env bash
# Ejecuta todas las pruebas del proyecto en un solo paso (equivalente local del flujo de CI).
# Requisitos: Node 22, PostgreSQL local con usuario postgres (DB_* en el entorno o backend/.env)
# y el navegador de Playwright instalado (cd frontend && npx playwright install chromium).
set -euo pipefail
cd "$(dirname "$0")"
export DB_NAME="${DB_NAME:-piedra_azul_test}" PGPASSWORD="${PGPASSWORD:-${DB_PASSWORD:-postgres}}"
PSQL="psql -h ${DB_HOST:-localhost} -p ${DB_PORT:-5432} -U ${DB_USER:-postgres}"

echo "== 1/6 Backend: pruebas unitarias y umbral de cobertura (c8)"
(cd backend && npm run test:coverage)

echo "== 2/6 Base de datos de pruebas limpia"
$PSQL -q -c "DROP DATABASE IF EXISTS $DB_NAME" -c "CREATE DATABASE $DB_NAME"
(cd backend && ./scripts/preparar-bd-pruebas.sh)

echo "== 3/6 Backend: pruebas de integración con PostgreSQL"
(cd backend && npm run test:integration)

echo "== 4/6 Backend: pruebas de sistema y de aceptación (IdP de prueba + API)"
export AUTH_PROVIDER=keycloak KEYCLOAK_ISSUER=http://localhost:8081/realms/piedra-azul KEYCLOAK_AUDIENCE=piedra-azul-api KEYCLOAK_CLIENT_ID=piedra-azul-api PORT=3000
(cd backend && node test-support/idp-prueba.js > /tmp/piedra-idp.log 2>&1 & echo $! > /tmp/piedra-idp.pid)
(cd backend && node src/server.js > /tmp/piedra-api.log 2>&1 & echo $! > /tmp/piedra-api.pid)
trap 'kill $(cat /tmp/piedra-idp.pid /tmp/piedra-api.pid) 2>/dev/null || true' EXIT
for i in $(seq 1 30); do curl -sf http://localhost:3000/health >/dev/null && break; sleep 1; done
(cd backend && npm run test:system && npm run test:acceptance)

echo "== 5/6 Frontend: pruebas unitarias y umbral de cobertura (Vitest)"
(cd frontend && npm run test:coverage)

echo "== 6/6 Frontend: pruebas de punta a punta (Playwright)"
(cd frontend && npm run test:e2e)

echo "== TODAS LAS PRUEBAS PASARON"
