import {
  DEFAULT_ITEM_UNIT,
  getConversionIssue,
  getCustomTaxIssue,
  getHsnIssue,
  getItemNameIssue,
  getPastDateIssue,
  getPriceIssue,
  getSacIssue,
  getStockCountIssue,
  parseDecimal,
  type GstOption,
  type ItemKind,
  type UpdateInventoryItemInput,
} from '@tally-lake/contracts';
import { rupeesToPaise } from '@tally-lake/core';
import type { LocalItem, NewItemInput } from '../db/inventory-queries';

/** Raw text state of the add / edit item form. */
export interface ItemFormValues {
  kind: ItemKind;
  name: string;
  photoUri: string | null;
  unit: string;
  hasSecondary: boolean;
  secondaryUnit: string | null;
  conversion: string;
  salePrice: string;
  purchasePrice: string;
  taxIncluded: boolean;
  openingStock: string;
  lowStock: string;
  asOfDate: string; // YYYY-MM-DD
  hsn: string;
  gstOption: GstOption | null;
  gstRate: number | null;
  cessRate: number | null;
  gstRateText: string;
  cessRateText: string;
}

export type ItemFormField = keyof ItemFormValues;
export type ItemFormErrors = Partial<Record<ItemFormField, string>>;

export function emptyItemForm(kind: ItemKind, today: string): ItemFormValues {
  return {
    kind,
    name: '',
    photoUri: null,
    unit: DEFAULT_ITEM_UNIT,
    hasSecondary: false,
    secondaryUnit: null,
    conversion: '',
    salePrice: '',
    purchasePrice: '',
    taxIncluded: true,
    openingStock: '',
    lowStock: '',
    asOfDate: today,
    hsn: '',
    gstOption: null,
    gstRate: null,
    cessRate: null,
    gstRateText: '',
    cessRateText: '',
  };
}

const money = (minor: number) => (minor ? String(minor / 100) : '');
const qty = (value: number | null | undefined) =>
  value === null || value === undefined ? '' : String(value);

/** Prefills the form for editing an existing item. */
export function itemToForm(item: LocalItem, today: string): ItemFormValues {
  return {
    kind: item.kind,
    name: item.name,
    photoUri: item.photoUri,
    unit: item.unit,
    hasSecondary: !!item.secondaryUnit,
    secondaryUnit: item.secondaryUnit ?? null,
    conversion: qty(item.conversionRate),
    salePrice: money(item.sellingPriceMinor),
    purchasePrice: money(item.purchasePriceMinor),
    taxIncluded: item.taxIncluded,
    openingStock: qty(item.openingStock),
    lowStock: qty(item.lowStockThreshold),
    asOfDate: item.openingStockDate ?? today,
    hsn: item.hsnCode ?? '',
    gstOption: (item.gstOption as GstOption | null) ?? null,
    gstRate: item.gstRate ?? null,
    cessRate: item.cessRate ?? null,
    gstRateText: item.gstRate != null ? String(item.gstRate) : '',
    cessRateText: item.cessRate != null ? String(item.cessRate) : '',
  };
}

/** Field errors that block saving. `isEdit` skips opening stock (read-only once created). */
export function validateItemForm(
  v: ItemFormValues,
  opts: { today: string; isEdit: boolean; duplicateName?: boolean }
): ItemFormErrors {
  const e: ItemFormErrors = {};
  const isProduct = v.kind === 'PRODUCT';
  const nameIssue = getItemNameIssue(v.name);
  if (nameIssue) e.name = nameIssue;
  else if (opts.duplicateName) {
    e.name = `An ${isProduct ? 'item' : 'service'} with this name already exists`;
  }
  if (!v.unit) e.unit = 'Choose a unit';

  if (isProduct && v.hasSecondary) {
    if (!v.secondaryUnit) e.secondaryUnit = 'Choose secondary unit';
    else if (v.secondaryUnit === v.unit) e.secondaryUnit = 'Must differ from primary unit';
    const conv = getConversionIssue(v.conversion);
    if (conv) e.conversion = conv;
  }

  const sale = getPriceIssue(v.salePrice, isProduct ? 'Sale price' : 'Price');
  if (sale) e.salePrice = sale;
  if (isProduct) {
    const purchase = getPriceIssue(v.purchasePrice, 'Purchase price');
    if (purchase) e.purchasePrice = purchase;
    if (!opts.isEdit) {
      const opening = getStockCountIssue(v.openingStock, 'Opening stock');
      if (opening) e.openingStock = opening;
      const date = getPastDateIssue(v.asOfDate, opts.today);
      if (date) e.asOfDate = date;
    }
    const low = getStockCountIssue(v.lowStock, 'Low stock alert');
    if (low) e.lowStock = low;
  }

  const code = isProduct ? getHsnIssue(v.hsn) : getSacIssue(v.hsn);
  if (code) e.hsn = code;

  if (v.gstOption === 'CUSTOM') {
    const rawGst = v.gstRateText || (v.gstRate != null ? String(v.gstRate) : '');
    const gstIssue = getCustomTaxIssue(rawGst, 'GST');
    if (gstIssue) e.gstRate = gstIssue;
    const rawCess = v.cessRateText || (v.cessRate != null ? String(v.cessRate) : '');
    if (rawCess) {
      const cessIssue = getCustomTaxIssue(rawCess, 'Cess');
      if (cessIssue) e.cessRate = cessIssue;
    }
  } else if (v.gstOption === 'RATE' && v.gstRateText) {
    const gstIssue = getCustomTaxIssue(v.gstRateText, 'GST');
    if (gstIssue) e.gstRate = gstIssue;
  }

  return e;
}

/** Gentle, non-blocking hint shown under the prices. */
export function priceWarning(v: ItemFormValues): string | null {
  const sale = parseDecimal(v.salePrice, 2);
  const purchase = parseDecimal(v.purchasePrice, 2);
  if (v.kind !== 'PRODUCT' || sale === null || purchase === null) return null;
  return sale < purchase ? 'Sale price is lower than purchase price. You will make a loss.' : null;
}

function taxFields(v: ItemFormValues) {
  const gstRate =
    v.gstOption === 'CUSTOM'
      ? parseDecimal(v.gstRateText || (v.gstRate != null ? String(v.gstRate) : ''), 3)
      : v.gstOption === 'RATE'
        ? (v.gstRate ?? (v.gstRateText ? parseDecimal(v.gstRateText, 3) : null))
        : null;

  const cessRate =
    v.gstOption === 'CUSTOM'
      ? parseDecimal(v.cessRateText || (v.cessRate != null ? String(v.cessRate) : ''), 3) ?? 0
      : null;

  return {
    hsnCode: v.hsn.replace(/\s/g, '') || null,
    gstOption: v.gstOption,
    gstRate: v.gstOption && v.gstOption !== 'EXEMPT' ? gstRate : null,
    cessRate: v.gstOption === 'CUSTOM' ? cessRate : null,
  };
}

function editableFields(v: ItemFormValues) {
  const isProduct = v.kind === 'PRODUCT';
  const secondary = isProduct && v.hasSecondary ? v.secondaryUnit : null;
  const low = parseDecimal(v.lowStock, 3);
  return {
    name: v.name.trim(),
    unit: v.unit,
    secondaryUnit: secondary as UpdateInventoryItemInput['secondaryUnit'],
    conversionRate: secondary ? parseDecimal(v.conversion, 4) : null,
    sellingPriceMinor: rupeesToPaise(parseDecimal(v.salePrice, 2) ?? 0),
    purchasePriceMinor: isProduct ? rupeesToPaise(parseDecimal(v.purchasePrice, 2) ?? 0) : 0,
    taxIncluded: v.taxIncluded,
    lowStockThreshold: isProduct ? low : null,
    ...taxFields(v),
  };
}

/** Converts a valid form into the create input. */
export function formToCreateInput(v: ItemFormValues, businessId: string): NewItemInput {
  const isProduct = v.kind === 'PRODUCT';
  return {
    businessId,
    kind: v.kind,
    ...editableFields(v),
    openingStock: isProduct ? (parseDecimal(v.openingStock, 3) ?? 0) : 0,
    openingStockDate: isProduct ? v.asOfDate : null,
    photoUri: v.photoUri,
  };
}

/** Only the fields that changed (opening stock is never part of an edit). */
export function formToUpdatePatch(v: ItemFormValues, item: LocalItem): UpdateInventoryItemInput {
  const next = editableFields(v);
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(next)) {
    const current = (item as unknown as Record<string, unknown>)[key] ?? null;
    if ((value ?? null) !== current) patch[key] = value;
  }
  return patch as UpdateInventoryItemInput;
}
