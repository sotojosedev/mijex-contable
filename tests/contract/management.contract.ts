import { beforeEach, describe, expect, it } from "vitest";
import { createLedger, type Ledger } from "../../src/core/ledger.js";
import type { LedgerStore } from "../../src/core/ports.js";
import type { BusinessEvent, LedgerEntity } from "../../src/core/types.js";

// Contrato de la spec 006 (corte 006a), común a todos los almacenes. Marco FICTICIO de gestión ("GEST"): el motor
// no conoce comunidades ni países; solo la naturaleza del plan, los tipos que admite y la fecha de inicio.

interface ContractEnv {
  readonly store: LedgerStore;
}

const ACCOUNTS = [
  { code: "1100", name: "Banco", type: "ASSET", normalSide: "DEBIT", group: "CASH" },
  { code: "1200", name: "Propietarios pendientes", type: "ASSET", normalSide: "DEBIT" },
  { code: "3100", name: "Remanente", type: "EQUITY", normalSide: "CREDIT" },
  { code: "3200", name: "Fondo de reserva", type: "EQUITY", normalSide: "CREDIT", group: "RESERVE_FUND" },
  { code: "4100", name: "Cuotas", type: "REVENUE", normalSide: "CREDIT" },
  { code: "6100", name: "Mantenimiento", type: "EXPENSE", normalSide: "DEBIT" },
] as const;

export function managementContract(name: string, makeEnv: () => Promise<ContractEnv>): void {
  describe(`libros de gestión, spec 006a (${name})`, () => {
    let ledger: Ledger;
    let community: LedgerEntity;

    const fee = (overrides: Partial<BusinessEvent> = {}): BusinessEvent => ({
      entityId: community.id, type: "FeeAccrued", source: { system: "contable-operations", id: "op-1" }, name: "accrued",
      occurredOn: "2026-02-01", currency: "EUR", amounts: { total: 12_000n }, ...overrides,
    });

    beforeEach(async () => {
      const env = await makeEnv();
      ledger = createLedger({ store: env.store, clock: { now: () => new Date("2026-11-25T10:00:00Z") } });
      const chart = await ledger.registerChart({ framework: "GEST", version: "1", validFrom: "2026-01-01", referenceIds: ["REF-DEC-017"], accounts: ACCOUNTS, nature: "MANAGEMENT", entityKinds: ["COMMUNITY"] });
      await ledger.approveChart(chart.id, { actor: "duenio" });
      await ledger.registerRule({ framework: "GEST", eventType: "FeeAccrued", version: "1", validFrom: "2026-01-01", ruleId: "R-TEST-G1", referenceIds: [], lines: [{ side: "DEBIT", account: "1200", amount: "total" }, { side: "CREDIT", account: "4100", amount: "total" }] });
      await ledger.registerRule({ framework: "GEST", eventType: "OpeningBalance", version: "1", validFrom: "2026-01-01", ruleId: "R-TEST-G0", referenceIds: [], lines: [{ side: "DEBIT", account: "1100", amount: "bank" }, { side: "DEBIT", account: "1200", amount: "receivable" }, { side: "CREDIT", account: "3200", amount: "reserve" }, { side: "CREDIT", account: "3100", amount: "equity" }] });
      community = await ledger.registerEntity({ kind: "COMMUNITY", country: "ES", currency: "EUR", framework: "GEST", external: { system: "property", ref: "community-1" }, name: "CP Calle Mayor 1", booksFrom: "2026-01-01" });
    });

    describe("[R-CORE-019] naturaleza del libro y tipos de entidad admitidos", () => {
      it("el plan guarda su naturaleza y los tipos que admite; por defecto, oficial y solo PLATFORM", async () => {
        const [gest] = await ledger.charts("GEST");
        expect(gest).toMatchObject({ nature: "MANAGEMENT", entityKinds: ["COMMUNITY"] });
        expect(gest?.accounts.find((a) => a.code === "1100")?.group).toBe("CASH");
        expect(gest?.accounts.find((a) => a.code === "3200")?.group).toBe("RESERVE_FUND");
        const plain = await ledger.registerChart({ framework: "OFI", version: "1", validFrom: "2026-01-01", referenceIds: [], accounts: [ACCOUNTS[0], ACCOUNTS[4]] });
        expect(plain).toMatchObject({ nature: "OFFICIAL", entityKinds: ["PLATFORM"] });
      });

      it("una entidad de un tipo que el marco no admite no se registra (fondos de la administradora aparte)", async () => {
        await expect(ledger.registerEntity({ kind: "ORGANIZATION", country: "ES", currency: "EUR", framework: "GEST", external: { system: "property", ref: "org-1" }, name: "Administradora" })).rejects.toMatchObject({ code: "ENTITY_KIND_NOT_ALLOWED" });
        await expect(ledger.registerEntity({ kind: "OWNER", country: "ES", currency: "EUR", framework: "GEST", external: { system: "property", ref: "owner-1" }, name: "Propietario" })).rejects.toMatchObject({ code: "ENTITY_KIND_NOT_ALLOWED" });
      });

      it("un plan sin tipos admitidos o con un tipo desconocido se rechaza", async () => {
        await expect(ledger.registerChart({ framework: "X", version: "1", validFrom: "2026-01-01", referenceIds: [], accounts: [ACCOUNTS[0]], entityKinds: [] })).rejects.toMatchObject({ code: "CHART_INVALID" });
        await expect(ledger.registerChart({ framework: "X", version: "1", validFrom: "2026-01-01", referenceIds: [], accounts: [ACCOUNTS[0]], entityKinds: ["BANCO" as "PLATFORM"] })).rejects.toMatchObject({ code: "CHART_INVALID" });
      });
    });

    describe("[R-CORE-020] fecha de inicio y apertura aprobada", () => {
      it("antes de la fecha de inicio no hay asientos; desde ella, sí", async () => {
        expect(community.booksFrom).toBe("2026-01-01");
        await expect(ledger.post(fee({ occurredOn: "2025-12-31" }))).rejects.toMatchObject({ code: "BEFORE_BOOKS_START" });
        expect((await ledger.post(fee())).created).toBe(true);
      });

      it("la apertura es única, en la fecha de inicio, con su acta y su autor; repetirla es idempotente", async () => {
        const amounts = { bank: 50_000n, receivable: 3_000n, reserve: 8_000n, equity: 45_000n };
        const { entry, created } = await ledger.open(community.id, { amounts, approvalRef: "acta-junta-2025-12-15", actor: "admin-1" });
        expect(created).toBe(true);
        expect(entry).toMatchObject({ entryDate: "2026-01-01", eventType: "OpeningBalance", name: "opening", source: { system: "approval", id: "acta-junta-2025-12-15" }, actor: "admin-1" });
        expect((await ledger.open(community.id, { amounts, approvalRef: "acta-junta-2025-12-15", actor: "admin-1" })).created).toBe(false);
        await expect(ledger.open(community.id, { amounts, approvalRef: "otra-acta", actor: "admin-1" })).rejects.toMatchObject({ code: "OPENING_INVALID" });
        const bs = await ledger.balanceSheet(community.id, { at: "2026-01-01" });
        expect(bs).toMatchObject({ totalAssets: 53_000n, balanced: true });
      });

      it("la apertura descuadrada, sin acta o sin autor se rechaza; tampoco entra por `post`", async () => {
        await expect(ledger.open(community.id, { amounts: { bank: 1n, receivable: 0n, reserve: 0n, equity: 2n }, approvalRef: "a", actor: "x" })).rejects.toMatchObject({ code: "UNBALANCED" });
        await expect(ledger.open(community.id, { amounts: { bank: 1n, receivable: 0n, reserve: 0n, equity: 1n }, approvalRef: " ", actor: "x" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
        await expect(ledger.open(community.id, { amounts: { bank: 1n, receivable: 0n, reserve: 0n, equity: 1n }, approvalRef: "a", actor: "" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
        await expect(ledger.post(fee({ type: "OpeningBalance", amounts: { bank: 1n, receivable: 0n, reserve: 0n, equity: 1n } }))).rejects.toMatchObject({ code: "OPENING_INVALID" });
      });

      it("sin fecha de inicio no hay apertura", async () => {
        const noStart = await ledger.registerEntity({ kind: "COMMUNITY", country: "ES", currency: "EUR", framework: "GEST", external: { system: "property", ref: "community-2" }, name: "CP 2" });
        expect(noStart.booksFrom).toBeUndefined();
        await expect(ledger.open(noStart.id, { amounts: { bank: 1n, receivable: 0n, reserve: 0n, equity: 1n }, approvalRef: "a", actor: "x" })).rejects.toMatchObject({ code: "OPENING_INVALID" });
      });
    });

    describe("contraparte del asiento (morosidad, plan P2)", () => {
      it("se guarda y se relee; es solo una referencia", async () => {
        const { entry } = await ledger.post(fee({ party: { system: "property", ref: "owner-7" } }));
        expect(entry.party).toEqual({ system: "property", ref: "owner-7" });
        expect((await ledger.entryBySource(community.id, { system: "contable-operations", id: "op-1" }, "accrued"))?.party).toEqual({ system: "property", ref: "owner-7" });
        await expect(ledger.post(fee({ source: { system: "contable-operations", id: "op-2" }, party: { system: "property", ref: " " } }))).rejects.toMatchObject({ code: "INVALID_INPUT" });
      });
    });
    describe("[R-CORE-021] presupuesto versionado de solo inserción", () => {
      const input = (overrides = {}) => ({ entityId: community.id, fiscalYear: 2026, kind: "ORDINARY" as const, approvedOn: "2025-12-15", approvalRef: "acta-2025-12-15", recordedBy: "admin-1", lines: [{ account: "4100", amount: 144_000n }, { account: "6100", amount: 120_000n }], ...overrides });

      it("cada alta es una versión nueva; se lee la última", async () => {
        const v1 = await ledger.registerBudget(input());
        expect(v1).toMatchObject({ version: 1, fiscalYear: 2026, kind: "ORDINARY", approvalRef: "acta-2025-12-15" });
        const v2 = await ledger.registerBudget(input({ approvedOn: "2026-03-01", approvalRef: "acta-2026-03-01", lines: [{ account: "6100", amount: 130_000n }] }));
        expect(v2.version).toBe(2);
        expect(await ledger.budget(community.id, 2026, "ORDINARY")).toMatchObject({ version: 2, lines: [{ account: "6100", amount: 130_000n }] });
        expect(await ledger.budget(community.id, 2026, "EXTRAORDINARY")).toBeUndefined();
      });

      it("sin acta, sin autor, con importes negativos, cuentas repetidas, fuera del plan o que no son de ingreso o gasto, se rechaza", async () => {
        await expect(ledger.registerBudget(input({ approvalRef: " " }))).rejects.toMatchObject({ code: "BUDGET_INVALID" });
        await expect(ledger.registerBudget(input({ recordedBy: "" }))).rejects.toMatchObject({ code: "BUDGET_INVALID" });
        await expect(ledger.registerBudget(input({ lines: [{ account: "6100", amount: -1n }] }))).rejects.toMatchObject({ code: "BUDGET_INVALID" });
        await expect(ledger.registerBudget(input({ lines: [{ account: "6100", amount: 1n }, { account: "6100", amount: 2n }] }))).rejects.toMatchObject({ code: "BUDGET_INVALID" });
        await expect(ledger.registerBudget(input({ lines: [{ account: "9999", amount: 1n }] }))).rejects.toMatchObject({ code: "BUDGET_INVALID" });
        await expect(ledger.registerBudget(input({ lines: [{ account: "1100", amount: 1n }] }))).rejects.toMatchObject({ code: "BUDGET_INVALID" });
        await expect(ledger.registerBudget(input({ lines: [] }))).rejects.toMatchObject({ code: "BUDGET_INVALID" });
        await expect(ledger.registerBudget(input({ fiscalYear: 2026.5 }))).rejects.toMatchObject({ code: "BUDGET_INVALID" });
      });
    });

    describe("pendientes por contraparte (morosidad, plan P2)", () => {
      it("saldo de cada propietario en la cuenta, sin los que están a cero; lo que no tiene contraparte, aparte", async () => {
        await ledger.post(fee({ party: { system: "property", ref: "owner-1" } }));
        await ledger.post(fee({ source: { system: "contable-operations", id: "op-2" }, party: { system: "property", ref: "owner-2" }, amounts: { total: 5_000n } }));
        await ledger.post(fee({ source: { system: "contable-operations", id: "op-3" }, party: { system: "property", ref: "owner-3" }, amounts: { total: 1_000n } }));
        await ledger.post(fee({ source: { system: "contable-operations", id: "op-4" }, amounts: { total: 700n } }));
        const { entry } = await ledger.post(fee({ source: { system: "contable-operations", id: "op-3" }, name: "again", party: { system: "property", ref: "owner-3" }, amounts: { total: 1_000n } }));
        await ledger.reverse(entry.id, { actor: "admin", reason: "duplicada", on: "2026-02-02" });
        const result = await ledger.partyBalances(community.id, { at: "2026-12-31", account: "1200" });
        expect(result.rows).toEqual([
          { party: { system: "property", ref: "owner-1" }, balance: 12_000n },
          { party: { system: "property", ref: "owner-2" }, balance: 5_000n },
          { party: { system: "property", ref: "owner-3" }, balance: 1_000n },
        ]);
        expect(result.unassigned).toBe(700n);
        expect((await ledger.partyBalances(community.id, { at: "2026-01-31", account: "1200" })).rows).toEqual([]);
      });
    });
  });
}
