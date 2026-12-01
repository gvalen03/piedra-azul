-- CR-03 (versión de dev): estado INASISTENCIA.
-- Al unificar con la rama CR-01/CR-03 se conserva CONFIRMADA y se admite de forma
-- transitoria el valor anterior NO_ASISTIO; 016_estado_inasistencia lo convierte
-- a INASISTENCIA y deja la restricción definitiva.
ALTER TABLE citas
  DROP CONSTRAINT IF EXISTS chk_cita_estado;

ALTER TABLE citas
  ADD CONSTRAINT chk_cita_estado
  CHECK (estado IN (
    'PROGRAMADA',
    'CONFIRMADA',
    'ATENDIDA',
    'CANCELADA',
    'INASISTENCIA',
    'NO_ASISTIO'
  ));
