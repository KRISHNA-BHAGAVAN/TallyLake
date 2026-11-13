export interface LineItemInput {
  quantity: number;
  unitPriceMinor: number;
  discountMinor?: number;
  taxRatePercent?: number;
}

export interface ComputedLineItem extends LineItemInput {
  subtotalMinor: number;
  discountMinor: number;
  taxRatePercent: number;
  taxAmountMinor: number;
  lineTotalMinor: number;
}

export interface ComputedInvoiceTotals {
  subtotalMinor: number;
  discountTotalMinor: number;
  taxTotalMinor: number;
  grandTotalMinor: number;
  items: ComputedLineItem[];
}

export function computeInvoiceLineItem(item: LineItemInput): ComputedLineItem {
  const quantity = item.quantity;
  const unitPriceMinor = item.unitPriceMinor;
  const discountMinor = item.discountMinor ?? 0;
  const taxRatePercent = item.taxRatePercent ?? 0;

  const itemBase = Math.round(quantity * unitPriceMinor);
  const taxableValue = Math.max(0, itemBase - discountMinor);
  const taxAmountMinor = Math.round((taxableValue * taxRatePercent) / 100);
  const lineTotalMinor = taxableValue + taxAmountMinor;

  return {
    ...item,
    subtotalMinor: itemBase,
    discountMinor,
    taxRatePercent,
    taxAmountMinor,
    lineTotalMinor,
  };
}

export function computeInvoiceTotals(items: LineItemInput[]): ComputedInvoiceTotals {
  let subtotalMinor = 0;
  let discountTotalMinor = 0;
  let taxTotalMinor = 0;
  let grandTotalMinor = 0;

  const computedItems = items.map((item) => {
    const computed = computeInvoiceLineItem(item);
    subtotalMinor += computed.subtotalMinor;
    discountTotalMinor += computed.discountMinor;
    taxTotalMinor += computed.taxAmountMinor;
    grandTotalMinor += computed.lineTotalMinor;
    return computed;
  });

  return {
    subtotalMinor,
    discountTotalMinor,
    taxTotalMinor,
    grandTotalMinor,
    items: computedItems,
  };
}
