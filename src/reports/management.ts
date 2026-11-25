import { OPENING_EVENT, OPENING_RECEIVABLE_EVENT, type Ledger } from "../core/ledger.js";
import type { Account, BookNature, Chart, CivilDate, Minor } from "../core/types.js";
import type { FrameworkData } from "../frameworks/mijex.js";

// Spec 006 · 006c: informes de los libros de GESTIÓN de comunidades y condominios. Cada informe dice su naturaleza
// (R-CORE-019) y su criterio: devengo (lo emitido y lo recibido, cobrado o no) o caja (solo lo que entra y sale de
// banco y caja), para no confundirlos (Q3). Importes exactos en unidades menores.

const inForce = (c: Chart, on: CivilDate): boolean => c.validFrom <= on && (c.validTo === undefined || on < c.validTo);

async function planOf(ledger: Ledger, entityId: string, on: CivilDate): Promise<{ readonly nature: BookNature; readonly accounts: readonly Account[] }> {
  const entity = await ledger.entity(entityId);
  const chart = (await ledger.charts(entity.framework)).find((c) => c.status === "APPROVED" && inForce(c, on));
  return { nature: chart?.nature ?? "OFFICIAL", accounts: chart?.accounts ?? [] };
}

function previousDay(date: CivilDate): CivilDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export interface BudgetReportRow {
  readonly account: string;
  readonly name: string;
  readonly type: "REVENUE" | "EXPENSE";
  readonly budget: Minor;
  readonly actual: Minor;
  /** Real − presupuesto. */
  readonly deviation: Minor;
}

export interface BudgetReport {
  readonly nature: BookNature;
  readonly basis: "ACCRUAL";
  readonly fiscalYear: number;
  readonly budgetVersion?: number | undefined;
  readonly rows: readonly BudgetReportRow[];
  readonly totals: { readonly revenueBudget: Minor; readonly revenueActual: Minor; readonly expenseBudget: Minor; readonly expenseActual: Minor; readonly resultBudget: Minor; readonly resultActual: Minor };
}

/** R-ES-301 (LPH art. 14 b): ingresos y gastos devengados del ejercicio frente al presupuesto ordinario aprobado. */
export async function budgetReport(ledger: Ledger, entityId: string, { fiscalYear }: { readonly fiscalYear: number }): Promise<BudgetReport> {
  const from = `${String(fiscalYear)}-01-01`;
  const to = `${String(fiscalYear)}-12-31`;
  const [{ nature, accounts }, budget, pl] = await Promise.all([planOf(ledger, entityId, to), ledger.budget(entityId, fiscalYear, "ORDINARY"), ledger.incomeStatement(entityId, { from, to })]);
  const actual = new Map<string, Minor>();
  for (const l of [...pl.revenue, ...pl.costOfSales, ...pl.operatingExpenses]) actual.set(l.account, l.amount);
  const planned = new Map((budget?.lines ?? []).map((l) => [l.account, l.amount]));
  const byCode = new Map(accounts.map((a) => [a.code, a]));
  const rows = [...new Set([...planned.keys(), ...actual.keys()])]
    .flatMap((code): BudgetReportRow[] => {
      const account = byCode.get(code);
      if (account?.type !== "REVENUE" && account?.type !== "EXPENSE") return [];
      const b = planned.get(code) ?? 0n;
      const a = actual.get(code) ?? 0n;
      return [{ account: code, name: account.name, type: account.type, budget: b, actual: a, deviation: a - b }];
    })
    .sort((x, y) => x.account.localeCompare(y.account));
  const sum = (type: BudgetReportRow["type"], k: "budget" | "actual") => rows.filter((r) => r.type === type).reduce((s, r) => s + r[k], 0n);
  const totals = { revenueBudget: sum("REVENUE", "budget"), revenueActual: sum("REVENUE", "actual"), expenseBudget: sum("EXPENSE", "budget"), expenseActual: sum("EXPENSE", "actual") };
  return {
    nature, basis: "ACCRUAL", fiscalYear, ...(budget ? { budgetVersion: budget.version } : {}), rows,
    totals: { ...totals, resultBudget: totals.revenueBudget - totals.expenseBudget, resultActual: totals.revenueActual - totals.expenseActual },
  };
}

export interface CashReport {
  readonly nature: BookNature;
  readonly basis: "CASH";
  readonly from: CivilDate;
  readonly to: CivilDate;
  readonly opening: Minor;
  readonly movements: readonly { readonly eventType: string; readonly inflow: Minor; readonly outflow: Minor }[];
  readonly closing: Minor;
}

const PAGE = 500;

/** Informe de caja: saldos de las cuentas del grupo CASH y sus entradas y salidas por tipo de hecho en [from, to]. */
export async function cashReport(ledger: Ledger, entityId: string, { from, to }: { readonly from: CivilDate; readonly to: CivilDate }): Promise<CashReport> {
  const { nature, accounts } = await planOf(ledger, entityId, to);
  const cash = new Set(accounts.filter((a) => a.group === "CASH").map((a) => a.code));
  const balance = async (at: CivilDate): Promise<Minor> => (await ledger.trialBalance(entityId, { to: at })).rows.filter((r) => cash.has(r.account)).reduce((s, r) => s + r.balance, 0n);
  const flows = new Map<string, { inflow: Minor; outflow: Minor }>();
  // La apertura de los libros es saldo inicial, no una entrada del periodo (R-CORE-020).
  let openingInRange = 0n;
  const total = await ledger.countEntries(entityId, { from, to });
  for (let offset = 0; offset < total; offset += PAGE) {
    for (const e of await ledger.entries(entityId, { from, to, limit: PAGE, offset })) {
      const delta = e.lines.filter((l) => cash.has(l.account)).reduce((s, l) => s + l.debit - l.credit, 0n);
      if (delta === 0n) continue;
      if (e.eventType === OPENING_EVENT || e.eventType === OPENING_RECEIVABLE_EVENT) {
        openingInRange += delta;
        continue;
      }
      const f = flows.get(e.eventType) ?? { inflow: 0n, outflow: 0n };
      flows.set(e.eventType, delta > 0n ? { ...f, inflow: f.inflow + delta } : { ...f, outflow: f.outflow - delta });
    }
  }
  const [opening, closing] = await Promise.all([balance(previousDay(from)), balance(to)]);
  const movements = [...flows.entries()].map(([eventType, f]) => ({ eventType, ...f })).sort((a, b) => a.eventType.localeCompare(b.eventType));
  return { nature, basis: "CASH", from, to, opening: opening + openingInRange, movements, closing };
}

export type ReserveFundStatus =
  | { readonly status: "NOT_APPLICABLE" }
  | { readonly status: "NO_BUDGET"; readonly balance: Minor; readonly ruleId: string; readonly referenceIds: readonly string[] }
  | {
      readonly status: "OK" | "BELOW_MINIMUM";
      readonly balance: Minor;
      /** Mínimo en céntimos: el menor importe que alcanza el porcentaje exacto (redondeo hacia arriba). */
      readonly minimum: Minor;
      /** Gastos del último presupuesto ordinario aprobado. */
      readonly budgetTotal: Minor;
      readonly budget: { readonly fiscalYear: number; readonly version: number };
      readonly ruleId: string;
      readonly referenceIds: readonly string[];
    };

/**
 * R-ES-302 (LPH art. 9.1.f): el fondo de reserva no puede ser inferior al porcentaje del marco sobre el último
 * presupuesto ordinario (sus gastos). Solo avisa: nunca bloquea cobros ni pagos. Sin dato en el marco, no aplica.
 */
export async function reserveFundStatus<R extends string>(ledger: Ledger, fw: FrameworkData<R>, entityId: string, { at }: { readonly at: CivilDate }): Promise<ReserveFundStatus> {
  const rule = fw.reserveFundMinimum;
  if (!rule) return { status: "NOT_APPLICABLE" };
  const { accounts } = await planOf(ledger, entityId, at);
  const fund = new Set(accounts.filter((a) => a.group === "RESERVE_FUND").map((a) => a.code));
  const expense = new Set(accounts.filter((a) => a.type === "EXPENSE").map((a) => a.code));
  const balance = (await ledger.trialBalance(entityId, { to: at })).rows.filter((r) => fund.has(r.account)).reduce((s, r) => s + r.balance, 0n);
  const year = Number(at.slice(0, 4));
  let budget = undefined;
  for (const y of [year, year - 1]) {
    const b = await ledger.budget(entityId, y, "ORDINARY");
    if (b && b.approvedOn <= at) {
      budget = b;
      break;
    }
  }
  if (!budget) return { status: "NO_BUDGET", balance, ruleId: rule.ruleId, referenceIds: rule.referenceIds };
  const budgetTotal = budget.lines.filter((l) => expense.has(l.account)).reduce((s, l) => s + l.amount, 0n);
  const bp = BigInt(rule.basisPoints);
  const minimum = (budgetTotal * bp + 9_999n) / 10_000n;
  return {
    status: balance >= minimum ? "OK" : "BELOW_MINIMUM", balance, minimum, budgetTotal,
    budget: { fiscalYear: budget.fiscalYear, version: budget.version }, ruleId: rule.ruleId, referenceIds: rule.referenceIds,
  };
}
