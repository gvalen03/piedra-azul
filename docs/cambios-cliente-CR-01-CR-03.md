# Solicitud de cambio del cliente — Tercer corte 2026.2

Implementación de **CR-01** (obligatorio) y **CR-03** (elegido por el grupo). Responsable: Miguel Ángel Pérez.

## CR-01 · Regla de cancelación configurable

| Criterio | Cómo se cumple |
| --- | --- |
| 1. El administrador configura el plazo en horas (48 por defecto) | Tabla `parametros_sistema` (migración 015) con `cancelacion.plazo_minimo_horas = 48`. Pestaña **Política de cancelación** en el panel de administración. `PUT /api/configuracion/cancelacion` (solo `ADMINISTRADOR`). |
| 2. Solo cancela si faltan las horas configuradas; si no, mensaje con el plazo | El `UPDATE` compara contra `make_interval(hours => plazo)` (atómico). El rechazo responde 409 con «Solo puedes cancelar con al menos N horas de anticipación» y `plazoMinimoHoras`. El portal del paciente muestra el plazo vigente. |
| 3. Justificación de una lista; con «Otro» se escribe el motivo | Columna `motivo_cancelacion` (`VIAJE`, `SALUD`, `TRABAJO`, `OTRO`). Regla en `citas/domain/politica-cancelacion.js`. |
| 4. Un cambio del plazo aplica de inmediato | El plazo se lee en cada solicitud (`ConfiguracionService`); no hay caché ni variable de entorno. |
| 5. La cita cancelada libera la franja | Las restricciones de solapamiento y `existeCitaEnHorario` excluyen `CANCELADA` (prueba de aceptación CR-01 CA-05). |

**Modificabilidad:** la regla de los 2 días ya no está quemada; vive en el dominio y su parámetro en la base de datos.

## CR-03 · Nuevo estado «No asistió»

| Criterio | Cómo se cumple |
| --- | --- |
| 1. Solo en citas del día o de días pasados | Regla `citas/domain/regla-no-asistio.js` y la misma condición en el `UPDATE` (`fecha <= hoy en Colombia`). Endpoint `PATCH /api/citas/mi-agenda/:id/no-asistio` (`MEDICO_TERAPISTA`, solo citas propias, programadas o confirmadas). |
| 2. El historial por cédula (RF-05) muestra el nuevo estado | Estado `NO_ASISTIO` (migración 016) y etiquetas compartidas en `frontend/src/services/estados-cita.js`. |
| 3. El reporte (RF-07) diferencia atendidas, canceladas y no asistidas | El reporte devuelve `porEstado` y `totalesPorEstado`; el gráfico tiene la vista **Por estado** con barras apiladas. |

**Impacto del cambio:** dominio (estado y regla), persistencia (restricción `chk_cita_estado`), servicio y ruta, auditoría (evento `cita.no_asistio` con el patrón Observer), historial y reporte.

## Pruebas

- Unitarias: `politica-cancelacion.test.js` (plazos 0, 24, 48, 49 y 72 h), `configuracion.service.test.js`, `regla-no-asistio.test.js`, servicio de citas, observador y lógica del reporte.
- Integración (PostgreSQL): cancelación con motivo y reporte por estado.
- Aceptación: `CR-01 CA-01 a CA-06` y `CR-03 CA-01 a CA-06` en `test/acceptance/aceptacion.historias.test.js`.

## Despliegue

Las migraciones 015 y 016 son idempotentes. Se aplican con `node backend/scripts/migrar.js` y luego se despliega la API (pipeline de `main` o deploy hook de Render).

## Evidencias

Capturas en `docs/evidencias/cambios-cliente/`: política del administrador, cancelación con motivo, marcar «No asistió» y reporte por estado.
