import { readFile } from "node:fs/promises";
import { afterAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { testPool } from "./pg-env.js";

const pool = testPool();
afterAll(() => pool.end());

describe("[R-CORE-019][R-CORE-020] actualización de libros anteriores a 0009", () => {
  it("conserva los datos y añade los valores por defecto a los libros existentes", async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DROP SCHEMA contable CASCADE");
      await client.query("CREATE SCHEMA contable");
      for (const name of [
        "0001_core.sql",
        "0002_statement_group.sql",
        "0003_operation_records.sql",
        "0004_operation_record_v2.sql",
        "0005_fiscal_rule_catalog.sql",
        "0006_fiscal_rule_review.sql",
        "0007_operation_record_fiscal.sql",
        "0008_drop_fiscal_rule_catalog.sql",
      ]) {
        await client.query(await readFile(new URL(`../../migrations/${name}`, import.meta.url), "utf8"));
      }

      await client.query(`
        INSERT INTO contable.entity (id, kind, country, currency, framework, external_system, external_ref, name, created_at)
        VALUES ('10000000-0000-4000-8000-000000000001', 'PLATFORM', 'ZZ', 'TST', 'TEST', 'test', 'legacy', 'Anterior', now());
        INSERT INTO contable.chart (id, framework, version, valid_from, status)
        VALUES ('10000000-0000-4000-8000-000000000002', 'TEST', '1', '2026-01-01', 'DRAFT');
        INSERT INTO contable.posting_rule (id, framework, event_type, version, valid_from, rule_id, lines)
        VALUES ('10000000-0000-4000-8000-000000000003', 'TEST', 'Test', '1', '2026-01-01', 'R-TEST', '[{},{}]');
        INSERT INTO contable.journal_entry
          (id, entity_id, entry_date, currency, chart_id, posting_rule_id, event_type, source_system, source_id, name, created_at)
        VALUES ('10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001',
                '2026-01-01', 'TST', '10000000-0000-4000-8000-000000000002',
                '10000000-0000-4000-8000-000000000003', 'Test', 'test', 'legacy', 'Anterior', now());
        INSERT INTO contable.journal_line (entry_id, line_no, account, debit, credit)
        VALUES ('10000000-0000-4000-8000-000000000004', 1, 'A', 100, 0),
               ('10000000-0000-4000-8000-000000000004', 2, 'B', 0, 100);
        SET CONSTRAINTS ALL IMMEDIATE;
      `);
      await client.query(await readFile(new URL("../../migrations/0009_management_books.sql", import.meta.url), "utf8"));
      const { rows } = await client.query<{
        name: string;
        books_from: Date | null;
        nature: string;
        entity_kinds: string[];
        party_system: string | null;
        party_ref: string | null;
        lines: string;
      }>(`
        SELECT e.name, e.books_from, c.nature, c.entity_kinds, j.party_system, j.party_ref,
               (SELECT count(*) FROM contable.journal_line l WHERE l.entry_id = j.id)::text AS lines
        FROM contable.entity e
        JOIN contable.journal_entry j ON j.entity_id = e.id
        JOIN contable.chart c ON c.id = j.chart_id
        WHERE j.id = '10000000-0000-4000-8000-000000000004'
      `);
      expect(rows).toEqual([{
        name: "Anterior",
        books_from: null,
        nature: "OFFICIAL",
        entity_kinds: ["PLATFORM"],
        party_system: null,
        party_ref: null,
        lines: "2",
      }]);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  describe("[R-CORE-012][R-CORE-013] actualización del ámbito de operaciones a 0010", () => {
    async function withPreviousSchema(work: (client: pg.PoolClient) => Promise<void>): Promise<void> {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("DROP SCHEMA contable CASCADE");
        await client.query("CREATE SCHEMA contable");
        for (const name of [
          "0001_core.sql", "0002_statement_group.sql", "0003_operation_records.sql",
          "0004_operation_record_v2.sql", "0005_fiscal_rule_catalog.sql", "0006_fiscal_rule_review.sql",
          "0007_operation_record_fiscal.sql", "0008_drop_fiscal_rule_catalog.sql", "0009_management_books.sql",
        ]) {
          await client.query(await readFile(new URL(`../../migrations/${name}`, import.meta.url), "utf8"));
        }
        await work(client);
      } finally {
        await client.query("ROLLBACK");
        client.release();
      }
    }

    const migration = () => readFile(new URL("../../migrations/0010_operations_tenant_scope.sql", import.meta.url), "utf8");
    const insert = async (client: pg.PoolClient, id: string, organization: string, source: string, links: string[] = [], reverses: string | null = null) => {
      await client.query(
        `INSERT INTO contable.operation_record
          (id, organization_id, kind, occurred_on, amount, currency, counterparty, source_system, source_id, links, origin, recorded_by, reverses, reason)
         VALUES ($1, $2, 'INVOICE', '2026-01-01', 100, 'EUR', 'Prueba', 'test', $3, $4::uuid[], 'AUTOMATIC', 'system', $5::uuid, $6)`,
        [id, organization, source, links, reverses, reverses ? "Prueba" : null],
      );
    };
    const a = "10000000-0000-4000-8000-000000000011";
    const b = "10000000-0000-4000-8000-000000000012";
    const c = "10000000-0000-4000-8000-000000000013";

    it("conserva operaciones históricas y permite el mismo origen en otra organización", async () => {
      await withPreviousSchema(async (client) => {
        await insert(client, a, "org-a", "origen");
        await client.query(await migration());
        await insert(client, b, "org-b", "origen");
        const { rows } = await client.query<{ organization_id: string; id: string }>(
          "SELECT organization_id, id FROM contable.operation_record ORDER BY organization_id",
        );
        expect(rows).toEqual([{ organization_id: "org-a", id: a }, { organization_id: "org-b", id: b }]);
        await client.query("SAVEPOINT before_invalid");
        await expect(insert(client, c, "org-b", "otro", [a])).rejects.toThrow(/enlaces de la operación no son válidos/);
        await client.query("ROLLBACK TO SAVEPOINT before_invalid");
        await expect(insert(client, c, "org-b", "otro", [], a)).rejects.toThrow(/operation_record_reversal_scope_fk/);
        await client.query("ROLLBACK TO SAVEPOINT before_invalid");
      });
    });

    for (const invalid of ["enlace", "reversión"] as const) {
      it(`rechaza una ${invalid} histórica entre organizaciones sin alterar los datos`, async () => {
        await withPreviousSchema(async (client) => {
          await insert(client, a, "org-a", "a");
          await insert(client, b, "org-b", "b", invalid === "enlace" ? [a] : [], invalid === "reversión" ? a : null);
          await client.query("SAVEPOINT before_migration");
          await expect(client.query(await migration())).rejects.toThrow(/enlaces históricos/);
          await client.query("ROLLBACK TO SAVEPOINT before_migration");
          const { rows } = await client.query<{ id: string }>("SELECT id FROM contable.operation_record ORDER BY id");
          expect(rows.map((row) => row.id)).toEqual([a, b]);
          await expect(insert(client, c, "org-b", "a")).rejects.toThrow(/operation_record_source_key/);
          await client.query("ROLLBACK TO SAVEPOINT before_migration");
        });
      });
    }
  });
});
