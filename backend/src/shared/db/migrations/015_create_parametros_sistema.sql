-- CR-01: regla de cancelación configurable.
-- Parámetros que el administrador cambia sin desplegar (clave → valor).
CREATE TABLE IF NOT EXISTS parametros_sistema (
    clave VARCHAR(80) PRIMARY KEY,
    valor TEXT NOT NULL,
    descripcion TEXT,
    updated_by VARCHAR(255),
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO parametros_sistema (clave, valor, descripcion)
VALUES (
    'cancelacion.plazo_minimo_horas',
    '48',
    'Horas mínimas de anticipación con que un paciente puede cancelar una cita'
)
ON CONFLICT (clave) DO NOTHING;

-- Motivo de cancelación elegido de una lista; el detalle libre sigue en justificacion_cancelacion.
ALTER TABLE citas
    ADD COLUMN IF NOT EXISTS motivo_cancelacion VARCHAR(20);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_cita_motivo_cancelacion'
    ) THEN
        ALTER TABLE citas
            ADD CONSTRAINT chk_cita_motivo_cancelacion
            CHECK (
                motivo_cancelacion IS NULL
                OR motivo_cancelacion IN ('VIAJE', 'SALUD', 'TRABAJO', 'OTRO')
            );
    END IF;
END $$;
