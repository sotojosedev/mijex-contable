import type { Account, Side } from "../core/types.js";
import type { EventDefinition, EventLine } from "./events.js";
import type { FrameworkAccount, FrameworkData } from "./mijex.js";

// Spec 006 · 006b (plan §3.3, aprobado por el dueño el 2026-11-25, P1): marcos de GESTIÓN, no oficiales, para
// comunidades de propietarios (ES) y condominios (RD). Datos, no lógica: cuentas por rol y eventos con devengo
// (pendientes de cobro y de pago, Q3). La comunidad no está sujeta al PGC: la numeración española es solo por
// familiaridad y el PGC no se cita como fuente. RD no declara fuente legal (Q4; régimen en la spec 007).

export type CommunityRole =
  | "BANK"
  | "CASH"
  | "OWNERS_RECEIVABLE"
  | "OWNER_ADVANCES"
  | "SUPPLIERS_PAYABLE"
  | "WITHHOLDING_PAYABLE"
  | "RESERVE_FUND"
  | "OPENING_EQUITY"
  | "FEES_REVENUE"
  | "LEVY_REVENUE"
  | "OTHER_REVENUE"
  | "RESERVE_APPLIED"
  | "EXP_MAINTENANCE"
  | "EXP_UTILITIES"
  | "EXP_INSURANCE"
  | "EXP_ADMINISTRATION"
  | "EXP_STAFF"
  | "EXP_OTHER"
  // Spec 007 (decisión 4 del dueño; respuestas del 2026-12-13): fondos de terceros y otros ingresos por tipo.
  | "THIRD_PARTY_FUNDS"
  | "TAX_PAYABLE"
  | "LATE_CHARGE_REVENUE"
  | "COMMON_AREA_REVENUE"
  | "SERVICE_REVENUE"
  | "SALES_REVENUE";

const line = (side: Side) => (role: CommunityRole, amount: string): EventLine<CommunityRole> => ({ side, role, amount });
const D = line("DEBIT");
const C = line("CREDIT");

/**
 * Eventos de la comunidad o el condominio. Una retención practicada por la comunidad llega como importe dado por la
 * aplicación (calculado por fiscal-core): aquí solo se registra (AGENTS.md §7).
 */
export const COMMUNITY_EVENTS_2026_1: readonly EventDefinition<CommunityRole>[] = [
  { type: "OpeningBalance", description: "Saldos iniciales aprobados por la junta o asamblea (R-CORE-020)", lines: [D("BANK", "bank"), D("CASH", "cash"), D("OWNERS_RECEIVABLE", "receivable"), C("SUPPLIERS_PAYABLE", "payable"), C("OWNER_ADVANCES", "advances"), C("WITHHOLDING_PAYABLE", "withheld"), C("RESERVE_FUND", "reserve"), C("OPENING_EQUITY", "equity")] },
  { type: "FeeAccrued", description: "Cuota ordinaria emitida al propietario: parte ordinaria y parte del fondo de reserva", lines: [D("OWNERS_RECEIVABLE", "total"), C("FEES_REVENUE", "ordinary"), C("RESERVE_FUND", "reserve")] },
  { type: "LevyAccrued", description: "Derrama o cuota extraordinaria emitida al propietario", lines: [D("OWNERS_RECEIVABLE", "total"), C("LEVY_REVENUE", "total")] },
  { type: "OwnerPaymentReceived", description: "Cobro al propietario (banco o caja); el exceso queda como anticipo", lines: [D("BANK", "bank"), D("CASH", "cash"), C("OWNERS_RECEIVABLE", "applied"), C("OWNER_ADVANCES", "excess")] },
  { type: "OwnerAdvanceApplied", description: "Anticipo del propietario aplicado a una cuota pendiente", lines: [D("OWNER_ADVANCES", "amount"), C("OWNERS_RECEIVABLE", "amount")] },
  { type: "ExpenseAccrued", description: "Gasto de la comunidad por partida, pendiente de pago (con la retención dada, si la hay)", lines: [D("EXP_MAINTENANCE", "maintenance"), D("EXP_UTILITIES", "utilities"), D("EXP_INSURANCE", "insurance"), D("EXP_ADMINISTRATION", "administration"), D("EXP_STAFF", "staff"), D("EXP_OTHER", "other"), C("SUPPLIERS_PAYABLE", "net"), C("WITHHOLDING_PAYABLE", "withheld")] },
  { type: "SupplierPaid", description: "Pago a un proveedor (banco o caja)", lines: [D("SUPPLIERS_PAYABLE", "total"), C("BANK", "bank"), C("CASH", "cash")] },
  { type: "WithholdingPaid", description: "Ingreso de las retenciones practicadas", lines: [D("WITHHOLDING_PAYABLE", "amount"), C("BANK", "amount")] },
  { type: "ReserveFundApplied", description: "Aplicación del fondo de reserva a las obras que cubre", lines: [D("RESERVE_FUND", "amount"), C("RESERVE_APPLIED", "amount")] },
  { type: "OtherIncome", description: "Otros ingresos cobrados (p. ej. intereses o alquiler de zonas comunes)", lines: [D("BANK", "amount"), C("OTHER_REVENUE", "amount")] },
  // Property 081: lo pendiente de cobro al inicio, por deudor (solo en `booksFrom`, con contraparte; R-CORE-020).
  { type: "OpeningReceivable", description: "Pendiente de cobro de un deudor en la apertura", lines: [D("OWNERS_RECEIVABLE", "amount"), C("OPENING_EQUITY", "amount")] },
  // Property 081 (Q7): devolución del saldo a favor de un deudor desde el banco (no es gasto).
  { type: "OwnerAdvanceRefunded", description: "Saldo a favor devuelto al propietario o inquilino", lines: [D("OWNER_ADVANCES", "amount"), C("BANK", "amount")] },
];

/**
 * Spec 007 (versión 2026.2): fondos de terceros (pasivo, nunca ingreso; R-CORE-022) y otros ingresos por tipo. El
 * impuesto de cada ingreso llega dado por la aplicación (fiscal-core); sin regla verificada es 0 y la operación va a
 * revisión en la aplicación (AGENTS.md §7). Las cuotas siguen siendo cargos con recibo (R-DO-208 en RD).
 */
const income = (type: string, description: string, role: CommunityRole): EventDefinition<CommunityRole> => ({
  type, description, lines: [D("BANK", "bank"), D("CASH", "cash"), C(role, "net"), C("TAX_PAYABLE", "tax")],
});
export const COMMUNITY_EVENTS: readonly EventDefinition<CommunityRole>[] = [
  ...COMMUNITY_EVENTS_2026_1,
  { type: "ThirdPartyFundsReceived", description: "Dinero recibido por cuenta de un tercero (no es ingreso del condominio)", lines: [D("BANK", "bank"), D("CASH", "cash"), C("THIRD_PARTY_FUNDS", "total")] },
  { type: "ThirdPartyFundsPaid", description: "Entrega al tercero del dinero recibido por su cuenta", lines: [D("THIRD_PARTY_FUNDS", "total"), C("BANK", "bank"), C("CASH", "cash")] },
  income("LateChargeIncome", "Recargo por mora cobrado (con el impuesto dado, si lo hay)", "LATE_CHARGE_REVENUE"),
  income("CommonAreaRentIncome", "Alquiler de zonas comunes cobrado (con el impuesto dado, si lo hay)", "COMMON_AREA_REVENUE"),
  income("ServiceIncome", "Servicio prestado por el condominio, cobrado (con el impuesto dado, si lo hay)", "SERVICE_REVENUE"),
  income("SaleIncome", "Venta del condominio, cobrada (con el impuesto dado, si lo hay)", "SALES_REVENUE"),
  { type: "TaxPaid", description: "Ingreso de los impuestos repercutidos", lines: [D("TAX_PAYABLE", "amount"), C("BANK", "amount")] },
];

const GROUP: Partial<Record<CommunityRole, Account["group"]>> = { BANK: "CASH", CASH: "CASH", RESERVE_FUND: "RESERVE_FUND" };
const a = (role: CommunityRole, code: string, name: string, type: Account["type"], normalSide: Account["normalSide"]): FrameworkAccount<CommunityRole> => {
  const group = GROUP[role];
  return { role, code, name, type, normalSide, ...(group ? { group } : {}) };
};

const THIRD_PARTY = new Set(["ThirdPartyFundsReceived", "ThirdPartyFundsPaid"]);
const ruleOf = (type: string, rule: string): string => (type === "OpeningBalance" || type === "OpeningReceivable" ? "R-CORE-020" : THIRD_PARTY.has(type) ? "R-CORE-022" : rule);
const ruleIdsFor = (events: readonly EventDefinition<CommunityRole>[], rule: string): Readonly<Record<string, string>> => Object.fromEntries(events.map((e) => [e.type, ruleOf(e.type, rule)]));
const ruleIds = (rule: string) => ruleIdsFor(COMMUNITY_EVENTS, rule);
const ruleIds2026_1 = (rule: string) => ruleIdsFor(COMMUNITY_EVENTS_2026_1, rule);

/** España — comunidad de propietarios (Ley 49/1960, LPH): libros de gestión. Versión 2026.1 (congelada). */
export const ES_LPH_GESTION_2026_1: FrameworkData<CommunityRole> = {
  framework: "ES-LPH-GESTION",
  country: "ES",
  version: "2026.1",
  validFrom: "2026-01-01",
  referenceIds: ["REF-ES-014", "REF-DEC-017"],
  rulePrefix: "R-ES-3",
  nature: "MANAGEMENT",
  entityKinds: ["COMMUNITY"],
  events: COMMUNITY_EVENTS_2026_1,
  eventRuleIds: ruleIds2026_1("R-ES-301"),
  reserveFundMinimum: { basisPoints: 1000, ruleId: "R-ES-302", referenceIds: ["REF-ES-014"] },
  accounts: [
    a("BANK", "5720", "Bancos (cuenta de la comunidad)", "ASSET", "DEBIT"),
    a("CASH", "5700", "Caja", "ASSET", "DEBIT"),
    a("OWNERS_RECEIVABLE", "4300", "Propietarios, cuotas pendientes", "ASSET", "DEBIT"),
    a("OWNER_ADVANCES", "4380", "Anticipos de propietarios", "LIABILITY", "CREDIT"),
    a("SUPPLIERS_PAYABLE", "4000", "Proveedores", "LIABILITY", "CREDIT"),
    a("WITHHOLDING_PAYABLE", "4751", "Retenciones practicadas (IRPF)", "LIABILITY", "CREDIT"),
    a("RESERVE_FUND", "1130", "Fondo de reserva (LPH art. 9.1.f)", "EQUITY", "CREDIT"),
    a("OPENING_EQUITY", "1200", "Remanente de la comunidad", "EQUITY", "CREDIT"),
    a("FEES_REVENUE", "7051", "Cuotas ordinarias", "REVENUE", "CREDIT"),
    a("LEVY_REVENUE", "7052", "Derramas", "REVENUE", "CREDIT"),
    a("OTHER_REVENUE", "7590", "Otros ingresos", "REVENUE", "CREDIT"),
    a("RESERVE_APPLIED", "7950", "Aplicación del fondo de reserva", "REVENUE", "CREDIT"),
    a("EXP_MAINTENANCE", "6220", "Reparaciones y conservación", "EXPENSE", "DEBIT"),
    a("EXP_UTILITIES", "6280", "Suministros", "EXPENSE", "DEBIT"),
    a("EXP_INSURANCE", "6250", "Seguros", "EXPENSE", "DEBIT"),
    a("EXP_ADMINISTRATION", "6230", "Administración", "EXPENSE", "DEBIT"),
    a("EXP_STAFF", "6400", "Personal (portería, limpieza)", "EXPENSE", "DEBIT"),
    a("EXP_OTHER", "6290", "Otros gastos", "EXPENSE", "DEBIT"),
  ],
};

/** España — versión 2026.2 (spec 007): fondos de terceros y otros ingresos por tipo. */
export const ES_LPH_GESTION: FrameworkData<CommunityRole> = {
  ...ES_LPH_GESTION_2026_1,
  version: "2026.2",
  validFrom: "2026-12-01",
  referenceIds: ["REF-ES-014", "REF-DEC-017", "REF-DEC-022"],
  events: COMMUNITY_EVENTS,
  eventRuleIds: ruleIds("R-ES-301"),
  accounts: [
    ...ES_LPH_GESTION_2026_1.accounts,
    a("THIRD_PARTY_FUNDS", "5550", "Fondos recibidos por cuenta de terceros", "LIABILITY", "CREDIT"),
    a("TAX_PAYABLE", "4770", "Impuestos repercutidos por pagar", "LIABILITY", "CREDIT"),
    a("LATE_CHARGE_REVENUE", "7591", "Recargos por mora", "REVENUE", "CREDIT"),
    a("COMMON_AREA_REVENUE", "7520", "Alquiler de zonas comunes", "REVENUE", "CREDIT"),
    a("SERVICE_REVENUE", "7053", "Servicios prestados", "REVENUE", "CREDIT"),
    a("SALES_REVENUE", "7000", "Ventas", "REVENUE", "CREDIT"),
  ],
};

/** República Dominicana — condominio: libros de gestión, sin declarar cumplimiento legal (Q4; spec 007). 2026.1. */
export const DO_CONDOMINIO_GESTION_2026_1: FrameworkData<CommunityRole> = {
  framework: "DO-CONDOMINIO-GESTION",
  country: "DO",
  version: "2026.1",
  validFrom: "2026-01-01",
  referenceIds: ["REF-DEC-017"],
  rulePrefix: "R-DO-3",
  nature: "MANAGEMENT",
  entityKinds: ["COMMUNITY"],
  events: COMMUNITY_EVENTS_2026_1,
  eventRuleIds: ruleIds2026_1("R-CORE-019"),
  accounts: [
    a("BANK", "1101", "Bancos (cuenta del condominio)", "ASSET", "DEBIT"),
    a("CASH", "1102", "Caja", "ASSET", "DEBIT"),
    a("OWNERS_RECEIVABLE", "1201", "Condóminos, cuotas pendientes", "ASSET", "DEBIT"),
    a("OWNER_ADVANCES", "2102", "Anticipos de condóminos", "LIABILITY", "CREDIT"),
    a("SUPPLIERS_PAYABLE", "2101", "Proveedores", "LIABILITY", "CREDIT"),
    a("WITHHOLDING_PAYABLE", "2103", "Retenciones por pagar", "LIABILITY", "CREDIT"),
    a("RESERVE_FUND", "3102", "Fondo de reserva", "EQUITY", "CREDIT"),
    a("OPENING_EQUITY", "3101", "Patrimonio del condominio", "EQUITY", "CREDIT"),
    a("FEES_REVENUE", "4101", "Cuotas ordinarias", "REVENUE", "CREDIT"),
    a("LEVY_REVENUE", "4102", "Cuotas extraordinarias", "REVENUE", "CREDIT"),
    a("OTHER_REVENUE", "4109", "Otros ingresos", "REVENUE", "CREDIT"),
    a("RESERVE_APPLIED", "4110", "Aplicación del fondo de reserva", "REVENUE", "CREDIT"),
    a("EXP_MAINTENANCE", "5101", "Mantenimiento y reparaciones", "EXPENSE", "DEBIT"),
    a("EXP_UTILITIES", "5102", "Servicios (agua, luz)", "EXPENSE", "DEBIT"),
    a("EXP_INSURANCE", "5103", "Seguros", "EXPENSE", "DEBIT"),
    a("EXP_ADMINISTRATION", "5104", "Administración", "EXPENSE", "DEBIT"),
    a("EXP_STAFF", "5105", "Personal", "EXPENSE", "DEBIT"),
    a("EXP_OTHER", "5109", "Otros gastos", "EXPENSE", "DEBIT"),
  ],
};

/** República Dominicana — versión 2026.2 (spec 007, decisión 4 del dueño): fondos de terceros y otros ingresos por tipo. */
export const DO_CONDOMINIO_GESTION: FrameworkData<CommunityRole> = {
  ...DO_CONDOMINIO_GESTION_2026_1,
  version: "2026.2",
  validFrom: "2026-12-01",
  referenceIds: ["REF-DEC-017", "REF-DEC-022"],
  events: COMMUNITY_EVENTS,
  eventRuleIds: ruleIds("R-CORE-019"),
  accounts: [
    ...DO_CONDOMINIO_GESTION_2026_1.accounts,
    a("THIRD_PARTY_FUNDS", "2104", "Fondos de terceros", "LIABILITY", "CREDIT"),
    a("TAX_PAYABLE", "2105", "Impuestos por pagar", "LIABILITY", "CREDIT"),
    a("LATE_CHARGE_REVENUE", "4103", "Recargos por mora", "REVENUE", "CREDIT"),
    a("COMMON_AREA_REVENUE", "4104", "Alquiler de zonas comunes", "REVENUE", "CREDIT"),
    a("SERVICE_REVENUE", "4105", "Servicios prestados", "REVENUE", "CREDIT"),
    a("SALES_REVENUE", "4106", "Ventas", "REVENUE", "CREDIT"),
  ],
};

/** Versiones vigentes (las de hoy). */
export const COMMUNITY_FRAMEWORKS: readonly FrameworkData<CommunityRole>[] = [ES_LPH_GESTION, DO_CONDOMINIO_GESTION];

/**
 * Historial de cada marco, en orden: la aplicación instala todas las versiones (`ensureFrameworkHistory`) para que los
 * libros que empiezan antes de la última sigan teniendo reglas en vigor.
 */
export const COMMUNITY_FRAMEWORK_HISTORY: { readonly "ES-LPH-GESTION": readonly FrameworkData<CommunityRole>[]; readonly "DO-CONDOMINIO-GESTION": readonly FrameworkData<CommunityRole>[] } = {
  "ES-LPH-GESTION": [ES_LPH_GESTION_2026_1, ES_LPH_GESTION],
  "DO-CONDOMINIO-GESTION": [DO_CONDOMINIO_GESTION_2026_1, DO_CONDOMINIO_GESTION],
};

/** Historial del marco por su nombre (vacío si no es de comunidad). */
export const communityFrameworkHistory = (framework: string): readonly FrameworkData<CommunityRole>[] =>
  framework === "ES-LPH-GESTION" || framework === "DO-CONDOMINIO-GESTION" ? COMMUNITY_FRAMEWORK_HISTORY[framework] : [];
