-- CR-03: nuevo estado «No asistió» para citas a las que el paciente no llegó.
-- La franja no se libera (la cita ya ocurrió), así que las restricciones de
-- solapamiento, que solo excluyen CANCELADA, no cambian.
ALTER TABLE citas DROP CONSTRAINT IF EXISTS chk_cita_estado;

ALTER TABLE citas
    ADD CONSTRAINT chk_cita_estado
    CHECK (
        estado IN (
            'PROGRAMADA',
            'CONFIRMADA',
            'ATENDIDA',
            'CANCELADA',
            'NO_ASISTIO'
        )
    );
