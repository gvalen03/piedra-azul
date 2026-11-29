# Despliegue en la nube — Piedra Azul (KAN-59, KAN-60, KAN-61)

Servicios elegidos (plan gratuito):

| Pieza | Servicio | Archivo del repositorio |
|---|---|---|
| Frontend (SPA) | GitHub Pages | `.github/workflows/pages.yml` |
| API | Render, Web Service Docker | `render.yaml`, `backend/Dockerfile` |
| Keycloak | Render, Web Service Docker | `render.yaml`, `backend/keycloak/Dockerfile` |
| PostgreSQL | Neon (plan Free) | `backend/scripts/migrar.sh` |
| Despliegue continuo y chequeo de salud | GitHub Actions | `.github/workflows/deploy-backend.yml` |

> Render puede pedir una tarjeta para verificar la cuenta aunque el plan sea gratuito.
> Si la pide, usen SnapDeploy o Railway con los mismos Dockerfiles y variables.

## 1. Base de datos en Neon

1. Crear cuenta en https://neon.com con GitHub y un proyecto `piedra-azul` (región US East).
2. En el proyecto crear dos bases: `piedra_azul` y `keycloak`.
3. Copiar la cadena de conexión de `piedra_azul` (Connection string, con `sslmode=require`).
4. Aplicar migraciones y datos de demostración desde la carpeta `backend`:

   ```bash
   DATABASE_URL="postgresql://USUARIO:CLAVE@HOST/piedra_azul?sslmode=require" ./scripts/migrar.sh --con-datos
   ```

   En Windows se puede ejecutar desde Git Bash.

## 2. API y Keycloak en Render

1. Crear cuenta en https://render.com con GitHub.
2. New → Blueprint → elegir el repositorio y la rama `main`. Render lee `render.yaml` y propone dos servicios.
3. Completar las variables marcadas como secretas:

   | Servicio | Variable | Valor |
   |---|---|---|
   | piedra-azul-keycloak | `KC_DB_URL` | `jdbc:postgresql://HOST/keycloak?sslmode=require` |
   | piedra-azul-keycloak | `KC_DB_USERNAME`, `KC_DB_PASSWORD` | Usuario y clave de Neon |
   | piedra-azul-keycloak | `KC_HOSTNAME` | `https://piedra-azul-keycloak-g4ph.onrender.com` (la URL que asigne Render) |
   | piedra-azul-keycloak | `KC_BOOTSTRAP_ADMIN_PASSWORD` | Clave del administrador de Keycloak |
   | piedra-azul-api | `KEYCLOAK_ISSUER` | `https://piedra-azul-keycloak-g4ph.onrender.com/realms/piedra-azul` |
   | piedra-azul-api | `DB_HOST`, `DB_USER`, `DB_PASSWORD` | Datos de Neon |
   | piedra-azul-api | `KEYCLOAK_PROVISIONER_CLIENT_SECRET` | Secreto del cliente `piedra-azul-provisioner` (Keycloak → Clients → Credentials) |

4. Esperar a que ambos servicios queden en verde. El de la API usa `/health/db` como chequeo de salud.

## 3. Usuario administrador inicial

1. Entrar a `https://piedra-azul-keycloak-g4ph.onrender.com/admin` con el usuario `admin`.
2. Realm `piedra-azul` → Users → crear el usuario del administrador, asignarle una contraseña y el rol de realm `ADMINISTRADOR`.
3. Copiar su ID y vincularlo en Neon (SQL Editor):

   ```sql
   UPDATE usuarios SET keycloak_subject = 'ID-DEL-USUARIO' WHERE username = 'admin1';
   ```

4. Con esa cuenta, el resto de cuentas se crean desde la pantalla de administración (aprovisionamiento).

## 4. GitHub (frontend y despliegue continuo)

En el repositorio → Settings:

- **Secrets and variables → Actions → Variables**
  - `VITE_API_URL` = `https://piedra-azul-api.onrender.com/api`
  - `VITE_AUTH_PROVIDER` = `keycloak`
  - `VITE_KEYCLOAK_URL` = `https://piedra-azul-keycloak-g4ph.onrender.com`
  - `API_PUBLIC_URL` = `https://piedra-azul-api.onrender.com`
- **Environments → crear `produccion` → Secrets**
  - `RENDER_DEPLOY_HOOK_API` = Deploy Hook del servicio piedra-azul-api (Render → Settings → Deploy Hook)

Al fusionar en `main`, `pages.yml` publica el frontend y `deploy-backend.yml` despliega la API y espera a que `/health/db` responda (KAN-61).

## 5. Verificación (KAN-61)

- `https://piedra-azul-api.onrender.com/health` → `{"status":"ok"}`
- `https://piedra-azul-api.onrender.com/health/db` → `{"status":"ok","database":"PostgreSQL conectado"}`
- `https://gvalen03.github.io/piedra-azul/` → iniciar sesión con Keycloak y entrar al panel según el rol.
- En GitHub → Actions, el flujo «Desplegar backend» termina en verde.

El plan gratuito de Render duerme el servicio tras 15 minutos sin tráfico; la primera petición puede tardar cerca de un minuto. Antes de la sustentación, abran `/health/db` para despertarlo.
