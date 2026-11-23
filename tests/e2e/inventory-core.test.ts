import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ITEM_UNITS,
  filterItemUnits,
  itemUnitLabel,
  isItemUnit,
  gstBreakup,
  gstLabel,
  totalTaxPercent,
  parseDecimal,
  sanitizeDecimalInput,
  getItemNameIssue,
  getPriceIssue,
  getStockCountIssue,
  getQuantityIssue,
  getConversionIssue,
  getHsnIssue,
  getSacIssue,
  getCustomTaxIssue,
  getPastDateIssue,
  CreateInventoryItemSchema,
  UpdateInventoryItemSchema,
  RecordStockMovementSchema,
} from '../../packages/contracts/src';
import {
  computeItemLedger,
  summarizeProfit,
  maxStockOutAt,
  toPrimaryQuantity,
  pricePerUnit,
  taxExclusionFactor,
  isLowStock,
  formatQuantity,
  periodRange,
  customRange,
  occurredAtFor,
  toLocalDate,
  roundQty,
  type LedgerItem,
  type LedgerMovement,
} from '../../packages/core/src';

const ID = '11111111-1111-4111-8111-111111111111';

/** The "steel rods" example from the Khatabook screenshots: 1 NOS = 1000 KGS. */
const STEEL: LedgerItem = {
  openingStock: 100,
  openingStockDate: '2026-11-21',
  purchasePriceMinor: 130000,
  sellingPriceMinor: 150000,
  createdAt: '2026-11-21T18:26:00.000Z',
  secondaryUnit: 'KGS',
  conversionRate: 1000,
};

let seq = 0;
function mv(
  type: 'STOCK_IN' | 'STOCK_OUT',
  quantity: number,
  unit: string,
  rateMinor: number,
  occurredAt: string,
  item: LedgerItem = STEEL
): LedgerMovement {
  const primary = toPrimaryQuantity(quantity, unit, item);
  return {
    id: `m${++seq}`,
    movementType: type,
    quantityChange: type === 'STOCK_IN' ? primary : -primary,
    quantity,
    unit,
    rateMinor,
    occurredAt,
    createdAt: occurredAt,
  };
}

const STEEL_MOVES = [
  mv('STOCK_IN', 100, 'NOS', 130000, '2026-11-21T18:29:00.000Z'),
  mv('STOCK_OUT', 100, 'KGS', 150, '2026-11-21T18:29:30.000Z'),
  mv('STOCK_OUT', 500, 'KGS', 150, '2026-11-21T18:30:00.000Z'),
  mv('STOCK_OUT', 5, 'NOS', 150000, '2026-11-21T18:30:30.000Z'),
  mv('STOCK_OUT', 190, 'NOS', 150000, '2026-11-21T18:33:00.000Z'),
  mv('STOCK_IN', 100, 'NOS', 130000, '2026-11-22T08:12:00.000Z'),
];

describe('Inventory contracts: units & GST', () => {
  it('lists every unit once with label lookup and search', () => {
    const codes = ITEM_UNITS.map((u) => u.code);
    assert.equal(new Set(codes).size, codes.length, 'unit codes are unique');
    assert.equal(codes.length, 84, 'all units from the spec');
    assert.ok(isItemUnit('KGS') && isItemUnit('MAN-DAY') && !isItemUnit('piece'));
    assert.equal(itemUnitLabel('KGS'), 'Kilograms (KGS)');
    assert.equal(itemUnitLabel('piece'), 'piece');
    assert.deepEqual(
      filterItemUnits('litre').map((u) => u.code),
      ['KLR', 'LTR', 'MLT']
    );
    assert.equal(filterItemUnits('').length, ITEM_UNITS.length);
  });

  it('formats GST slabs, labels and total tax', () => {
    assert.equal(gstBreakup(5), '2.5% CGST + 2.5% SGST/UT GST : 5% IGST');
    assert.equal(gstBreakup(0.25), '0.125% CGST + 0.125% SGST/UT GST : 0.25% IGST');
    assert.equal(gstBreakup(0), 'No GST');
    assert.equal(gstLabel({ gstOption: 'RATE', gstRate: 18 }), '18%');
    assert.equal(gstLabel({ gstOption: 'CUSTOM', gstRate: 12, cessRate: 1 }), '12% + 1% Cess');
    assert.equal(gstLabel({ gstOption: 'EXEMPT' }), 'Exempted');
    assert.equal(gstLabel({ gstOption: null }), null);
    assert.equal(totalTaxPercent({ gstOption: 'CUSTOM', gstRate: 28, cessRate: 12 }), 40);
    assert.equal(totalTaxPercent({ gstOption: 'EXEMPT', gstRate: 18 }), 0);
  });
});

describe('Inventory contracts: input validation', () => {
  it('parses and sanitizes decimals', () => {
    assert.equal(parseDecimal('1,500.50'), 1500.5);
    assert.equal(parseDecimal(' 42 '), 42);
    assert.equal(parseDecimal('1.234', 2), null, 'too many decimals');
    assert.equal(parseDecimal('-5'), null);
    assert.equal(parseDecimal('abc'), null);
    assert.equal(parseDecimal(''), null);
    assert.equal(parseDecimal('7', 0), 7);
    assert.equal(sanitizeDecimalInput('12a.3.45', 2), '12.34');
    assert.equal(sanitizeDecimalInput('1.23456', 3), '1.234');
    assert.equal(sanitizeDecimalInput('9.9', 0), '9');
  });

  it('validates names, prices, counts, quantities and conversion', () => {
    assert.equal(getItemNameIssue('Cement bags'), null);
    assert.match(getItemNameIssue('   ')!, /Enter item name/);
    assert.match(getItemNameIssue('***')!, /letters or numbers/);
    assert.match(getItemNameIssue('x'.repeat(101))!, /at most 100/);
    assert.equal(getPriceIssue(''), null, 'price is optional');
    assert.equal(getPriceIssue('1500.50'), null);
    assert.match(getPriceIssue('1.555', 'Sale price')!, /valid sale price/);
    assert.match(getPriceIssue('1000000001')!, /too large/);
    assert.equal(getStockCountIssue('0.125'), null);
    assert.match(getStockCountIssue('1.2345')!, /3 decimals/);
    assert.match(getQuantityIssue('')!, /Enter quantity/);
    assert.match(getQuantityIssue('0')!, /more than 0/);
    assert.equal(getQuantityIssue('4.4'), null);
    assert.match(getConversionIssue('')!, /Enter conversion/);
    assert.match(getConversionIssue('0')!, /more than 0/);
    assert.equal(getConversionIssue('1000'), null);
  });

  it('validates HSN, SAC, custom tax and dates', () => {
    assert.equal(getHsnIssue('7214'), null);
    assert.equal(getHsnIssue('72141090'), null);
    assert.equal(getHsnIssue(''), null);
    assert.match(getHsnIssue('72141')!, /4, 6 or 8/);
    assert.equal(getSacIssue('998313'), null);
    assert.match(getSacIssue('123456')!, /starting with 99/);
    assert.match(getCustomTaxIssue('', 'GST')!, /Enter GST/);
    assert.equal(getCustomTaxIssue('', 'Cess'), null);
    assert.match(getCustomTaxIssue('101', 'GST')!, /cannot exceed 100/);
    assert.equal(getCustomTaxIssue('290', 'Cess'), null);
    assert.equal(getPastDateIssue('2026-11-22', '2026-11-22'), null);
    assert.match(getPastDateIssue('2026-11-23', '2026-11-22')!, /future/);
    assert.match(getPastDateIssue('22/11/2026', '2026-11-22')!, /valid date/);
  });

  it('enforces cross-field item rules in the schemas', () => {
    const base = { id: ID, name: 'Steel rods', unit: 'NOS' };
    assert.ok(CreateInventoryItemSchema.safeParse(base).success);
    const same = CreateInventoryItemSchema.safeParse({
      ...base,
      secondaryUnit: 'NOS',
      conversionRate: 2,
    });
    assert.ok(!same.success);
    const noConv = CreateInventoryItemSchema.safeParse({ ...base, secondaryUnit: 'KGS' });
    assert.ok(!noConv.success);
    const badSlab = CreateInventoryItemSchema.safeParse({
      ...base,
      gstOption: 'RATE',
      gstRate: 17,
    });
    assert.ok(!badSlab.success);
    const custom = CreateInventoryItemSchema.safeParse({
      ...base,
      gstOption: 'CUSTOM',
      gstRate: 17,
      cessRate: 2,
    });
    assert.ok(custom.success);
    const sac = CreateInventoryItemSchema.safeParse({ ...base, kind: 'SERVICE', hsnCode: '7214' });
    assert.ok(!sac.success, 'services need a SAC code, not HSN');
    assert.ok(UpdateInventoryItemSchema.safeParse({ sellingPriceMinor: 100 }).success);
  });

  it('checks the movement sign against its type', () => {
    const m = { id: ID, itemId: ID, occurredAt: new Date().toISOString() };
    assert.ok(
      RecordStockMovementSchema.safeParse({ ...m, movementType: 'STOCK_IN', quantityChange: 5 })
        .success
    );
    assert.ok(
      !RecordStockMovementSchema.safeParse({ ...m, movementType: 'STOCK_IN', quantityChange: -5 })
        .success
    );
    assert.ok(
      !RecordStockMovementSchema.safeParse({ ...m, movementType: 'STOCK_OUT', quantityChange: 5 })
        .success
    );
    assert.ok(
      !RecordStockMovementSchema.safeParse({ ...m, movementType: 'STOCK_OUT', quantityChange: 0 })
        .success
    );
  });
});

describe('Inventory core: ledger, profit and stock maths', () => {
  it('reproduces the Khatabook steel rods example exactly', () => {
    const ledger = computeItemLedger(STEEL, STEEL_MOVES);
    assert.equal(ledger.currentStock, 104.4);
    assert.deepEqual(
      ledger.rows.map((r) => r.balanceAfter),
      [200, 199.9, 199.4, 194.4, 4.4, 104.4]
    );
    const p = summarizeProfit(
      STEEL,
      ledger,
      '2026-11-16T00:00:00.000Z',
      '2026-11-23T00:00:00.000Z'
    );
    assert.equal(p.unitsSold, 195.6);
    assert.equal(p.totalSaleMinor, 29340000, 'Rs 2,93,400');
    assert.equal(p.totalPurchaseMinor, 25428000, 'Rs 2,54,280');
    assert.equal(p.profitMinor, 3912000, 'Rs 39,120');
    assert.equal(p.excludesTax, false);
    assert.equal(ledger.stockValueMinor, Math.round(104.4 * 130000), 'stock valued at cost');
  });

  it('uses the moving weighted-average cost when purchase prices change', () => {
    const item: LedgerItem = {
      ...STEEL,
      secondaryUnit: null,
      conversionRate: null,
      openingStock: 10,
      purchasePriceMinor: 10000,
    };
    const moves = [
      mv('STOCK_IN', 10, 'NOS', 20000, '2026-11-01T10:00:00.000Z', item),
      mv('STOCK_OUT', 5, 'NOS', 25000, '2026-11-02T10:00:00.000Z', item),
    ];
    const ledger = computeItemLedger(item, moves);
    assert.equal(ledger.averageCostMinor, 15000);
    const out = ledger.rows[1]!;
    assert.equal(out.costMinor, 75000);
    assert.equal(out.profitMinor, 50000);
    assert.equal(ledger.stockValueMinor, 15 * 15000);
  });

  it('reports profit on taxable value when prices include GST', () => {
    const item: LedgerItem = { ...STEEL, taxIncluded: true, taxPercent: 18 };
    assert.ok(Math.abs(taxExclusionFactor(item) - 1 / 1.18) < 1e-12);
    assert.equal(taxExclusionFactor({ taxIncluded: false, taxPercent: 18 }), 1);
    const ledger = computeItemLedger(item, STEEL_MOVES);
    const p = summarizeProfit(item, ledger, null, null);
    assert.equal(p.totalSaleMinor, Math.round(29340000 / 1.18));
    assert.equal(p.profitMinor, p.totalSaleMinor - p.totalPurchaseMinor);
    assert.equal(p.excludesTax, true);
  });

  it('filters profit by period and ignores stock-ins', () => {
    const ledger = computeItemLedger(STEEL, STEEL_MOVES);
    const day22 = summarizeProfit(
      STEEL,
      ledger,
      '2026-11-22T00:00:00.000Z',
      '2026-11-23T00:00:00.000Z'
    );
    assert.equal(day22.unitsSold, 0);
    assert.equal(day22.profitMinor, 0);
  });

  it('limits stock out so no balance goes negative, including backdated entries', () => {
    assert.equal(maxStockOutAt(STEEL, STEEL_MOVES, '2026-11-22T12:00:00.000Z'), 104.4);
    // Just before the 190 NOS sale: later balance 4.4 caps a backdated sale.
    assert.equal(maxStockOutAt(STEEL, STEEL_MOVES, '2026-11-21T18:31:00.000Z'), 4.4);
    assert.equal(maxStockOutAt({ ...STEEL, openingStock: 0 }, [], '2026-11-22T00:00:00.000Z'), 0);
  });

  it('converts between primary and secondary units', () => {
    assert.equal(toPrimaryQuantity(100, 'KGS', STEEL), 0.1);
    assert.equal(toPrimaryQuantity(3, 'NOS', STEEL), 3);
    assert.equal(pricePerUnit(150000, 'KGS', STEEL), 150);
    assert.equal(pricePerUnit(150000, 'NOS', STEEL), 150000);
    assert.equal(roundQty(0.1 + 0.2), 0.3);
  });

  it('flags low stock only when an alert level is set', () => {
    assert.equal(isLowStock(4.4, 20), true);
    assert.equal(isLowStock(20, 20), true);
    assert.equal(isLowStock(21, 20), false);
    assert.equal(isLowStock(0, null), false);
    assert.equal(isLowStock(0, 0), true);
  });

  it('formats quantities and computes local date ranges', () => {
    assert.equal(formatQuantity(120000), '1,20,000');
    assert.equal(formatQuantity(104.4), '104.4');
    const wed = new Date(2026, 10, 25, 15, 30); // Wednesday
    const week = periodRange('THIS_WEEK', wed);
    assert.equal(week.from.getDay(), 1, 'weeks start on Monday');
    assert.equal(toLocalDate(week.from), '2026-11-23');
    assert.equal(toLocalDate(week.to), '2026-11-26');
    const y = periodRange('YESTERDAY', wed);
    assert.equal(toLocalDate(y.from), '2026-11-24');
    assert.equal(toLocalDate(periodRange('THIS_MONTH', wed).from), '2026-11-01');
    const c = customRange('2026-11-01', '2026-11-03');
    assert.equal(toLocalDate(c.to), '2026-11-04', 'custom range end is inclusive');
  });

  it('timestamps a picked date with the current time, never in the future', () => {
    const now = new Date(2026, 10, 22, 14, 5, 0);
    const today = new Date(occurredAtFor('2026-11-22', now));
    assert.equal(today.getTime(), now.getTime());
    const past = new Date(occurredAtFor('2026-11-20', now));
    assert.equal(toLocalDate(past), '2026-11-20');
    assert.equal(past.getHours(), 14);
  });
});
