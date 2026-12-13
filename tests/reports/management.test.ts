import { beforeEach, describe, expect, it } from "vitest";
import { createLedger, type Ledger } from "../../src/core/ledger.js";
import type { BusinessEvent, LedgerEntity } from "../../src/core/types.js";
import { COMMUNITY_FRAMEWORK_HISTORY, DO_CONDOMINIO_GESTION, ES_LPH_GESTION } from "../../src/frameworks/community.js";
import { ensureFrameworkHistory } from "../../src/frameworks/mijex.js";
import { budgetReport, cashReport, reserveFundStatus } from "../../src/reports/management.js";
import { createMemoryLedgerStore } from "../../src/testing/memory-store.js";

// Spec 006 · 006c: informes de los libros de GESTIÓN de una comunidad (ES-LPH-GESTION). Importes en céntimos.

const NO_EXPENSE = { maintenance: 0n, utilities: 0n, insurance: 0n, administration: 0n, staff: 0n, other: 0n, withheld: 0n };

describe("informes de gestión de una comunidad", () => {
  let ledger: Ledger;
  let cp: LedgerEntity;
  let n = 0;
  const post = (type: string, occurredOn: string, amounts: Record<string, bigint>, extra: Partial<BusinessEvent> = {}) =>
    ledger.post({ entityId: cp.id, type, source: { system: "contable-operations", id: `op-${String(++n)}` }, name: "n", occurredOn, currency: "EUR", amounts, ...extra });

  beforeEach(async () => {
    ledger = createLedger({ store: createMemoryLedgerStore() });
    await ensureFrameworkHistory(ledger, COMMUNITY_FRAMEWORK_HISTORY["ES-LPH-GESTION"], { approvedBy: "duenio" });
    cp = await ledger.registerEntity({ kind: "COMMUNITY", country: "ES", currency: "EUR", framework: "ES-LPH-GESTION", external: { system: "property", ref: "cp-1" }, name: "CP Calle Mayor 1", booksFrom: "2026-01-01" });
    await ledger.open(cp.id, { amounts: { bank: 50_000n, cash: 0n, receivable: 0n, payable: 0n, advances: 0n, withheld: 0n, reserve: 5_000n, equity: 45_000n }, approvalRef: "acta-2025-12-15", actor: "admin" });
    await ledger.registerBudget({ entityId: cp.id, fiscalYear: 2026, kind: "ORDINARY", approvedOn: "2025-12-15", approvalRef: "acta-2025-12-15", recordedBy: "admin", lines: [{ account: "7051", amount: 100_000n }, { account: "6220", amount: 60_000n }, { account: "6280", amount: 40_000n }] });
    // Devengo: cuotas de 30 000 (27 000 ordinaria + 3 000 al fondo), de las que se cobran 20 000.
    await post("FeeAccrued", "2026-02-01", { total: 30_000n, ordinary: 27_000n, reserve: 3_000n }, { party: { system: "property", ref: "owner-1" } });
    await post("OwnerPaymentReceived", "2026-02-10", { bank: 20_000n, cash: 0n, applied: 20_000n, excess: 0n }, { party: { system: "property", ref: "owner-1" } });
    // Gasto de 7 000 en reparaciones, pagado 4 000.
    await post("ExpenseAccrued", "2026-03-01", { ...NO_EXPENSE, maintenance: 7_000n, net: 7_000n });
    await post("SupplierPaid", "2026-03-15", { total: 4_000n, bank: 4_000n, cash: 0n });
  });

  describe("[R-ES-301] devengo frente al presupuesto ordinario (plan de gastos e ingresos y cuentas, LPH art. 14 b)", () => {
    it("cada partida con presupuesto, real y desviación; libros de gestión, criterio de devengo", async () => {
      const r = await budgetReport(ledger, cp.id, { fiscalYear: 2026 });
      expect(r).toMatchObject({ nature: "MANAGEMENT", basis: "ACCRUAL", fiscalYear: 2026, budgetVersion: 1 });
      expect(r.rows).toEqual([
        { account: "6220", name: "Reparaciones y conservación", type: "EXPENSE", budget: 60_000n, actual: 7_000n, deviation: -53_000n },
        { account: "6280", name: "Suministros", type: "EXPENSE", budget: 40_000n, actual: 0n, deviation: -40_000n },
        { account: "7051", name: "Cuotas ordinarias", type: "REVENUE", budget: 100_000n, actual: 27_000n, deviation: -73_000n },
      ]);
      expect(r.totals).toEqual({ revenueBudget: 100_000n, revenueActual: 27_000n, expenseBudget: 100_000n, expenseActual: 7_000n, resultBudget: 0n, resultActual: 20_000n });
    });

    it("sin presupuesto aprobado, solo lo real", async () => {
      const r = await budgetReport(ledger, cp.id, { fiscalYear: 2027 });
      expect(r.budgetVersion).toBeUndefined();
      expect(r.rows).toEqual([]);
    });
  });

  describe("informe de caja (distinto del devengo, Q3)", () => {
    it("saldo inicial, entradas y salidas por tipo de hecho y saldo final de banco y caja", async () => {
      const r = await cashReport(ledger, cp.id, { from: "2026-02-01", to: "2026-03-31" });
      expect(r).toMatchObject({ nature: "MANAGEMENT", basis: "CASH", opening: 50_000n, closing: 66_000n });
      expect(r.movements).toEqual([
        { eventType: "OwnerPaymentReceived", inflow: 20_000n, outflow: 0n },
        { eventType: "SupplierPaid", inflow: 0n, outflow: 4_000n },
      ]);
      // Lo pendiente no es caja: la cuota no cobrada (10 000) y el gasto no pagado (3 000) no aparecen.
      expect(r.opening + r.movements.reduce((s, m) => s + m.inflow - m.outflow, 0n)).toBe(r.closing);
    });

    it("desde el inicio de los libros, la apertura es saldo inicial y no una entrada", async () => {
      const r = await cashReport(ledger, cp.id, { from: "2026-01-01", to: "2026-03-31" });
      expect(r.opening).toBe(50_000n);
      expect(r.movements.map((m) => m.eventType)).toEqual(["OwnerPaymentReceived", "SupplierPaid"]);
      expect(r.closing).toBe(66_000n);
    });
  });

  describe("[R-ES-302] fondo de reserva ≥ 10 % del último presupuesto ordinario (LPH art. 9.1.f)", () => {
    it("aviso sin bloquear: por debajo del mínimo y, tras dotarlo, correcto", async () => {
      // Presupuesto de gastos 100 000 → mínimo 10 000; fondo 5 000 + 3 000 = 8 000.
      expect(await reserveFundStatus(ledger, ES_LPH_GESTION, cp.id, { at: "2026-03-31" })).toEqual({
        status: "BELOW_MINIMUM", balance: 8_000n, minimum: 10_000n, budgetTotal: 100_000n, budget: { fiscalYear: 2026, version: 1 }, ruleId: "R-ES-302", referenceIds: ["REF-ES-014"],
      });
      await post("FeeAccrued", "2026-04-01", { total: 2_000n, ordinary: 0n, reserve: 2_000n });
      expect((await reserveFundStatus(ledger, ES_LPH_GESTION, cp.id, { at: "2026-04-30" })).status).toBe("OK");
    });

    it("el mínimo se redondea al céntimo superior, para no aceptar un saldo por debajo del 10 % exacto", async () => {
      await ledger.registerBudget({ entityId: cp.id, fiscalYear: 2026, kind: "ORDINARY", approvedOn: "2026-03-01", approvalRef: "acta-2026-03-01", recordedBy: "admin", lines: [{ account: "6220", amount: 80_001n }] });
      expect(await reserveFundStatus(ledger, ES_LPH_GESTION, cp.id, { at: "2026-03-31" })).toMatchObject({ minimum: 8_001n, status: "BELOW_MINIMUM", budget: { fiscalYear: 2026, version: 2 } });
    });

    it("sin presupuesto, se indica; en RD el marco no fija mínimo", async () => {
      expect((await reserveFundStatus(ledger, ES_LPH_GESTION, cp.id, { at: "2025-12-31" })).status).toBe("NO_BUDGET");
      expect(await reserveFundStatus(ledger, DO_CONDOMINIO_GESTION, cp.id, { at: "2026-03-31" })).toEqual({ status: "NOT_APPLICABLE" });
    });
  });
});
