/**
 * Inventory maths shared by the app, reports and tests.
 *
 * - Quantities are kept in the item's PRIMARY unit. A secondary unit converts with
 *   `conversionRate` = how many secondary units make 1 primary unit (1 BAG = 50 KGS -> 50).
 * - Money is in paise (integers). Rates are "per unit typed by the user".
 * - Cost of goods sold uses the moving weighted-average cost: opening stock is valued at the
 *   item's purchase price, every stock-in adds its actual price, every stock-out is costed at
 *   the average at that moment.
 * - When prices include tax and the item has GST/cess, profit and stock value are reported on
 *   the taxable value (GST is collected for the government, not earned).
 */

export type MovementKind =
  'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT' | 'INVOICE_SALE' | 'INVOICE_RETURN';

export interface LedgerItem {
  openingStock: number;
  openingStockDate?: string | null; // YYYY-MM-DD
  purchasePriceMinor: number;
  sellingPriceMinor: number;
  createdAt: string;
  conversionRate?: number | null;
  secondaryUnit?: string | null;
  taxIncluded?: boolean;
  /** GST + cess percent; 0 when exempt / not set. */
  taxPercent?: number;
}

export interface LedgerMovement {
  id: string;
  movementType: MovementKind | string;
  quantityChange: number; // signed, primary units
  quantity?: number | null; // as typed
  unit?: string | null;
  rateMinor?: number | null; // per typed unit
  occurredAt: string;
  createdAt?: string | null;
  reason?: string | null;
}

export interface LedgerRow {
  movement: LedgerMovement;
  direction: 'IN' | 'OUT';
  quantityPrimary: number; // always positive
  balanceAfter: number;
  /** Purchase (IN) or sale (OUT) amount, tax-inclusive as entered. */
  amountMinor: number;
  /** OUT only: cost of goods sold at moving average (tax-inclusive basis). */
  costMinor: number;
  /** OUT only: amountMinor - costMinor. */
  profitMinor: number;
}

export interface ItemLedger {
  rows: LedgerRow[]; // oldest first
  currentStock: number;
  /** Average cost per primary unit, paise (tax-inclusive basis). */
  averageCostMinor: number;
  /** currentStock x average cost, excluding tax when prices include tax. */
  stockValueMinor: number;
}

const QTY_DP = 1e6;

/** Rounds away float noise (0.1 + 0.2) to 6 decimals. */
export function roundQty(value: number): number {
  return Math.round(value * QTY_DP) / QTY_DP;
}

/** Typed quantity -> primary units. */
export function toPrimaryQuantity(
  quantity: number,
  unit: string | null | undefined,
  item: Pick<LedgerItem, 'secondaryUnit' | 'conversionRate'>
): number {
  if (unit && item.secondaryUnit && unit === item.secondaryUnit && item.conversionRate) {
    return roundQty(quantity / item.conversionRate);
  }
  return roundQty(quantity);
}

/** Primary-unit price -> price per secondary unit (1500 per BAG, 50 KGS per BAG -> 30 per KG). */
export function pricePerUnit(
  primaryPriceMinor: number,
  unit: string | null | undefined,
  item: Pick<LedgerItem, 'secondaryUnit' | 'conversionRate'>
): number {
  if (unit && item.secondaryUnit && unit === item.secondaryUnit && item.conversionRate) {
    return Math.round(primaryPriceMinor / item.conversionRate);
  }
  return primaryPriceMinor;
}

/** Factor that strips tax from a tax-inclusive amount (1 when no tax applies). */
export function taxExclusionFactor(item: Pick<LedgerItem, 'taxIncluded' | 'taxPercent'>): number {
  const pct = item.taxPercent ?? 0;
  return item.taxIncluded && pct > 0 ? 1 / (1 + pct / 100) : 1;
}

function isInward(m: LedgerMovement): boolean {
  if (m.movementType === 'ADJUSTMENT') return m.quantityChange > 0;
  return m.movementType === 'STOCK_IN' || m.movementType === 'INVOICE_RETURN';
}

/** Oldest first; ties broken by creation time, then id for stability. */
export function sortMovements<T extends LedgerMovement>(movements: T[]): T[] {
  return [...movements].sort(
    (a, b) =>
      a.occurredAt.localeCompare(b.occurredAt) ||
      (a.createdAt ?? '').localeCompare(b.createdAt ?? '') ||
      a.id.localeCompare(b.id)
  );
}

/** Replays all movements to get running balances, costs and profit per sale. */
export function computeItemLedger(item: LedgerItem, movements: LedgerMovement[]): ItemLedger {
  let qty = roundQty(item.openingStock || 0);
  let totalCost = qty > 0 ? qty * item.purchasePriceMinor : 0;
  let lastAvg = item.purchasePriceMinor;
  const rows: LedgerRow[] = [];

  for (const m of sortMovements(movements)) {
    const q = roundQty(Math.abs(m.quantityChange));
    const typed = m.quantity ?? q;
    const rate = m.rateMinor ?? 0;
    const amount = Math.round(rate * typed);
    if (isInward(m)) {
      // An adjustment with no price enters at the current average cost.
      const cost = m.rateMinor == null ? q * lastAvg : amount;
      if (qty <= 0) {
        totalCost = Math.max(0, qty + q) * (q > 0 ? cost / q : lastAvg);
      } else {
        totalCost += cost;
      }
      qty = roundQty(qty + q);
      if (qty > 0) lastAvg = totalCost / qty;
      rows.push({
        movement: m,
        direction: 'IN',
        quantityPrimary: q,
        balanceAfter: qty,
        amountMinor: Math.round(cost),
        costMinor: 0,
        profitMinor: 0,
      });
    } else {
      const avg = qty > 0 ? totalCost / qty : lastAvg;
      const cost = Math.round(avg * q);
      totalCost = Math.max(0, totalCost - avg * q);
      qty = roundQty(qty - q);
      if (qty <= 0) totalCost = 0;
      lastAvg = avg;
      const isSale = m.movementType !== 'ADJUSTMENT';
      rows.push({
        movement: m,
        direction: 'OUT',
        quantityPrimary: q,
        balanceAfter: qty,
        amountMinor: isSale ? amount : 0,
        costMinor: isSale ? cost : 0,
        profitMinor: isSale ? amount - cost : 0,
      });
    }
  }

  const averageCostMinor = Math.round(qty > 0 ? totalCost / qty : lastAvg);
  const stockValueMinor = qty > 0 ? Math.round(totalCost * taxExclusionFactor(item)) : 0;
  return { rows, currentStock: qty, averageCostMinor, stockValueMinor };
}

export interface ProfitSummary {
  unitsSold: number;
  totalSaleMinor: number;
  totalPurchaseMinor: number;
  profitMinor: number;
  /** True when amounts had tax removed. */
  excludesTax: boolean;
}

/**
 * Profit for sales whose date falls in [from, to) (ISO strings; either may be null = open).
 * Profit = sale value - purchase cost of the units sold, both on taxable value.
 */
export function summarizeProfit(
  item: LedgerItem,
  ledger: ItemLedger,
  from: string | null,
  to: string | null
): ProfitSummary {
  let units = 0;
  let sale = 0;
  let cost = 0;
  for (const row of ledger.rows) {
    if (row.direction !== 'OUT' || row.movement.movementType === 'ADJUSTMENT') continue;
    const at = row.movement.occurredAt;
    if ((from && at < from) || (to && at >= to)) continue;
    units += row.quantityPrimary;
    sale += row.amountMinor;
    cost += row.costMinor;
  }
  const factor = taxExclusionFactor(item);
  const totalSaleMinor = Math.round(sale * factor);
  const totalPurchaseMinor = Math.round(cost * factor);
  return {
    unitsSold: roundQty(units),
    totalSaleMinor,
    totalPurchaseMinor,
    profitMinor: totalSaleMinor - totalPurchaseMinor,
    excludesTax: factor !== 1,
  };
}

/** Low stock only when an alert level is set (> 0 or explicitly 0) and stock is at/below it. */
export function isLowStock(currentStock: number, threshold: number | null | undefined): boolean {
  if (threshold === null || threshold === undefined) return false;
  return roundQty(currentStock) <= threshold;
}

/** "104.4", "1,20,000", "0.125" — Indian grouping, up to 3 decimals, no trailing zeros. */
export function formatQuantity(value: number): string {
  return roundQty(value).toLocaleString('en-IN', { maximumFractionDigits: 3 });
}

/* ------------------------------------------------------------- periods */

export type ProfitPeriod = 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH';

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

/** Local-time range [from, to) for a preset period. Weeks start on Monday. */
export function periodRange(period: ProfitPeriod, now = new Date()): { from: Date; to: Date } {
  const today = startOfDay(now);
  switch (period) {
    case 'TODAY':
      return { from: today, to: addDays(today, 1) };
    case 'YESTERDAY':
      return { from: addDays(today, -1), to: today };
    case 'THIS_WEEK': {
      const sinceMonday = (today.getDay() + 6) % 7;
      return { from: addDays(today, -sinceMonday), to: addDays(today, 1) };
    }
    case 'THIS_MONTH':
      return { from: new Date(today.getFullYear(), today.getMonth(), 1), to: addDays(today, 1) };
  }
}

/** Range for inclusive local dates "YYYY-MM-DD" .. "YYYY-MM-DD". */
export function customRange(fromDate: string, toDate: string): { from: Date; to: Date } {
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const [ty, tm, td] = toDate.split('-').map(Number);
  return { from: new Date(fy!, fm! - 1, fd!), to: new Date(ty!, tm! - 1, td! + 1) };
}

export const PERIOD_LABELS: Record<ProfitPeriod, string> = {
  TODAY: 'Today',
  YESTERDAY: 'Yesterday',
  THIS_WEEK: 'This week',
  THIS_MONTH: 'This month',
};

/**
 * Largest quantity (primary units) that can go out at `atIso` without the running balance
 * dropping below zero at that moment or at any later movement.
 */
export function maxStockOutAt(
  item: LedgerItem,
  movements: LedgerMovement[],
  atIso: string
): number {
  const ledger = computeItemLedger(item, movements);
  let before = roundQty(item.openingStock || 0);
  let minAfter = Number.POSITIVE_INFINITY;
  for (const row of ledger.rows) {
    if (row.movement.occurredAt <= atIso) before = row.balanceAfter;
    else minAfter = Math.min(minAfter, row.balanceAfter);
  }
  return Math.max(0, roundQty(Math.min(before, minAfter)));
}

/** ISO timestamp for a picked local date: today -> now; past day -> that day at the current time. */
export function occurredAtFor(date: string, now = new Date()): string {
  const [y, m, d] = date.split('-').map(Number);
  const at = new Date(y!, m! - 1, d!, now.getHours(), now.getMinutes(), now.getSeconds());
  return (at > now ? now : at).toISOString();
}

/** Local "YYYY-MM-DD" for a date. */
export function toLocalDate(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
