import { describe, expect, it } from "vitest";
import { createLedger } from "../../src/core/ledger.js";
import { COMMUNITY_EVENTS, COMMUNITY_EVENTS_2026_1, COMMUNITY_FRAMEWORK_HISTORY, COMMUNITY_FRAMEWORKS, communityFrameworkHistory, DO_CONDOMINIO_GESTION, ES_LPH_GESTION } from "../../src/frameworks/community.js";
import { ensureFrameworkHistory, ruleInputs } from "../../src/frameworks/mijex.js";
import { createMemoryLedgerStore } from "../../src/testing/memory-store.js";

// Spec 006 · 006b: marcos de GESTIÓN (no oficiales) de comunidades (ES, LPH) y condominios (RD). Plan §3.3, aprobado
// por el dueño el 2026-11-25 (P1).

// Importes de ejemplo que cuadran por evento (céntimos).
const SAMPLE: Record<string, Record<string, bigint>> = {
  FeeAccrued: { total: 12_000n, ordinary: 11_000n, reserve: 1_000n },
  LevyAccrued: { total: 5_000n },
  OwnerPaymentReceived: { bank: 10_000n, cash: 2_500n, applied: 12_000n, excess: 500n },
  OwnerAdvanceApplied: { amount: 500n },
  ExpenseAccrued: { maintenance: 3_000n, utilities: 1_000n, insurance: 0n, administration: 800n, staff: 0n, other: 200n, net: 4_500n, withheld: 500n },
  SupplierPaid: { total: 4_500n, bank: 4_500n, cash: 0n },
  WithholdingPaid: { amount: 500n },
  ReserveFundApplied: { amount: 1_000n },
  OtherIncome: { amount: 300n },
  OwnerAdvanceRefunded: { amount: 200n },
  // Spec 007 (decisión 4 del dueño, 2026-12-13): fondos de terceros y otros ingresos por tipo con el impuesto dado.
  ThirdPartyFundsReceived: { bank: 700n, cash: 0n, total: 700n },
  ThirdPartyFundsPaid: { total: 700n, bank: 700n, cash: 0n },
  LateChargeIncome: { bank: 150n, cash: 0n, net: 150n, tax: 0n },
  CommonAreaRentIncome: { bank: 1_180n, cash: 0n, net: 1_000n, tax: 180n },
  ServiceIncome: { bank: 0n, cash: 400n, net: 400n, tax: 0n },
  SaleIncome: { bank: 236n, cash: 0n, net: 200n, tax: 36n },
  TaxPaid: { amount: 216n },
};
/** Valor que la prueba sabe presente (sin aserción no nula). */
function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error("valor esperado ausente");
  return v;
}
const OPENING_ONLY = new Set(["OpeningBalance", "OpeningReceivable"]);
const OPENING = { bank: 50_000n, cash: 1_000n, receivable: 3_000n, payable: 2_000n, advances: 0n, withheld: 0n, reserve: 8_000n, equity: 44_000n };

describe("[R-CORE-019] marcos de gestión de comunidades y condominios", () => {
  it.each(COMMUNITY_FRAMEWORKS)("$framework: de gestión, solo para comunidades, con un rol por cuenta y todos los roles cubiertos", (fw) => {
    expect(fw).toMatchObject({ nature: "MANAGEMENT", entityKinds: ["COMMUNITY"] });
    const roles = fw.accounts.map((a) => a.role);
    expect(new Set(roles).size).toBe(roles.length);
    expect(new Set(fw.accounts.map((a) => a.code)).size).toBe(fw.accounts.length);
    for (const e of COMMUNITY_EVENTS) for (const l of e.lines) expect(roles, `${e.type}: ${l.role}`).toContain(l.role);
    expect(fw.accounts.filter((a) => a.group === "CASH").map((a) => a.role).sort()).toEqual(["BANK", "CASH"]);
    expect(fw.accounts.find((a) => a.group === "RESERVE_FUND")?.role).toBe("RESERVE_FUND");
  });

  it("ES cita la LPH y la decisión del dueño, nunca el PGC; RD no declara fuente legal (Q4)", () => {
    expect(ES_LPH_GESTION.referenceIds).toEqual(["REF-ES-014", "REF-DEC-017", "REF-DEC-022"]);
    expect(DO_CONDOMINIO_GESTION.referenceIds).toEqual(["REF-DEC-017", "REF-DEC-022"]);
    expect(must(COMMUNITY_FRAMEWORK_HISTORY["DO-CONDOMINIO-GESTION"][0]).referenceIds).toEqual(["REF-DEC-017"]);
    expect(ES_LPH_GESTION.reserveFundMinimum).toEqual({ basisPoints: 1000, ruleId: "R-ES-302", referenceIds: ["REF-ES-014"] });
    expect(DO_CONDOMINIO_GESTION.reserveFundMinimum).toBeUndefined();
  });

  it("cada evento implementa su regla: la apertura R-CORE-020; ES R-ES-301; RD R-CORE-019", () => {
    const es = new Map(ruleInputs(ES_LPH_GESTION).map((r) => [r.eventType, r.ruleId]));
    const rd = new Map(ruleInputs(DO_CONDOMINIO_GESTION).map((r) => [r.eventType, r.ruleId]));
    expect(es.get("OpeningBalance")).toBe("R-CORE-020");
    expect(es.get("OpeningReceivable")).toBe("R-CORE-020");
    expect(rd.get("OpeningBalance")).toBe("R-CORE-020");
    expect(es.get("FeeAccrued")).toBe("R-ES-301");
    expect(rd.get("FeeAccrued")).toBe("R-CORE-019");
  });

  it.each(COMMUNITY_FRAMEWORKS)("$framework: apertura y todos los eventos cuadran; la administradora no tiene libros aquí", async (fw) => {
    const ledger = createLedger({ store: createMemoryLedgerStore() });
    await ensureFrameworkHistory(ledger, communityFrameworkHistory(fw.framework), { approvedBy: "duenio (REF-DEC-017)" });
    const currency = fw.country === "ES" ? "EUR" : "DOP";
    const entity = await ledger.registerEntity({ kind: "COMMUNITY", country: fw.country, currency, framework: fw.framework, external: { system: "property", ref: "c-1" }, name: "Comunidad", booksFrom: "2026-01-01" });
    await ledger.open(entity.id, { amounts: OPENING, approvalRef: "acta-1", actor: "admin" });
    await ledger.post({ entityId: entity.id, type: "OpeningReceivable", source: { system: "property", id: "opening-owner-1" }, name: "opening", occurredOn: "2026-01-01", currency, amounts: { amount: 3_000n }, party: { system: "property", ref: "owner:1" } });
    for (const e of COMMUNITY_EVENTS.filter((x) => !OPENING_ONLY.has(x.type))) {
      const amounts = SAMPLE[e.type];
      expect(amounts, e.type).toBeDefined();
      const { created } = await ledger.post({ entityId: entity.id, type: e.type, source: { system: "contable-operations", id: e.type }, name: "n", occurredOn: "2026-12-05", currency, amounts: amounts ?? {} });
      expect(created).toBe(true);
    }
    expect((await ledger.balanceSheet(entity.id, { at: "2026-12-31" })).balanced).toBe(true);
    await expect(ledger.registerEntity({ kind: "ORGANIZATION", country: fw.country, currency, framework: fw.framework, external: { system: "property", ref: "org-1" }, name: "Administradora" })).rejects.toMatchObject({ code: "ENTITY_KIND_NOT_ALLOWED" });
  });
});

describe("[R-CORE-020] pendiente de cobro de la apertura por deudor (Property 064, OpeningReceivable)", () => {
  it("solo en la fecha de inicio y con contraparte; la morosidad lo ve por deudor", async () => {
    const ledger = createLedger({ store: createMemoryLedgerStore() });
    await ensureFrameworkHistory(ledger, COMMUNITY_FRAMEWORK_HISTORY["ES-LPH-GESTION"], { approvedBy: "duenio" });
    const cp = await ledger.registerEntity({ kind: "COMMUNITY", country: "ES", currency: "EUR", framework: "ES-LPH-GESTION", external: { system: "property", ref: "c-9" }, name: "CP", booksFrom: "2026-01-01" });
    const ev = { entityId: cp.id, type: "OpeningReceivable", source: { system: "property", id: "op-o1" }, name: "opening", currency: "EUR", amounts: { amount: 1_500n } } as const;
    await expect(ledger.post({ ...ev, occurredOn: "2026-01-02", party: { system: "property", ref: "owner:1" } })).rejects.toMatchObject({ code: "OPENING_INVALID" });
    await expect(ledger.post({ ...ev, occurredOn: "2026-01-01" })).rejects.toMatchObject({ code: "OPENING_INVALID" });
    await ledger.post({ ...ev, occurredOn: "2026-01-01", party: { system: "property", ref: "owner:1" } });
    expect((await ledger.partyBalances(cp.id, { at: "2026-01-31", account: "4300" })).rows).toEqual([{ party: { system: "property", ref: "owner:1" }, balance: 1_500n }]);
  });
});

describe("[R-CORE-022] spec 007: fondos de terceros del condominio, nunca ingreso", () => {
  it.each(COMMUNITY_FRAMEWORKS)("$framework: la cuenta de terceros es pasivo y sus eventos no tocan ingresos", (fw) => {
    const byRole = new Map(fw.accounts.map((x) => [x.role, x]));
    expect(byRole.get("THIRD_PARTY_FUNDS")).toMatchObject({ type: "LIABILITY", normalSide: "CREDIT" });
    for (const type of ["ThirdPartyFundsReceived", "ThirdPartyFundsPaid"]) {
      const e = must(COMMUNITY_EVENTS.find((x) => x.type === type));
      expect(e.lines.some((l) => byRole.get(l.role as never)?.type === "REVENUE"), type).toBe(false);
    }
    const rules = new Map(ruleInputs(fw).map((r) => [r.eventType, r.ruleId]));
    expect(rules.get("ThirdPartyFundsReceived")).toBe("R-CORE-022");
    expect(rules.get("ThirdPartyFundsPaid")).toBe("R-CORE-022");
  });
});

describe("[R-CORE-019] spec 007: otros ingresos por tipo, con el impuesto que da fiscal-core", () => {
  it.each(COMMUNITY_FRAMEWORKS)("$framework: cada tipo a su cuenta de ingreso y el impuesto a «impuestos por pagar»", (fw) => {
    const byRole = new Map(fw.accounts.map((x) => [x.role, x]));
    const revenue: Record<string, string> = { LateChargeIncome: "LATE_CHARGE_REVENUE", CommonAreaRentIncome: "COMMON_AREA_REVENUE", ServiceIncome: "SERVICE_REVENUE", SaleIncome: "SALES_REVENUE" };
    for (const [type, role] of Object.entries(revenue)) {
      const e = must(COMMUNITY_EVENTS.find((x) => x.type === type));
      expect(e.lines.filter((l) => l.side === "CREDIT").map((l) => l.role).sort(), type).toEqual([role, "TAX_PAYABLE"].sort());
      expect(byRole.get(role as never)?.type).toBe("REVENUE");
    }
    expect(byRole.get("TAX_PAYABLE")).toMatchObject({ type: "LIABILITY" });
    expect(new Set(Object.values(revenue).map((r) => byRole.get(r as never)?.code)).size).toBe(4);
  });
});

describe("spec 007: historial del marco (2026.1 congelada → 2026.2)", () => {
  it.each(Object.entries(COMMUNITY_FRAMEWORK_HISTORY))("%s: los libros desde enero siguen con 2026.1 y los eventos nuevos rigen desde 2026.2", async (name, history) => {
    expect(history.map((f) => f.version)).toEqual(["2026.1", "2026.2"]);
    expect(must(history[0]).events).toBe(COMMUNITY_EVENTS_2026_1);
    expect(must(history[0]).accounts.every((a) => must(history[1]).accounts.some((b) => b.code === a.code && b.role === a.role))).toBe(true);
    const ledger = createLedger({ store: createMemoryLedgerStore() });
    expect(await ensureFrameworkHistory(ledger, history, { approvedBy: "duenio" })).toEqual(["INSTALLED", "INSTALLED"]);
    expect(await ensureFrameworkHistory(ledger, history, { approvedBy: "duenio" })).toEqual(["PRESENT", "PRESENT"]);
    const fw = must(history[1]);
    const currency = fw.country === "ES" ? "EUR" : "DOP";
    const entity = await ledger.registerEntity({ kind: "COMMUNITY", country: fw.country, currency, framework: name, external: { system: "property", ref: "c-h" }, name: "C", booksFrom: "2026-01-01" });
    const post = (type: string, occurredOn: string, amounts: Record<string, bigint>) => ledger.post({ entityId: entity.id, type, source: { system: "t", id: `${type}:${occurredOn}` }, name: "n", occurredOn, currency, amounts });
    expect((await post("FeeAccrued", "2026-03-01", must(SAMPLE.FeeAccrued))).created).toBe(true);
    await expect(post("ThirdPartyFundsReceived", "2026-03-01", must(SAMPLE.ThirdPartyFundsReceived))).rejects.toBeTruthy();
    expect((await post("ThirdPartyFundsReceived", fw.validFrom, must(SAMPLE.ThirdPartyFundsReceived))).created).toBe(true);
    expect((await post("FeeAccrued", "2026-12-15", must(SAMPLE.FeeAccrued))).created).toBe(true);
  });
});
