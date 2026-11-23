import { totalTaxPercent, type StockMovement } from '@tally-lake/contracts';
import {
  computeItemLedger,
  isLowStock,
  summarizeProfit,
  type ItemLedger,
  type ProfitSummary,
} from '@tally-lake/core';
import type { LocalItem } from '../db/inventory-queries';
import { toLedgerItem } from './movement-form';

export interface ItemView {
  item: LocalItem;
  ledger: ItemLedger;
  stock: number;
  stockValueMinor: number;
  lowStock: boolean;
}

export function ledgerItemFor(item: LocalItem) {
  return toLedgerItem(item, totalTaxPercent(item));
}

export function buildItemView(item: LocalItem, movements: StockMovement[]): ItemView {
  const ledger = computeItemLedger(ledgerItemFor(item), movements);
  return {
    item,
    ledger,
    stock: ledger.currentStock,
    stockValueMinor: ledger.stockValueMinor,
    lowStock: item.kind === 'PRODUCT' && isLowStock(ledger.currentStock, item.lowStockThreshold),
  };
}

export function buildItemViews(items: LocalItem[], byItem: Map<string, StockMovement[]>) {
  return items.map((item) => buildItemView(item, byItem.get(item.id) ?? []));
}

export interface InventoryTotals {
  totalStockValueMinor: number;
  lowStockCount: number;
  itemCount: number;
}

export function inventoryTotals(views: ItemView[]): InventoryTotals {
  let value = 0;
  let low = 0;
  for (const v of views) {
    value += v.stockValueMinor;
    if (v.lowStock) low++;
  }
  return { totalStockValueMinor: value, lowStockCount: low, itemCount: views.length };
}

export type ItemSort =
  'NAME_ASC' | 'NAME_DESC' | 'STOCK_LOW' | 'STOCK_HIGH' | 'PRICE_HIGH' | 'PRICE_LOW' | 'RECENT';

export const SORT_LABELS: Record<ItemSort, string> = {
  NAME_ASC: 'Name (A to Z)',
  NAME_DESC: 'Name (Z to A)',
  STOCK_LOW: 'Stock (low to high)',
  STOCK_HIGH: 'Stock (high to low)',
  PRICE_HIGH: 'Sale price (high to low)',
  PRICE_LOW: 'Sale price (low to high)',
  RECENT: 'Recently added',
};

const byName = (a: ItemView, b: ItemView) =>
  a.item.name.localeCompare(b.item.name, 'en', { sensitivity: 'base' });

export function filterAndSortItems(
  views: ItemView[],
  opts: { query?: string; lowStockOnly?: boolean; sort?: ItemSort }
): ItemView[] {
  const q = (opts.query ?? '').trim().toLowerCase();
  const list = views.filter(
    (v) =>
      (!opts.lowStockOnly || v.lowStock) &&
      (!q || v.item.name.toLowerCase().includes(q) || (v.item.hsnCode ?? '').includes(q))
  );
  const sort = opts.sort ?? 'NAME_ASC';
  const cmp: Record<ItemSort, (a: ItemView, b: ItemView) => number> = {
    NAME_ASC: byName,
    NAME_DESC: (a, b) => byName(b, a),
    STOCK_LOW: (a, b) => a.stock - b.stock || byName(a, b),
    STOCK_HIGH: (a, b) => b.stock - a.stock || byName(a, b),
    PRICE_HIGH: (a, b) => b.item.sellingPriceMinor - a.item.sellingPriceMinor || byName(a, b),
    PRICE_LOW: (a, b) => a.item.sellingPriceMinor - b.item.sellingPriceMinor || byName(a, b),
    RECENT: (a, b) => b.item.createdAt.localeCompare(a.item.createdAt),
  };
  return [...list].sort(cmp[sort]);
}

/** Profit for one item between two dates ([from, to), Date objects in local time). */
export function profitFor(view: ItemView, from: Date | null, to: Date | null): ProfitSummary {
  return summarizeProfit(
    ledgerItemFor(view.item),
    view.ledger,
    from ? from.toISOString() : null,
    to ? to.toISOString() : null
  );
}

/** Services: units and amount billed via invoices in a period. */
export interface ServiceSales {
  count: number;
  amountMinor: number;
}
