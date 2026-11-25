-- 0009 · Libros de gestión de comunidades y condominios (spec 006, plan aprobado el 2026-11-25).
-- R-CORE-019 naturaleza y tipos admitidos · R-CORE-020 inicio y apertura · R-CORE-021 presupuesto.
-- Aditiva: columnas con valor por defecto constante (solo metadatos) o anulables, y tablas nuevas.
-- Vuelta atrás: con las tablas de presupuesto vacías, borrar tablas, índices y columnas en orden inverso.

-- R-CORE-019: naturaleza del plan y tipos de entidad que admite. Los planes existentes son oficiales y de PLATFORM.
ALTER TABLE contable.chart
  ADD COLUMN nature TEXT NOT NULL DEFAULT 'OFFICIAL' CHECK (nature IN ('OFFICIAL','MANAGEMENT')),
  ADD COLUMN entity_kinds TEXT[] NOT NULL DEFAULT '{PLATFORM}'
    CHECK (cardinality(entity_kinds) >= 1 AND entity_kinds <@ ARRAY['PLATFORM','ORGANIZATION','COMMUNITY','OWNER']::text[]);

-- R-CORE-020: primer día de los libros (solo al dar de alta: la entidad sigue siendo inmutable).
ALTER TABLE contable.entity ADD COLUMN books_from DATE;

-- Contraparte del asiento (morosidad): solo una referencia, las dos columnas juntas o ninguna.
ALTER TABLE contable.journal_entry
  ADD COLUMN party_system TEXT,
  ADD COLUMN party_ref TEXT,
  ADD CONSTRAINT journal_entry_party_pair CHECK ((party_system IS NULL) = (party_ref IS NULL));
CREATE INDEX journal_entry_entity_party ON contable.journal_entry (entity_id, party_system, party_ref) WHERE party_ref IS NOT NULL;

-- R-CORE-020: una sola apertura vigente por entidad (dos procesos a la vez dejan una).
CREATE UNIQUE INDEX journal_entry_one_opening ON contable.journal_entry (entity_id) WHERE event_type = 'OpeningBalance' AND reversal_of IS NULL;

-- Grupos de presentación: caja (informe de caja) y fondo de reserva.
ALTER TABLE contable.account DROP CONSTRAINT account_statement_group_check;
ALTER TABLE contable.account ADD CONSTRAINT account_statement_group_check CHECK (statement_group IN ('COST_OF_SALES','CASH','RESERVE_FUND'));

-- R-CORE-021: presupuesto de solo inserción, versionado por entidad, año y tipo.
CREATE TABLE contable.budget (
  id           UUID PRIMARY KEY,
  entity_id    UUID NOT NULL REFERENCES contable.entity (id),
  fiscal_year  INT NOT NULL CHECK (fiscal_year BETWEEN 2000 AND 2100),
  kind         TEXT NOT NULL CHECK (kind IN ('ORDINARY','EXTRAORDINARY')),
  version      INT NOT NULL CHECK (version >= 1),
  approved_on  DATE NOT NULL,
  approval_ref TEXT NOT NULL CHECK (btrim(approval_ref) <> ''),
  recorded_by  TEXT NOT NULL CHECK (btrim(recorded_by) <> ''),
  created_at   TIMESTAMPTZ NOT NULL,
  UNIQUE (entity_id, fiscal_year, kind, version)
);

CREATE TABLE contable.budget_line (
  budget_id UUID NOT NULL REFERENCES contable.budget (id),
  account   TEXT NOT NULL,
  amount    BIGINT NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (budget_id, account)
);

CREATE TRIGGER budget_immutable BEFORE UPDATE OR DELETE ON contable.budget FOR EACH ROW EXECUTE FUNCTION contable.reject_mutation();
CREATE TRIGGER budget_line_immutable BEFORE UPDATE OR DELETE ON contable.budget_line FOR EACH ROW EXECUTE FUNCTION contable.reject_mutation();
