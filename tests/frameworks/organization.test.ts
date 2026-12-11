import { describe, expect, it } from "vitest";
import { createLedger } from "../../src/core/ledger.js";
import { installFramework, ruleInputs } from "../../src/frameworks/mijex.js";
import { DO_ORG_GESTION, ES_ORG_GESTION, ORGANIZATION_EVENTS, ORGANIZATION_FRAMEWORKS, organizationEventFor } from "../../src/frameworks/organization.js";
import { createMemoryLedgerStore } from "../../src/testing/memory-store.js";

// Spec 006 · 006e (plan §9, aprobado por el dueño el 2026-12-10, REF-DEC-021): libros de GESTIÓN de la organización.

const SAMPLE: Record<string, Record<string, bigint>> = {
  OwnInvoiceIssued: { receivable: 11_300n, withheld: 500n, fees: 10_000n, rent: 0n, other: 0n, tax: 1_800n },
  ThirdPartyChargeIssued: { amount: 50_000n },
  CollectionReceived: { bank: 60_000n, cash: 1_300n, total: 61_300n },
  DepositReceived: { amount: 20_000n },
  DepositReturned: { amount: 5_000n },
  OwnerSettled: { total: 50_000n, paid: 45_000n, feeOffset: 5_000n },
  SupplierInvoiceReceived: { operations: 2_000n, staff: 0n, other: 500n, tax: 450n, payable: 2_750n, withheld: 200n },
  SupplierPaid: { total: 2_750n, bank: 2_750n, cash: 0n },
  TaxPaid: { amount: 1_350n },
  WithholdingPaid: { amount: 200n },
  FeeOffsetFromOwnerFunds: { amount: 1_000n },
  OwnerTaxPaid: { amount: 700n },
  WithholdingSuffered: { amount: 300n },
  OwnerWithholdingSuffered: { amount: 400n },
  OwnerExpenseCharged: { amount: 900n },
};
const OPENING_ONLY = new Set(["OpeningBalance", "OpeningReceivable"]);
const OPENING = { bank: 100_000n, cash: 2_000n, receivable: 8_000n, payable: 3_000n, thirdParty: 40_000n, deposits: 15_000n, equity: 52_000n };

describe("[R-CORE-022] marcos de gestión de la organización: los fondos de terceros nunca son ingreso", () => {
  it.each(ORGANIZATION_FRAMEWORKS)("$framework: de gestión, solo para organizaciones, un rol por cuenta y todos los roles cubiertos", (fw) => {
    expect(fw).toMatchObject({ nature: "MANAGEMENT", entityKinds: ["ORGANIZATION"] });
    const roles = fw.accounts.map((a) => a.role);
    expect(new Set(roles).size).toBe(roles.length);
    expect(new Set(fw.accounts.map((a) => a.code)).size).toBe(fw.accounts.length);
    for (const e of ORGANIZATION_EVENTS) for (const l of e.lines) expect(roles, `${e.type}: ${l.role}`).toContain(l.role);
    expect(fw.accounts.filter((a) => a.group === "CASH").map((a) => a.role).sort()).toEqual(["BANK", "CASH"]);
  });

  it.each(ORGANIZATION_FRAMEWORKS)("$framework: fondos de terceros y fianzas son pasivo; ingresos solo honorarios, renta propia y otros", (fw) => {
    const byRole = new Map(fw.accounts.map((a) => [a.role, a]));
    expect(byRole.get("THIRD_PARTY_FUNDS")).toMatchObject({ type: "LIABILITY", normalSide: "CREDIT" });
    expect(byRole.get("DEPOSITS_HELD")).toMatchObject({ type: "LIABILITY", normalSide: "CREDIT" });
    expect(fw.accounts.filter((a) => a.type === "REVENUE").map((a) => a.role).sort()).toEqual(["FEES_REVENUE", "OTHER_REVENUE", "RENT_REVENUE"]);
  });

  it("citan la decisión del dueño; ninguno cita el PGC ni declara cumplimiento legal", () => {
    expect(ES_ORG_GESTION.referenceIds).toEqual(["REF-ES-015", "REF-DEC-021"]);
    expect(DO_ORG_GESTION.referenceIds).toEqual(["REF-DEC-021"]);
    const rules = new Map(ruleInputs(ES_ORG_GESTION).map((r) => [r.eventType, r.ruleId]));
    expect(rules.get("OpeningBalance")).toBe("R-CORE-020");
    expect(rules.get("ThirdPartyChargeIssued")).toBe("R-CORE-022");
  });

  it.each(ORGANIZATION_FRAMEWORKS)("$framework: apertura y todos los eventos cuadran; la renta cobrada por cuenta del propietario no toca resultados", async (fw) => {
    const ledger = createLedger({ store: createMemoryLedgerStore() });
    await installFramework(ledger, fw, { approvedBy: "duenio (REF-DEC-021)" });
    const currency = fw.country === "ES" ? "EUR" : "DOP";
    const org = await ledger.registerEntity({ kind: "ORGANIZATION", country: fw.country, currency, framework: fw.framework, external: { system: "property", ref: "org-1" }, name: "Administradora", booksFrom: "2026-01-01" });
    await ledger.open(org.id, { amounts: OPENING, approvalRef: "saldos-1", actor: "admin" });
    for (const e of ORGANIZATION_EVENTS.filter((x) => !OPENING_ONLY.has(x.type))) {
      const amounts = SAMPLE[e.type];
      expect(amounts, e.type).toBeDefined();
      const { created } = await ledger.post({ entityId: org.id, type: e.type, source: { system: "contable-operations", id: e.type }, name: "n", occurredOn: "2026-03-01", currency, amounts: amounts ?? {} });
      expect(created).toBe(true);
    }
    const sheet = await ledger.balanceSheet(org.id, { at: "2026-12-31" });
    expect(sheet.balanced).toBe(true);
    await expect(ledger.registerEntity({ kind: "COMMUNITY", country: fw.country, currency, framework: fw.framework, external: { system: "property", ref: "c-1" }, name: "Comunidad" })).rejects.toMatchObject({ code: "ENTITY_KIND_NOT_ALLOWED" });
  });
});

describe("[R-CORE-023] del registro de operaciones (spec 003) al evento de la organización", () => {
  const base = { amount: 0n, currency: "EUR" } as const;

  it("ingreso propio con desglose → OwnInvoiceIssued; sin desglose → revisión", () => {
    expect(organizationEventFor({ ...base, kind: "INVOICE", nature: "OWN_INCOME", amount: 11_300n }, { revenue: "FEES", net: 10_000n, tax: 1_800n, withheld: 500n }))
      .toEqual({ type: "OwnInvoiceIssued", amounts: { receivable: 11_300n, withheld: 500n, fees: 10_000n, rent: 0n, other: 0n, tax: 1_800n } });
    expect(organizationEventFor({ ...base, kind: "INVOICE", nature: "OWN_INCOME", amount: 11_300n })).toEqual({ review: "BREAKDOWN_REQUIRED" });
  });

  it("el desglose debe cuadrar con el total del registro", () => {
    expect(organizationEventFor({ ...base, kind: "INVOICE", nature: "OWN_INCOME", amount: 11_000n }, { revenue: "RENT", net: 10_000n, tax: 1_800n, withheld: 500n })).toEqual({ review: "BREAKDOWN_MISMATCH" });
  });

  it("renta por cuenta del propietario → fondo de terceros; su cobro salda la cuenta del cliente", () => {
    expect(organizationEventFor({ ...base, kind: "INVOICE", nature: "THIRD_PARTY_FUNDS", amount: 50_000n })).toEqual({ type: "ThirdPartyChargeIssued", amounts: { amount: 50_000n } });
    expect(organizationEventFor({ ...base, kind: "COLLECTION", nature: "THIRD_PARTY_FUNDS", amount: 50_000n })).toEqual({ type: "CollectionReceived", amounts: { bank: 50_000n, cash: 0n, total: 50_000n } });
    expect(organizationEventFor({ ...base, kind: "COLLECTION", nature: "OWN_INCOME", amount: 300n }, { method: "CASH" })).toEqual({ type: "CollectionReceived", amounts: { bank: 0n, cash: 300n, total: 300n } });
  });

  it("liquidación al propietario, pago de impuestos y de retenciones", () => {
    expect(organizationEventFor({ ...base, kind: "PAYMENT", nature: "SETTLEMENT", amount: -45_000n })).toEqual({ type: "OwnerSettled", amounts: { total: 45_000n, paid: 45_000n, feeOffset: 0n } });
    expect(organizationEventFor({ ...base, kind: "PAYMENT", nature: "TAX_PAYMENT", amount: -1_350n })).toEqual({ type: "TaxPaid", amounts: { amount: 1_350n } });
    expect(organizationEventFor({ ...base, kind: "PAYMENT", nature: "WITHHOLDING", amount: -200n })).toEqual({ type: "WithholdingPaid", amounts: { amount: 200n } });
  });

  it("factura de proveedor con desglose → SupplierInvoiceReceived", () => {
    expect(organizationEventFor({ ...base, kind: "SUPPLIER_INVOICE", nature: null, amount: -2_750n }, { expense: "OPERATIONS", net: 2_500n, tax: 450n, withheld: 200n }))
      .toEqual({ type: "SupplierInvoiceReceived", amounts: { operations: 2_500n, staff: 0n, other: 0n, tax: 450n, payable: 2_750n, withheld: 200n } });
  });

  it("sin naturaleza, signo contrario, operación externa o correcciones → revisión, nunca un asiento inventado", () => {
    expect(organizationEventFor({ ...base, kind: "COLLECTION", nature: null, amount: 100n })).toEqual({ review: "UNCLASSIFIED" });
    expect(organizationEventFor({ ...base, kind: "INVOICE", nature: "THIRD_PARTY_FUNDS", amount: -100n })).toEqual({ review: "UNSUPPORTED_SIGN" });
    expect(organizationEventFor({ ...base, kind: "EXTERNAL", nature: "OWN_INCOME", amount: 100n })).toEqual({ review: "UNMAPPED" });
    expect(organizationEventFor({ ...base, kind: "PAYMENT", nature: null, amount: -100n })).toEqual({ review: "UNCLASSIFIED" });
  });

  it("[089 Q1] honorario descontado en la liquidación: sale de los fondos del propietario, sin banco", () => {
    expect(organizationEventFor({ ...base, kind: "COLLECTION", nature: "OWN_INCOME", amount: 1_000n }, { method: "OWNER_FUNDS" })).toEqual({ type: "FeeOffsetFromOwnerFunds", amounts: { amount: 1_000n } });
  });

  it("[089 Q2] impuesto pagado por cuenta del propietario: fondos de terceros, no el impuesto propio", () => {
    expect(organizationEventFor({ ...base, kind: "PAYMENT", nature: "TAX_PAYMENT", amount: -700n }, { onBehalfOf: "OWNER" })).toEqual({ type: "OwnerTaxPaid", amounts: { amount: 700n } });
  });

  it("[089 Q3] retención del inquilino: soportada si la factura es propia; reduce los fondos del propietario si es suya", () => {
    expect(organizationEventFor({ ...base, kind: "WITHHOLDING", nature: "WITHHOLDING", amount: 300n }, { withheldOn: "OWN_INCOME" })).toEqual({ type: "WithholdingSuffered", amounts: { amount: 300n } });
    expect(organizationEventFor({ ...base, kind: "WITHHOLDING", nature: "WITHHOLDING", amount: 400n }, { withheldOn: "THIRD_PARTY_FUNDS" })).toEqual({ type: "OwnerWithholdingSuffered", amounts: { amount: 400n } });
    expect(organizationEventFor({ ...base, kind: "WITHHOLDING", nature: "WITHHOLDING", amount: 400n })).toEqual({ review: "BREAKDOWN_REQUIRED" });
  });

  it("[089 plan §1] gasto del inmueble del propietario: sale de sus fondos, no es gasto de la organización", () => {
    expect(organizationEventFor({ ...base, kind: "SUPPLIER_INVOICE", nature: "THIRD_PARTY_FUNDS", amount: -900n })).toEqual({ type: "OwnerExpenseCharged", amounts: { amount: 900n } });
  });

  it("[089 plan §1] pago a proveedor reconocido por su origen, con fondos propios o del propietario", () => {
    expect(organizationEventFor({ ...base, kind: "PAYMENT", nature: null, amount: -900n }, { paysSupplier: true })).toEqual({ type: "SupplierPaid", amounts: { total: 900n, bank: 900n, cash: 0n } });
    expect(organizationEventFor({ ...base, kind: "PAYMENT", nature: "THIRD_PARTY_FUNDS", amount: -900n }, { paysSupplier: true, method: "CASH" })).toEqual({ type: "SupplierPaid", amounts: { total: 900n, bank: 0n, cash: 900n } });
  });
});
