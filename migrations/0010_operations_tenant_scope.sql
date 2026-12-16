-- R-CORE-012/013: cada origen y sus versiones pertenecen a una organización.
-- Los datos históricos incoherentes bloquean la migración; no se modifican automáticamente.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM contable.operation_record r
    JOIN contable.operation_record original ON original.id = r.reverses
    WHERE (original.organization_id, original.source_system, original.source_id)
       IS DISTINCT FROM (r.organization_id, r.source_system, r.source_id)
  ) OR EXISTS (
    SELECT 1
    FROM contable.operation_record r
    CROSS JOIN LATERAL unnest(r.links) AS link(id)
    LEFT JOIN contable.operation_record target ON target.id = link.id AND target.organization_id = r.organization_id
    WHERE target.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Los enlaces históricos de operaciones no respetan el ámbito de organización';
  END IF;
END $$;

ALTER TABLE contable.operation_record
  DROP CONSTRAINT operation_record_source_key,
  ADD CONSTRAINT operation_record_source_key UNIQUE (organization_id, source_system, source_id, source_version),
  ADD CONSTRAINT operation_record_organization_source_id_key UNIQUE (organization_id, source_system, source_id, id),
  ADD CONSTRAINT operation_record_reversal_scope_fk
    FOREIGN KEY (organization_id, source_system, source_id, reverses)
    REFERENCES contable.operation_record (organization_id, source_system, source_id, id);

CREATE FUNCTION contable.operation_record_links_organization_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM unnest(NEW.links) AS link(id)
    LEFT JOIN contable.operation_record target ON target.id = link.id AND target.organization_id = NEW.organization_id
    WHERE target.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Los enlaces de la operación no son válidos';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER operation_record_links_organization
  BEFORE INSERT ON contable.operation_record
  FOR EACH ROW EXECUTE FUNCTION contable.operation_record_links_organization_guard();
