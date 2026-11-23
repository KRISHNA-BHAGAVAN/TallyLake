import {
  getPastDateIssue,
  getPriceIssue,
  getQuantityIssue,
  MOVEMENT_NOTE_MAX,
  parseDecimal,
} from '@tally-lake/contracts';
import {
  formatQuantity,
  maxStockOutAt,
  occurredAtFor,
  pricePerUnit,
  rupeesToPaise,
  toPrimaryQuantity,
  type LedgerItem,
  type LedgerMovement,
} from '@tally-lake/core';
import type { LocalItem } from '../db/inventory-queries';

export type MovementDirection = 'STOCK_IN' | 'STOCK_OUT';

export interface MovementFormValues {
  quantity: string;
  unit: string;
  price: string;
  date: string; // YYYY-MM-DD
  note: string;
}

export type MovementFormErrors = Partial<Record<keyof MovementFormValues, string>>;

export function toLedgerItem(item: LocalItem, taxPercent = 0): LedgerItem {
  return {
    openingStock: item.openingStock,
    openingStockDate: item.openingStockDate,
    purchasePriceMinor: item.purchasePriceMinor,
    sellingPriceMinor: item.sellingPriceMinor,
    createdAt: item.createdAt,
    conversionRate: item.conversionRate,
    secondaryUnit: item.secondaryUnit,
    taxIncluded: item.taxIncluded,
    taxPercent,
  };
}

const rupees = (minor: number) => (minor ? String(Number((minor / 100).toFixed(2))) : '');

/** Default price for the chosen unit: purchase price for IN, sale price for OUT. */
export function defaultPriceFor(item: LocalItem, type: MovementDirection, unit: string): string {
  const base = type === 'STOCK_IN' ? item.purchasePriceMinor : item.sellingPriceMinor;
  return rupees(pricePerUnit(base, unit, item));
}

export function initialMovementForm(
  item: LocalItem,
  type: MovementDirection,
  today: string
): MovementFormValues {
  return {
    quantity: '',
    unit: item.unit,
    price: defaultPriceFor(item, type, item.unit),
    date: today,
    note: '',
  };
}

export function validateMovementForm(
  v: MovementFormValues,
  ctx: {
    type: MovementDirection;
    item: LocalItem;
    movements: LedgerMovement[];
    today: string;
    now?: Date;
  }
): MovementFormErrors {
  const e: MovementFormErrors = {};
  const q = getQuantityIssue(v.quantity);
  if (q) e.quantity = q;

  const label = ctx.type === 'STOCK_IN' ? 'Purchase price' : 'Sale price';
  if (!v.price.trim()) e.price = `Enter ${label.toLowerCase()}`;
  else {
    const p = getPriceIssue(v.price, label);
    if (p) e.price = p;
  }

  const d = getPastDateIssue(v.date, ctx.today);
  if (d) e.date = d;
  else if (ctx.item.openingStockDate && v.date < ctx.item.openingStockDate) {
    e.date = 'Date cannot be before the opening stock date';
  }
  if (v.note.length > MOVEMENT_NOTE_MAX)
    e.note = `Notes must be at most ${MOVEMENT_NOTE_MAX} characters`;

  if (!e.quantity && !e.date && ctx.type === 'STOCK_OUT') {
    const typed = parseDecimal(v.quantity, 3)!;
    const primary = toPrimaryQuantity(typed, v.unit, ctx.item);
    const at = occurredAtFor(v.date, ctx.now);
    const available = maxStockOutAt(toLedgerItem(ctx.item), ctx.movements, at);
    if (primary > available) {
      e.quantity =
        available <= 0
          ? 'No stock available on this date'
          : `Only ${formatQuantity(available)} ${ctx.item.unit} in stock`;
    }
  }
  return e;
}

/** Parsed values ready for `recordMovementLocal` (call only after validation passes). */
export function parseMovementForm(v: MovementFormValues, item: LocalItem, now?: Date) {
  const quantity = parseDecimal(v.quantity, 3)!;
  return {
    quantity,
    unit: v.unit,
    quantityPrimary: toPrimaryQuantity(quantity, v.unit, item),
    rateMinor: rupeesToPaise(parseDecimal(v.price, 2) ?? 0),
    occurredAt: occurredAtFor(v.date, now),
    reason: v.note.trim(),
  };
}
