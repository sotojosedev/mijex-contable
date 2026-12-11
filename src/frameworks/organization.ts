import type { Account, Side } from "../core/types.js";
import type { OperationKind, OperationNature } from "../operations/index.js";
import type { EventDefinition, EventLine } from "./events.js";
import type { FrameworkAccount, FrameworkData } from "./mijex.js";

// Spec 006 · 006e (plan §9, aprobado por el dueño el 2026-12-10, REF-DEC-021): marcos de GESTIÓN, no oficiales, para
// la organización (empresa administradora). Su contabilidad oficial la lleva su gestoría (CCom art. 25.2). Los fondos
// de terceros (renta cobrada por cuenta del propietario) y las fianzas son pasivo, nunca ingreso (R-CORE-022). La
// numeración española sigue el PGC solo por familiaridad (P6); el PGC no se cita como fuente.

export type OrganizationRole =
  | "BANK"
  | "CASH"
  | "CLIENTS_RECEIVABLE"
  | "WITHHOLDING_SUFFERED"
  | "PURCHASE_TAX"
  | "SUPPLIERS_PAYABLE"
  | "THIRD_PARTY_FUNDS"
  | "DEPOSITS_HELD"
  | "SALES_TAX_PAYABLE"
  | "WITHHOLDING_PAYABLE"
  | "OPENING_EQUITY"
  | "FEES_REVENUE"
  | "RENT_REVENUE"
  | "OTHER_REVENUE"
  | "EXP_OPERATIONS"
  | "EXP_STAFF"
  | "EXP_OTHER";

const line = (side: Side) => (role: OrganizationRole, amount: string): EventLine<OrganizationRole> => ({ side, role, amount });
const D = line("DEBIT");
const C = line("CREDIT");

/** Eventos de la organización. Impuestos y retenciones llegan calculados por fiscal-core: aquí solo se registran (AGENTS.md §7). */
export const ORGANIZATION_EVENTS: readonly EventDefinition<OrganizationRole>[] = [
  { type: "OpeningBalance", description: "Saldos iniciales de la organización (R-CORE-020)", lines: [D("BANK", "bank"), D("CASH", "cash"), D("CLIENTS_RECEIVABLE", "receivable"), C("SUPPLIERS_PAYABLE", "payable"), C("THIRD_PARTY_FUNDS", "thirdParty"), C("DEPOSITS_HELD", "deposits"), C("OPENING_EQUITY", "equity")] },
  { type: "OpeningReceivable", description: "Pendiente de cobro de un deudor en la apertura", lines: [D("CLIENTS_RECEIVABLE", "amount"), C("OPENING_EQUITY", "amount")] },
  { type: "OwnInvoiceIssued", description: "Factura o recibo propio (honorarios, comisión, renta de un inmueble propio u otros), con el impuesto y la retención dados", lines: [D("CLIENTS_RECEIVABLE", "receivable"), D("WITHHOLDING_SUFFERED", "withheld"), C("FEES_REVENUE", "fees"), C("RENT_REVENUE", "rent"), C("OTHER_REVENUE", "other"), C("SALES_TAX_PAYABLE", "tax")] },
  { type: "ThirdPartyChargeIssued", description: "Cargo por cuenta de un tercero (renta del propietario): fondo de terceros, no ingreso", lines: [D("CLIENTS_RECEIVABLE", "amount"), C("THIRD_PARTY_FUNDS", "amount")] },
  { type: "CollectionReceived", description: "Cobro de un cargo propio o de terceros (banco o caja)", lines: [D("BANK", "bank"), D("CASH", "cash"), C("CLIENTS_RECEIVABLE", "total")] },
  { type: "DepositReceived", description: "Fianza o depósito recibido en custodia", lines: [D("BANK", "amount"), C("DEPOSITS_HELD", "amount")] },
  { type: "DepositReturned", description: "Fianza o depósito devuelto", lines: [D("DEPOSITS_HELD", "amount"), C("BANK", "amount")] },
  { type: "OwnerSettled", description: "Liquidación al propietario de lo cobrado por su cuenta, menos el honorario que se le descuenta", lines: [D("THIRD_PARTY_FUNDS", "total"), C("BANK", "paid"), C("CLIENTS_RECEIVABLE", "feeOffset")] },
  { type: "SupplierInvoiceReceived", description: "Factura de un proveedor de la organización, con el impuesto y la retención dados", lines: [D("EXP_OPERATIONS", "operations"), D("EXP_STAFF", "staff"), D("EXP_OTHER", "other"), D("PURCHASE_TAX", "tax"), C("SUPPLIERS_PAYABLE", "payable"), C("WITHHOLDING_PAYABLE", "withheld")] },
  { type: "SupplierPaid", description: "Pago a un proveedor (banco o caja)", lines: [D("SUPPLIERS_PAYABLE", "total"), C("BANK", "bank"), C("CASH", "cash")] },
  { type: "TaxPaid", description: "Pago del impuesto de ventas (IVA o ITBIS) liquidado", lines: [D("SALES_TAX_PAYABLE", "amount"), C("BANK", "amount")] },
  { type: "WithholdingPaid", description: "Ingreso de las retenciones practicadas", lines: [D("WITHHOLDING_PAYABLE", "amount"), C("BANK", "amount")] },
  // Property 089 (clarify Q1–Q3, dueño 2026-12-11).
  { type: "FeeOffsetFromOwnerFunds", description: "Honorario descontado al propietario en su liquidación: sale de sus fondos, sin banco", lines: [D("THIRD_PARTY_FUNDS", "amount"), C("CLIENTS_RECEIVABLE", "amount")] },
  { type: "OwnerTaxPaid", description: "Impuesto del propietario pagado por su cuenta, con sus fondos", lines: [D("THIRD_PARTY_FUNDS", "amount"), C("BANK", "amount")] },
  { type: "WithholdingSuffered", description: "Retención practicada por el cliente sobre una factura propia", lines: [D("WITHHOLDING_SUFFERED", "amount"), C("CLIENTS_RECEIVABLE", "amount")] },
  { type: "OwnerExpenseCharged", description: "Gasto del inmueble del propietario: sale de sus fondos, no es gasto de la organización", lines: [D("THIRD_PARTY_FUNDS", "amount"), C("SUPPLIERS_PAYABLE", "amount")] },
  { type: "OwnerWithholdingSuffered", description: "Retención practicada por el inquilino sobre la renta del propietario: reduce lo que se le debe", lines: [D("THIRD_PARTY_FUNDS", "amount"), C("CLIENTS_RECEIVABLE", "amount")] },
];

const OPENING_TYPES = new Set(["OpeningBalance", "OpeningReceivable"]);
const THIRD_PARTY_RULE = new Set(["ThirdPartyChargeIssued", "OwnerSettled", "DepositReceived", "DepositReturned", "FeeOffsetFromOwnerFunds", "OwnerTaxPaid", "OwnerWithholdingSuffered", "OwnerExpenseCharged"]);
const eventRuleIds: Readonly<Record<string, string>> = Object.fromEntries(
  ORGANIZATION_EVENTS.map((e) => [e.type, OPENING_TYPES.has(e.type) ? "R-CORE-020" : THIRD_PARTY_RULE.has(e.type) ? "R-CORE-022" : "R-CORE-019"]),
);

const GROUP: Partial<Record<OrganizationRole, Account["group"]>> = { BANK: "CASH", CASH: "CASH" };
const a = (role: OrganizationRole, code: string, name: string, type: Account["type"], normalSide: Account["normalSide"]): FrameworkAccount<OrganizationRole> => {
  const group = GROUP[role];
  return { role, code, name, type, normalSide, ...(group ? { group } : {}) };
};

/** España — organización administradora: libros de gestión (no oficiales). */
export const ES_ORG_GESTION: FrameworkData<OrganizationRole> = {
  framework: "ES-ORG-GESTION",
  country: "ES",
  version: "2026.1",
  validFrom: "2026-01-01",
  referenceIds: ["REF-ES-015", "REF-DEC-021"],
  rulePrefix: "R-CORE-0",
  nature: "MANAGEMENT",
  entityKinds: ["ORGANIZATION"],
  events: ORGANIZATION_EVENTS,
  eventRuleIds,
  accounts: [
    a("BANK", "5720", "Bancos", "ASSET", "DEBIT"),
    a("CASH", "5700", "Caja", "ASSET", "DEBIT"),
    a("CLIENTS_RECEIVABLE", "4300", "Clientes e inquilinos, pendiente de cobro", "ASSET", "DEBIT"),
    a("WITHHOLDING_SUFFERED", "4730", "Retenciones soportadas", "ASSET", "DEBIT"),
    a("PURCHASE_TAX", "4720", "IVA soportado", "ASSET", "DEBIT"),
    a("SUPPLIERS_PAYABLE", "4000", "Proveedores", "LIABILITY", "CREDIT"),
    a("THIRD_PARTY_FUNDS", "5550", "Fondos de terceros (propietarios)", "LIABILITY", "CREDIT"),
    a("DEPOSITS_HELD", "5600", "Fianzas y depósitos recibidos", "LIABILITY", "CREDIT"),
    a("SALES_TAX_PAYABLE", "4770", "IVA repercutido", "LIABILITY", "CREDIT"),
    a("WITHHOLDING_PAYABLE", "4751", "Retenciones practicadas", "LIABILITY", "CREDIT"),
    a("OPENING_EQUITY", "1200", "Saldo inicial de gestión", "EQUITY", "CREDIT"),
    a("FEES_REVENUE", "7050", "Honorarios y comisiones de administración", "REVENUE", "CREDIT"),
    a("RENT_REVENUE", "7520", "Arrendamientos de inmuebles propios", "REVENUE", "CREDIT"),
    a("OTHER_REVENUE", "7590", "Otros ingresos", "REVENUE", "CREDIT"),
    a("EXP_OPERATIONS", "6290", "Gastos de explotación", "EXPENSE", "DEBIT"),
    a("EXP_STAFF", "6400", "Personal", "EXPENSE", "DEBIT"),
    a("EXP_OTHER", "6780", "Otros gastos", "EXPENSE", "DEBIT"),
  ],
};

/** República Dominicana — organización administradora: libros de gestión (no oficiales). */
export const DO_ORG_GESTION: FrameworkData<OrganizationRole> = {
  framework: "DO-ORG-GESTION",
  country: "DO",
  version: "2026.1",
  validFrom: "2026-01-01",
  referenceIds: ["REF-DEC-021"],
  rulePrefix: "R-CORE-0",
  nature: "MANAGEMENT",
  entityKinds: ["ORGANIZATION"],
  events: ORGANIZATION_EVENTS,
  eventRuleIds,
  accounts: [
    a("BANK", "1101", "Bancos", "ASSET", "DEBIT"),
    a("CASH", "1102", "Caja", "ASSET", "DEBIT"),
    a("CLIENTS_RECEIVABLE", "1201", "Clientes e inquilinos, pendiente de cobro", "ASSET", "DEBIT"),
    a("WITHHOLDING_SUFFERED", "1301", "Retenciones de ISR soportadas", "ASSET", "DEBIT"),
    a("PURCHASE_TAX", "1302", "ITBIS pagado en compras", "ASSET", "DEBIT"),
    a("SUPPLIERS_PAYABLE", "2101", "Proveedores", "LIABILITY", "CREDIT"),
    a("THIRD_PARTY_FUNDS", "2104", "Fondos de terceros (propietarios)", "LIABILITY", "CREDIT"),
    a("DEPOSITS_HELD", "2105", "Depósitos recibidos en custodia", "LIABILITY", "CREDIT"),
    a("SALES_TAX_PAYABLE", "2106", "ITBIS facturado por pagar", "LIABILITY", "CREDIT"),
    a("WITHHOLDING_PAYABLE", "2103", "Retenciones por pagar", "LIABILITY", "CREDIT"),
    a("OPENING_EQUITY", "3101", "Saldo inicial de gestión", "EQUITY", "CREDIT"),
    a("FEES_REVENUE", "4101", "Honorarios y comisiones de administración", "REVENUE", "CREDIT"),
    a("RENT_REVENUE", "4102", "Alquileres de inmuebles propios", "REVENUE", "CREDIT"),
    a("OTHER_REVENUE", "4109", "Otros ingresos", "REVENUE", "CREDIT"),
    a("EXP_OPERATIONS", "5101", "Gastos de operación", "EXPENSE", "DEBIT"),
    a("EXP_STAFF", "5105", "Personal", "EXPENSE", "DEBIT"),
    a("EXP_OTHER", "5109", "Otros gastos", "EXPENSE", "DEBIT"),
  ],
};

export const ORGANIZATION_FRAMEWORKS: readonly FrameworkData<OrganizationRole>[] = [ES_ORG_GESTION, DO_ORG_GESTION];

/** Operación del registro 003, en lo que necesita la tabla (P7). Importe en céntimos con signo: + entra, − sale. */
export interface RegisteredOperation {
  readonly kind: OperationKind;
  readonly nature: OperationNature | null;
  readonly amount: bigint;
  readonly currency: string;
}

/** Desglose que aporta la aplicación desde su documento (ya calculado por fiscal-core). Céntimos, sin signo. */
export interface OperationBreakdown {
  readonly revenue?: "FEES" | "RENT" | "OTHER";
  readonly expense?: "OPERATIONS" | "STAFF" | "OTHER";
  readonly net?: bigint;
  readonly tax?: bigint;
  readonly withheld?: bigint;
  /** Cobro: banco, caja o, para el honorario descontado en la liquidación, los fondos del propietario (089 Q1). */
  readonly method?: "BANK" | "CASH" | "OWNER_FUNDS";
  /** Pago de impuestos por cuenta del propietario (089 Q2). */
  readonly onBehalfOf?: "OWNER";
  /** Retención del cliente: naturaleza de la factura sobre la que se practicó (089 Q3). */
  readonly withheldOn?: "OWN_INCOME" | "THIRD_PARTY_FUNDS";
  /** Pago a un proveedor, reconocido por su origen en la aplicación (089 plan §1). */
  readonly paysSupplier?: boolean;
}

export type OrganizationEventDecision =
  | { readonly type: string; readonly amounts: Readonly<Record<string, bigint>> }
  | { readonly review: "UNCLASSIFIED" | "UNMAPPED" | "UNSUPPORTED_SIGN" | "BREAKDOWN_REQUIRED" | "BREAKDOWN_MISMATCH" };

const CHARGE_KINDS = new Set<OperationKind>(["INVOICE", "RECEIPT", "FEE_ACCRUAL"]);
const REVENUE_KEY = { FEES: "fees", RENT: "rent", OTHER: "other" } as const;
const EXPENSE_KEY = { OPERATIONS: "operations", STAFF: "staff", OTHER: "other" } as const;

/**
 * R-CORE-023 (P7): tabla fija `kind` × `nature` → evento de la organización. Lo que no tiene correspondencia, o le falta
 * el desglose o no cuadra, va a revisión: nunca se inventa un asiento.
 */
export function organizationEventFor(op: RegisteredOperation, breakdown: OperationBreakdown = {}): OrganizationEventDecision {
  if (op.kind === "EXTERNAL") return { review: "UNMAPPED" };
  const incoming = op.amount > 0n;
  const abs = incoming ? op.amount : -op.amount;
  const cash = breakdown.method === "CASH";

  if (op.kind === "SUPPLIER_INVOICE") {
    if (incoming) return { review: "UNSUPPORTED_SIGN" };
    if (op.nature === "THIRD_PARTY_FUNDS") return { type: "OwnerExpenseCharged", amounts: { amount: abs } };
    const { expense, net, tax = 0n, withheld = 0n } = breakdown;
    if (!expense || net === undefined) return { review: "BREAKDOWN_REQUIRED" };
    const payable = net + tax - withheld;
    if (payable !== abs) return { review: "BREAKDOWN_MISMATCH" };
    return { type: "SupplierInvoiceReceived", amounts: { operations: 0n, staff: 0n, other: 0n, [EXPENSE_KEY[expense]]: net, tax, payable, withheld } };
  }
  if (op.kind === "PAYMENT" && breakdown.paysSupplier && (op.nature === null || op.nature === "THIRD_PARTY_FUNDS")) {
    if (incoming) return { review: "UNSUPPORTED_SIGN" };
    return { type: "SupplierPaid", amounts: { total: abs, bank: cash ? 0n : abs, cash: cash ? abs : 0n } };
  }
  if (op.nature === null) return { review: "UNCLASSIFIED" };

  if (op.kind === "WITHHOLDING") {
    if (!incoming) return { review: "UNSUPPORTED_SIGN" };
    if (op.nature !== "WITHHOLDING") return { review: "UNMAPPED" };
    if (!breakdown.withheldOn) return { review: "BREAKDOWN_REQUIRED" };
    return { type: breakdown.withheldOn === "OWN_INCOME" ? "WithholdingSuffered" : "OwnerWithholdingSuffered", amounts: { amount: abs } };
  }

  if (CHARGE_KINDS.has(op.kind)) {
    if (!incoming) return { review: "UNSUPPORTED_SIGN" };
    if (op.nature === "THIRD_PARTY_FUNDS") return { type: "ThirdPartyChargeIssued", amounts: { amount: abs } };
    if (op.nature !== "OWN_INCOME") return { review: "UNMAPPED" };
    const { revenue, net, tax = 0n, withheld = 0n } = breakdown;
    if (!revenue || net === undefined) return { review: "BREAKDOWN_REQUIRED" };
    const receivable = net + tax - withheld;
    if (receivable !== abs) return { review: "BREAKDOWN_MISMATCH" };
    return { type: "OwnInvoiceIssued", amounts: { receivable, withheld, fees: 0n, rent: 0n, other: 0n, [REVENUE_KEY[revenue]]: net, tax } };
  }

  if (op.kind === "COLLECTION") {
    if (!incoming) return { review: "UNSUPPORTED_SIGN" };
    if (op.nature !== "OWN_INCOME" && op.nature !== "THIRD_PARTY_FUNDS") return { review: "UNMAPPED" };
    if (breakdown.method === "OWNER_FUNDS") return op.nature === "OWN_INCOME" ? { type: "FeeOffsetFromOwnerFunds", amounts: { amount: abs } } : { review: "UNMAPPED" };
    return { type: "CollectionReceived", amounts: { bank: cash ? 0n : abs, cash: cash ? abs : 0n, total: abs } };
  }

  // PAYMENT
  if (incoming) return { review: "UNSUPPORTED_SIGN" };
  if (op.nature === "SETTLEMENT") return { type: "OwnerSettled", amounts: { total: abs, paid: abs, feeOffset: 0n } };
  if (op.nature === "TAX_PAYMENT") return { type: breakdown.onBehalfOf === "OWNER" ? "OwnerTaxPaid" : "TaxPaid", amounts: { amount: abs } };
  if (op.nature === "WITHHOLDING") return { type: "WithholdingPaid", amounts: { amount: abs } };
  return { review: "UNMAPPED" };
}
