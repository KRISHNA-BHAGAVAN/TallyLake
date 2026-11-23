/** Units of measure and GST slabs used by inventory items (products and services). */

export const ITEM_UNITS = [
  { code: 'NOS', label: 'Numbers' },
  { code: 'PCS', label: 'Pieces' },
  { code: 'KGS', label: 'Kilograms' },
  { code: 'BAG', label: 'Bags' },
  { code: 'WKS', label: 'Weeks' },
  { code: 'MON', label: 'Month' },
  { code: 'YRS', label: 'Years' },
  { code: 'BAL', label: 'Bale' },
  { code: 'BOU', label: 'Billion of Units' },
  { code: 'BTL', label: 'Bottles' },
  { code: 'BOX', label: 'Boxes' },
  { code: 'BKL', label: 'Buckles' },
  { code: 'BUN', label: 'Bunches' },
  { code: 'BDL', label: 'Bundles' },
  { code: 'CAN', label: 'Cans' },
  { code: 'CTN', label: 'Cartons' },
  { code: 'CMS', label: 'Centimeters' },
  { code: 'CCM', label: 'Cubic Centimeters' },
  { code: 'CBM', label: 'Cubic Meters' },
  { code: 'DOZ', label: 'Dozens' },
  { code: 'DRM', label: 'Drums' },
  { code: 'GMS', label: 'Grammes' },
  { code: 'GGK', label: 'Great Gross' },
  { code: 'GRS', label: 'Gross' },
  { code: 'GYD', label: 'Gross Yards' },
  { code: 'KLR', label: 'Kilolitre' },
  { code: 'KME', label: 'Kilometre' },
  { code: 'LTR', label: 'Litre' },
  { code: 'MTR', label: 'Meters' },
  { code: 'MT', label: 'Metric Ton' },
  { code: 'MLT', label: 'Millilitre' },
  { code: 'PAC', label: 'Packs' },
  { code: 'PRS', label: 'Pairs' },
  { code: 'QTL', label: 'Quintal' },
  { code: 'ROL', label: 'Rolls' },
  { code: 'SET', label: 'Sets' },
  { code: 'SQF', label: 'Square Feet' },
  { code: 'SQM', label: 'Square Yards' },
  { code: 'TBS', label: 'Tablets' },
  { code: 'TGM', label: 'Ten Gross' },
  { code: 'THD', label: 'Thousands' },
  { code: 'TON', label: 'Tonnes' },
  { code: 'TUB', label: 'Tubes' },
  { code: 'UNT', label: 'Units' },
  { code: 'UGS', label: 'US gallons' },
  { code: 'YDS', label: 'Yards' },
  { code: 'PET', label: 'Peti' },
  { code: 'JAR', label: 'Jars' },
  { code: 'POCH', label: 'Pouch' },
  { code: 'BOR', label: 'Bora' },
  { code: 'COIL', label: 'Coil' },
  { code: 'FT', label: 'Feet' },
  { code: 'IN', label: 'Inches' },
  { code: 'PRT', label: 'Portion' },
  { code: 'CASE', label: 'Case' },
  { code: 'CPS', label: 'Capsules' },
  { code: 'SQMT', label: 'Square Meters' },
  { code: 'HRS', label: 'Hours' },
  { code: 'MINS', label: 'Minutes' },
  { code: 'MLG', label: 'Milligram' },
  { code: 'BCK', label: 'Buckets' },
  { code: 'GLS', label: 'Glasses' },
  { code: 'PLT', label: 'Plates' },
  { code: 'CTS', label: 'Carats' },
  { code: 'STRP', label: 'Strips' },
  { code: 'CUFT', label: 'Cubic Feet' },
  { code: 'RMT', label: 'Running Meter' },
  { code: 'TRY', label: 'Trays' },
  { code: 'AMP', label: 'Ampoule' },
  { code: 'MAN-DAY', label: 'Man Days' },
  { code: 'NIGHT', label: 'Nights' },
  { code: 'DAY', label: 'Days' },
  { code: 'SQIN', label: 'Square Inches' },
  { code: 'SAC', label: 'Sachet' },
  { code: 'TKT', label: 'Ticket' },
  { code: 'KW', label: 'Kilowatt' },
  { code: 'W', label: 'Watt' },
  { code: 'PKT', label: 'Packets' },
  { code: 'MM', label: 'Millimeter' },
  { code: 'SQCM', label: 'Square Centimeters' },
  { code: 'LENG', label: 'Length' },
  { code: 'QTY', label: 'Quantity' },
  { code: 'RFT', label: 'Running Feet' },
  { code: 'OTH', label: 'Others' },
] as const;

export type ItemUnit = (typeof ITEM_UNITS)[number]['code'];
export const ITEM_UNIT_CODES = ITEM_UNITS.map((u) => u.code) as unknown as [
  ItemUnit,
  ...ItemUnit[],
];
export const DEFAULT_ITEM_UNIT: ItemUnit = 'NOS';

export function isItemUnit(code: string | null | undefined): code is ItemUnit {
  return ITEM_UNITS.some((u) => u.code === code);
}

/** "Kilograms (KGS)"; unknown/legacy units are shown as-is. */
export function itemUnitLabel(code: string | null | undefined): string {
  const unit = ITEM_UNITS.find((u) => u.code === code);
  return unit ? `${unit.label} (${unit.code})` : (code ?? '');
}

/** Case-insensitive search over unit code and label. */
export function filterItemUnits(query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return [...ITEM_UNITS];
  return ITEM_UNITS.filter(
    (u) => u.code.toLowerCase().includes(q) || u.label.toLowerCase().includes(q)
  );
}

/** Standard GST slabs (percent). */
export const GST_RATES = [0, 0.1, 0.25, 3, 5, 6, 7.5, 12, 18, 28] as const;
export type GstOption = 'EXEMPT' | 'RATE' | 'CUSTOM';

export function isStandardGstRate(rate: number): boolean {
  return (GST_RATES as readonly number[]).includes(rate);
}

function pct(value: number): string {
  return `${Number(value.toFixed(3))}%`;
}

/** "2.5% CGST + 2.5% SGST/UT GST : 5% IGST" */
export function gstBreakup(rate: number): string {
  if (rate === 0) return 'No GST';
  return `${pct(rate / 2)} CGST + ${pct(rate / 2)} SGST/UT GST : ${pct(rate)} IGST`;
}

export interface ItemTax {
  gstOption?: GstOption | string | null;
  gstRate?: number | null;
  cessRate?: number | null;
}

/** Short label for the item's tax, e.g. "18%", "Exempted", "12% + 1% Cess". Null when unset. */
export function gstLabel(tax: ItemTax): string | null {
  if (tax.gstOption === 'EXEMPT') return 'Exempted';
  if (tax.gstOption !== 'RATE' && tax.gstOption !== 'CUSTOM') return null;
  const gst = pct(tax.gstRate ?? 0);
  return tax.cessRate ? `${gst} + ${pct(tax.cessRate)} Cess` : gst;
}

/** Total tax percent (GST + cess) applied to the item. Exempt / unset = 0. */
export function totalTaxPercent(tax: ItemTax): number {
  if (tax.gstOption !== 'RATE' && tax.gstOption !== 'CUSTOM') return 0;
  return (tax.gstRate ?? 0) + (tax.cessRate ?? 0);
}
