-- La confirmación dejó de formar parte del flujo de citas.
UPDATE citas
SET estado = 'PROGRAMADA',
    updated_at = CURRENT_TIMESTAMP
WHERE estado = 'CONFIRMADA';

ALTER TABLE citas
  DROP CONSTRAINT IF EXISTS chk_cita_estado;

ALTER TABLE citas
  ADD CONSTRAINT chk_cita_estado
  CHECK (estado IN (
    'PROGRAMADA',
    'ATENDIDA',
    'CANCELADA',
    'INASISTENCIA'
  ));
