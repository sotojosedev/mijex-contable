import { describe, expect, it } from "vitest";
import {
  createOperationsRegister,
  exportOperationsCsv,
  type OperationInput,
  type OperationsStore,
  type OperationsStoreTransaction,
} from "../../src/operations/index.js";

const source = { system: "property", id: "atomic-1" };
const input = (organizationId = "org-a"): OperationInput => ({
  organizationId,
  kind: "INVOICE",
  occurredOn: "2026-11-10",
  amount: 100n,
  currency: "EUR",
  counterparty: "Prueba",
  document: null,
  source,
  origin: "AUTOMATIC",
  recordedBy: "system",
});
const meta = { reason: "Corrección", recordedBy: "system" };

function failingStore(store: OperationsStore, point: 1 | 2 | "commit"): OperationsStore {
  return {
    ...store,
    transaction: (scope, work) => store.transaction(scope, async (tx) => {
      let writes = 0;
      const failingTx: OperationsStoreTransaction = {
        ...tx,
        async insert(record) {
          const result = await tx.insert(record);
          if (++writes === point) throw new Error("Fallo de prueba");
          return result;
        },
      };
      const result = await work(failingTx);
      if (point === "commit") throw new Error("Fallo de prueba");
      return result;
    }),
  };
}

export function atomicOperationsContract(name: string, makeStore: () => Promise<OperationsStore>): void {
  describe(`[R-CORE-012][R-CORE-013] ${name}: corrección atómica y aislamiento`, () => {
    for (const point of [1, 2, "commit"] as const) {
      it(`revierte todas las escrituras si falla en ${String(point)} y permite reintentar`, async () => {
        const store = await makeStore();
        const register = createOperationsRegister({ store });
        const original = await register.record(input());
        const failing = createOperationsRegister({ store: failingStore(store, point) });
        await expect(failing.recordCorrection({ ...input(), amount: 120n }, meta)).rejects.toThrow("Fallo de prueba");
        expect((await register.current("org-a", source))?.id).toBe(original.id);
        expect(await register.list("org-a")).toEqual([original]);

        const corrected = await register.recordCorrection({ ...input(), amount: 120n }, meta);
        expect(corrected.reversal?.reverses).toBe(original.id);
        expect(corrected.record.amount).toBe(120n);
        expect((await register.current("org-a", source))?.id).toBe(corrected.record.id);
        const retry = await register.recordCorrection({ ...input(), amount: 120n }, meta);
        expect(retry.record.id).toBe(corrected.record.id);
        expect(retry.reversal).toBeNull();
        expect(await register.list("org-a")).toHaveLength(3);
      });
    }

    it("aísla consultas, historial y reversiones con el mismo origen en dos organizaciones", async () => {
      const register = createOperationsRegister({ store: await makeStore() });
      const a = await register.record(input("org-a"));
      const b = await register.record(input("org-b"));
      expect(a.id).not.toBe(b.id);
      expect((await register.current("org-a", source))?.id).toBe(a.id);
      expect((await register.current("org-b", source))?.id).toBe(b.id);
      expect(await register.trace("org-b", a.id)).toEqual([]);
      expect(await register.trace("org-a", b.id)).toEqual([]);
      await register.recordReversal("org-b", source, meta);
      expect((await register.current("org-a", source))?.id).toBe(a.id);
      expect(await register.current("org-b", source)).toBeNull();
    });

    it("serializa correcciones concurrentes sin duplicar reversiones ni vigencias", async () => {
      const register = createOperationsRegister({ store: await makeStore() });
      await register.record(input());
      await Promise.all([
        register.recordCorrection({ ...input(), amount: 120n }, meta),
        register.recordCorrection({ ...input(), amount: 130n }, meta),
      ]);
      const history = await register.list("org-a");
      const reversed = history.filter((record) => record.reverses !== null).map((record) => record.reverses);
      expect(new Set(reversed).size).toBe(reversed.length);
      const live = history.filter((record) => record.reverses === null && !reversed.includes(record.id));
      expect(live).toHaveLength(1);
      expect([120n, 130n]).toContain(live[0]?.amount);
    });

    it("rechaza contexto organizacional ausente o vacío", async () => {
      const register = createOperationsRegister({ store: await makeStore() });
      await expect(register.current("", source)).rejects.toMatchObject({ code: "INVALID_INPUT" });
      await expect(register.trace("  ", "missing")).rejects.toMatchObject({ code: "INVALID_INPUT" });
      await expect(register.recordReversal("", source, meta)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    });

    it("rechaza exportaciones que mezclan organizaciones", async () => {
      const register = createOperationsRegister({ store: await makeStore() });
      const a = await register.record(input("org-a"));
      const b = await register.record(input("org-b"));
      expect(() => exportOperationsCsv("org-a", [a, b])).toThrow();
    });

    it("el almacén rechaza enlaces directos a otra organización", async () => {
      const store = await makeStore();
      const register = createOperationsRegister({ store });
      const other = await register.record(input("org-b"));
      const existing = await register.record(input("org-a"));
      await expect(store.transaction({ organizationId: "org-a", source }, (tx) => tx.insert({
        ...existing, id: "10000000-0000-4000-8000-000000000021", sourceVersion: 2, links: [other.id],
      }))).rejects.toThrow();
      expect(await register.list("org-a")).toEqual([existing]);
    });

    it("el almacén rechaza reversiones directas de otro origen", async () => {
      const store = await makeStore();
      const register = createOperationsRegister({ store });
      const other = await register.record({ ...input(), source: { system: "property", id: "other" } });
      const existing = await register.record(input());
      await expect(store.transaction({ organizationId: "org-a", source }, (tx) => tx.insert({
        ...existing, id: "10000000-0000-4000-8000-000000000022", sourceVersion: 2,
        reverses: other.id, reason: "Prueba",
      }))).rejects.toThrow();
      expect(await register.list("org-a")).toHaveLength(2);
    });
  });
}
