import { formatINR, formatQuantity } from '@tally-lake/core';
import { profitFor, type ItemView } from './inventory-metrics';

export type InventoryReportType = 'STOCK_SUMMARY' | 'LOW_STOCK' | 'PROFIT_LOSS';

export const REPORT_TITLES: Record<InventoryReportType, string> = {
  STOCK_SUMMARY: 'Stock Summary',
  LOW_STOCK: 'Low Stock Summary',
  PROFIT_LOSS: 'Profit & Loss',
};

export interface StockSummaryRow {
  id: string;
  name: string;
  unit: string;
  stock: number;
  averageCostMinor: number;
  stockValueMinor: number;
  saleValueMinor: number;
  lowStock: boolean;
  threshold: number | null;
}

function stockRow(v: ItemView): StockSummaryRow {
  return {
    id: v.item.id,
    name: v.item.name,
    unit: v.item.unit,
    stock: v.stock,
    averageCostMinor: v.ledger.averageCostMinor,
    stockValueMinor: v.stockValueMinor,
    saleValueMinor: v.stock > 0 ? Math.round(v.stock * v.item.sellingPriceMinor) : 0,
    lowStock: v.lowStock,
    threshold: v.item.lowStockThreshold ?? null,
  };
}

/** Products only, by name. Totals sum stock value at cost and at sale price. */
export function buildStockSummary(views: ItemView[]) {
  const rows = views
    .filter((v) => v.item.kind === 'PRODUCT')
    .map(stockRow)
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  return {
    rows,
    totalStockValueMinor: rows.reduce((s, r) => s + r.stockValueMinor, 0),
    totalSaleValueMinor: rows.reduce((s, r) => s + r.saleValueMinor, 0),
  };
}

/** Low stock items, most urgent (largest shortfall below the alert level) first. */
export function buildLowStockReport(views: ItemView[]) {
  const rows = views
    .filter((v) => v.lowStock)
    .map(stockRow)
    .sort((a, b) => a.stock - (a.threshold ?? 0) - (b.stock - (b.threshold ?? 0)));
  return { rows };
}

export interface ProfitLossRow {
  id: string;
  name: string;
  unit: string;
  unitsSold: number;
  totalSaleMinor: number;
  totalPurchaseMinor: number;
  profitMinor: number;
}

/** Item-level profit & loss for sales in [from, to). Items with no sales are left out. */
export function buildProfitLossReport(views: ItemView[], from: Date | null, to: Date | null) {
  const rows: ProfitLossRow[] = [];
  for (const v of views) {
    if (v.item.kind !== 'PRODUCT') continue;
    const p = profitFor(v, from, to);
    if (p.unitsSold === 0) continue;
    rows.push({ id: v.item.id, name: v.item.name, unit: v.item.unit, ...p });
  }
  rows.sort((a, b) => b.profitMinor - a.profitMinor);
  const sum = (k: 'totalSaleMinor' | 'totalPurchaseMinor' | 'profitMinor') =>
    rows.reduce((s, r) => s + r[k], 0);
  return {
    rows,
    totalSaleMinor: sum('totalSaleMinor'),
    totalPurchaseMinor: sum('totalPurchaseMinor'),
    profitMinor: sum('profitMinor'),
  };
}

/* -------------------------------------------------------------- PDF HTML */

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
  );

function table(head: string[], body: string[][], foot?: string[]) {
  const tr = (cells: string[], tag: 'td' | 'th') =>
    `<tr>${cells.map((c, i) => `<${tag}${i > 0 ? ' class="r"' : ''}>${c}</${tag}>`).join('')}</tr>`;
  return `<table><thead>${tr(head, 'th')}</thead><tbody>${body.map((r) => tr(r, 'td')).join('')}</tbody>${
    foot ? `<tfoot>${tr(foot, 'th')}</tfoot>` : ''
  }</table>`;
}

/** Printable HTML for a report. `period` is shown under the title (P&L only). */
export function buildReportHtml(
  type: InventoryReportType,
  views: ItemView[],
  opts: {
    bookName: string;
    period?: string;
    from?: Date | null;
    to?: Date | null;
    generatedAt?: Date;
  }
): string {
  let content = '';
  if (type === 'PROFIT_LOSS') {
    const r = buildProfitLossReport(views, opts.from ?? null, opts.to ?? null);
    content = table(
      ['Item', 'Units sold', 'Purchase price', 'Sale price', 'Profit'],
      r.rows.map((x) => [
        esc(x.name),
        `${formatQuantity(x.unitsSold)} ${esc(x.unit)}`,
        formatINR(x.totalPurchaseMinor),
        formatINR(x.totalSaleMinor),
        formatINR(x.profitMinor),
      ]),
      [
        'Total',
        '',
        formatINR(r.totalPurchaseMinor),
        formatINR(r.totalSaleMinor),
        formatINR(r.profitMinor),
      ]
    );
  } else {
    const rows =
      type === 'LOW_STOCK' ? buildLowStockReport(views).rows : buildStockSummary(views).rows;
    const s = buildStockSummary(views);
    content = table(
      type === 'LOW_STOCK'
        ? ['Item', 'Current stock', 'Low stock alert', 'Stock value']
        : ['Item', 'Current stock', 'Avg. cost', 'Stock value'],
      rows.map((x) => [
        esc(x.name),
        `${formatQuantity(x.stock)} ${esc(x.unit)}`,
        type === 'LOW_STOCK'
          ? `${formatQuantity(x.threshold ?? 0)} ${esc(x.unit)}`
          : formatINR(x.averageCostMinor),
        formatINR(x.stockValueMinor),
      ]),
      type === 'LOW_STOCK' ? undefined : ['Total', '', '', formatINR(s.totalStockValueMinor)]
    );
  }
  const when = (opts.generatedAt ?? new Date()).toLocaleString('en-IN');
  return `<!doctype html><html><head><meta charset="utf-8"/><style>
body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#0F172A;padding:24px}
h1{font-size:20px;margin:0}p{color:#475569;margin:4px 0 16px;font-size:12px}
table{width:100%;border-collapse:collapse;font-size:12px}
th,td{padding:8px;border-bottom:1px solid #E2E8F0;text-align:left}.r{text-align:right}
thead th{background:#F1F5F9}tfoot th{background:#EFF6FF}
</style></head><body><h1>${esc(opts.bookName)}: ${REPORT_TITLES[type]}</h1>
<p>${opts.period ? `${esc(opts.period)} | ` : ''}Generated ${esc(when)}</p>${
    content.includes('<tbody></tbody>') ? '<p>No items to show.</p>' : content
  }</body></html>`;
}
