import type { Pool, PoolClient } from "pg";
import { assertOperationOrganization, assertOperationScope, type OperationKind, type OperationNature, type OperationRecord, type OperationsScope, type OperationsStore, type RecordedFiscalResult } from "../../operations/index.js";
import { LedgerError } from "../../core/errors.js";

// Spec 003: almacén PostgreSQL del registro de operaciones. SQL parametrizado; importes BIGINT
// leídos como texto y convertidos a bigint (sin pasar por Number).

interface Row {
  id: string;
  organization_id: string;
  kind: OperationKind;
  occurred_on: string;
  amount: string;
  currency: string;
  counterparty: string;
  document_type: string | null;
  document_number: string | null;
  source_system: string;
  source_id: string;
  links: string[];
  origin: "AUTOMATIC" | "MANUAL";
  recorded_by: string;
  source_version: number;
  reverses: string | null;
  reason: string | null;
  nature: OperationNature | null;
  fiscal: RecordedFiscalResult | null;
}

const COLUMNS = "id, organization_id, kind, to_char(occurred_on, 'YYYY-MM-DD') AS occurred_on, amount::text AS amount, currency, counterparty, document_type, document_number, source_system, source_id, links::text[] AS links, origin, recorded_by, source_version, reverses::text AS reverses, reason, nature, fiscal";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const toRecord = (r: Row): OperationRecord => ({
  id: r.id,
  organizationId: r.organization_id,
  kind: r.kind,
  occurredOn: r.occurred_on,
  amount: BigInt(r.amount),
  currency: r.currency,
  counterparty: r.counterparty,
  document: r.document_type === null || r.document_number === null ? null : { type: r.document_type, number: r.document_number },
  source: { system: r.source_system, id: r.source_id },
  links: r.links,
  origin: r.origin,
  recordedBy: r.recorded_by,
  sourceVersion: r.source_version,
  reverses: r.reverses,
  reason: r.reason,
  nature: r.nature,
  fiscal: r.fiscal,
});

export function createPgOperationsStore(deps: { readonly pool: Pool }): OperationsStore {
  const { pool } = deps;
  const one = async (connection: Pool | PoolClient, sql: string, params: unknown[]): Promise<OperationRecord | undefined> => {
    const { rows } = await connection.query<Row>(sql, params);
    return rows[0] ? toRecord(rows[0]) : undefined;
  };
  const versionsBySource = async (connection: Pool | PoolClient, scope: OperationsScope): Promise<OperationRecord[]> => {
    assertOperationScope(scope);
    const { rows } = await connection.query<Row>(
      `SELECT ${COLUMNS} FROM contable.operation_record WHERE organization_id = $1 AND source_system = $2 AND source_id = $3 ORDER BY source_version`,
      [scope.organizationId, scope.source.system, scope.source.id],
    );
    return rows.map(toRecord);
  };
  const byId = async (connection: Pool | PoolClient, organizationId: string, id: string): Promise<OperationRecord | undefined> => {
    assertOperationOrganization(organizationId);
    return UUID.test(id) ? one(connection, `SELECT ${COLUMNS} FROM contable.operation_record WHERE organization_id = $1 AND id = $2`, [organizationId, id]) : undefined;
  };
  return {
    versionsBySource: (scope) => versionsBySource(pool, scope),
    byId: (organizationId, id) => byId(pool, organizationId, id),
    async transaction(scope, work) {
      assertOperationScope(scope);
      const fixedScope = { organizationId: scope.organizationId, source: { ...scope.source } };
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
          JSON.stringify([fixedScope.organizationId, fixedScope.source.system, fixedScope.source.id]),
        ]);
        const result = await work({
          versionsBySource: () => versionsBySource(client, fixedScope),
          byId: (id) => byId(client, fixedScope.organizationId, id),
          async insert(r) {
            if (r.organizationId !== fixedScope.organizationId || r.source.system !== fixedScope.source.system || r.source.id !== fixedScope.source.id) {
              throw new LedgerError("INVALID_INPUT", "El registro no corresponde al ámbito de la transacción");
            }
            const inserted = await one(
              client,
              `INSERT INTO contable.operation_record (id, organization_id, kind, occurred_on, amount, currency, counterparty, document_type, document_number, source_system, source_id, links, origin, recorded_by, source_version, reverses, reason, nature, fiscal, fiscal_definitive)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::uuid[], $13, $14, $15, $16::uuid, $17, $18, $19::jsonb, $20)
               ON CONFLICT DO NOTHING
               RETURNING ${COLUMNS}`,
              [r.id, r.organizationId, r.kind, r.occurredOn, r.amount.toString(), r.currency, r.counterparty, r.document?.type ?? null, r.document?.number ?? null, r.source.system, r.source.id, r.links, r.origin, r.recordedBy, r.sourceVersion, r.reverses, r.reason, r.nature, r.fiscal === null ? null : JSON.stringify(r.fiscal), r.fiscal?.definitive ?? null],
            );
            if (inserted) return inserted;
            const existing = await one(
              client,
              `SELECT ${COLUMNS} FROM contable.operation_record
                WHERE organization_id = $1 AND ((source_system = $2 AND source_id = $3 AND source_version = $4) OR ($5::uuid IS NOT NULL AND reverses = $5::uuid))
                ORDER BY source_version LIMIT 1`,
              [r.organizationId, r.source.system, r.source.id, r.sourceVersion, r.reverses],
            );
            if (!existing) throw new LedgerError("IDEMPOTENCY_CONFLICT", "No se pudo registrar la operación");
            return existing;
          },
        });
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    async list(organizationId, { from, to }) {
      assertOperationOrganization(organizationId);
      const { rows } = await pool.query<Row>(
        `SELECT ${COLUMNS} FROM contable.operation_record
          WHERE organization_id = $1 AND ($2::date IS NULL OR occurred_on >= $2::date) AND ($3::date IS NULL OR occurred_on <= $3::date)
          ORDER BY occurred_on, id`,
        [organizationId, from ?? null, to ?? null],
      );
      return rows.map(toRecord);
    },
  };
}
