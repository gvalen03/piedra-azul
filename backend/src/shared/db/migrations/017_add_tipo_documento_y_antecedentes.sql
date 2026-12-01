-- HE-09 HU-06: el CSV de la agenda incluye el tipo de documento del paciente.
-- Los registros existentes quedan como cédula de ciudadanía (CC).
ALTER TABLE personas
    ADD COLUMN IF NOT EXISTS tipo_documento VARCHAR(3) NOT NULL DEFAULT 'CC';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_persona_tipo_documento'
    ) THEN
        ALTER TABLE personas
            ADD CONSTRAINT chk_persona_tipo_documento
            CHECK (tipo_documento IN ('CC', 'TI', 'CE', 'PA', 'RC', 'PPT'));
    END IF;
END $$;

-- HE-08 HU-01: antecedentes del paciente, visibles antes de sus atenciones clínicas.
ALTER TABLE historias_clinicas
    ADD COLUMN IF NOT EXISTS antecedentes TEXT;
