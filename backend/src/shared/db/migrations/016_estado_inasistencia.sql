-- CR-03: estado INASISTENCIA para citas a las que el paciente no llegó.
-- Unifica las dos versiones de CR-03: las bases que alcanzaron a guardar el
-- valor anterior «NO_ASISTIO» pasan a INASISTENCIA. CONFIRMADA se conserva.
-- La franja no se libera (la cita ya ocurrió), así que las restricciones de
-- solapamiento, que solo excluyen CANCELADA, no cambian.
ALTER TABLE citas DROP CONSTRAINT IF EXISTS chk_cita_estado;

UPDATE citas
SET estado = 'INASISTENCIA', updated_at = CURRENT_TIMESTAMP
WHERE estado = 'NO_ASISTIO';

ALTER TABLE citas
    ADD CONSTRAINT chk_cita_estado
    CHECK (
        estado IN (
            'PROGRAMADA',
            'CONFIRMADA',
            'ATENDIDA',
            'CANCELADA',
            'INASISTENCIA'
        )
    );
