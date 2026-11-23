import { z } from 'zod';
import { ITEM_UNIT_CODES, isStandardGstRate, type GstOption } from './inventory-units';

export * from './inventory-units';

export const ItemKindSchema = z.enum(['PRODUCT', 'SERVICE']);
export type ItemKind = z.infer<typeof ItemKindSchema>;

export const StockMovementTypeSchema = z.enum([
  'STOCK_IN',
  'STOCK_OUT',
  'ADJUSTMENT',
  'INVOICE_SALE',
  'INVOICE_RETURN',
]);
export type StockMovementType = z.infer<typeof StockMovementTypeSchema>;

/* ------------------------------------------------------------------ limits */

export const ITEM_NAME_MAX = 100;
export const MAX_PRICE_RUPEES = 10_00_00_000; // 10 crore per unit
export const MAX_QUANTITY = 1_00_00_00_000; // 100 crore units
export const MAX_CONVERSION = 1_000_000;
export const MOVEMENT_NOTE_MAX = 250;

/* -------------------------------------------------------- input parsing */

/**
 * Parses a user-typed decimal ("1,500.50", " 42 "). Returns null when empty or not a number
 * or when it has more than `maxDecimals` decimal places.
 */
export function parseDecimal(raw: string | null | undefined, maxDecimals = 2): number | null {
  const text = (raw ?? '').replace(/,/g, '').trim();
  if (!text) return null;
  const pattern = maxDecimals > 0 ? new RegExp(`^\\d+(\\.\\d{0,${maxDecimals}})?$`) : /^\d+$/;
  if (!pattern.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** Keeps only digits and one dot, trimming extra decimals while typing. */
export function sanitizeDecimalInput(raw: string, maxDecimals = 2): string {
  let text = raw.replace(/[^0-9.]/g, '');
  const firstDot = text.indexOf('.');
  if (firstDot !== -1) {
    const head = text.slice(0, firstDot);
    const tail = text.slice(firstDot + 1).replace(/\./g, '');
    text = maxDecimals > 0 ? `${head}.${tail.slice(0, maxDecimals)}` : head;
  }
  return text;
}

function hasText(raw: string | null | undefined) {
  return (raw ?? '').trim().length > 0;
}

/* ------------------------------------------------------------- validators */

export function getItemNameIssue(raw: string): string | null {
  const name = raw.trim();
  if (!name) return 'Enter item name';
  if (name.length > ITEM_NAME_MAX) return `Name must be at most ${ITEM_NAME_MAX} characters`;
  if (!/[\p{L}\p{N}]/u.test(name)) return 'Name must contain letters or numbers';
  return null;
}

/** Optional price in rupees, up to 2 decimals. */
export function getPriceIssue(raw: string, label = 'Price'): string | null {
  if (!hasText(raw)) return null;
  const value = parseDecimal(raw, 2);
  if (value === null) return `Enter a valid ${label.toLowerCase()} (up to 2 decimals)`;
  if (value > MAX_PRICE_RUPEES) return `${label} is too large`;
  return null;
}

/** Optional stock count, up to 3 decimals. */
export function getStockCountIssue(raw: string, label = 'Count'): string | null {
  if (!hasText(raw)) return null;
  const value = parseDecimal(raw, 3);
  if (value === null) return `Enter a valid ${label.toLowerCase()} (up to 3 decimals)`;
  if (value > MAX_QUANTITY) return `${label} is too large`;
  return null;
}

/** Required movement quantity: > 0, up to 3 decimals. */
export function getQuantityIssue(raw: string): string | null {
  if (!hasText(raw)) return 'Enter quantity';
  const value = parseDecimal(raw, 3);
  if (value === null) return 'Enter a valid quantity (up to 3 decimals)';
  if (value <= 0) return 'Quantity must be more than 0';
  if (value > MAX_QUANTITY) return 'Quantity is too large';
  return null;
}

/** "1 primary = N secondary". Required when a secondary unit is set. */
export function getConversionIssue(raw: string): string | null {
  if (!hasText(raw)) return 'Enter conversion rate';
  const value = parseDecimal(raw, 4);
  if (value === null) return 'Enter a valid number (up to 4 decimals)';
  if (value <= 0) return 'Conversion must be more than 0';
  if (value > MAX_CONVERSION) return 'Conversion is too large';
  return null;
}

/** HSN: 4, 6 or 8 digits. */
export function getHsnIssue(raw: string): string | null {
  const code = raw.replace(/\s/g, '');
  if (!code) return null;
  return /^(\d{4}|\d{6}|\d{8})$/.test(code) ? null : 'HSN must be 4, 6 or 8 digits';
}

/** SAC: 6 digits starting with 99. */
export function getSacIssue(raw: string): string | null {
  const code = raw.replace(/\s/g, '');
  if (!code) return null;
  return /^99\d{4}$/.test(code) ? null : 'SAC must be 6 digits starting with 99';
}

export function getCustomTaxIssue(raw: string, label: 'GST' | 'Cess'): string | null {
  if (!hasText(raw)) return label === 'GST' ? 'Enter GST %' : null;
  const value = parseDecimal(raw, 3);
  const max = label === 'GST' ? 100 : 500;
  if (value === null) return `Enter a valid ${label} % (up to 3 decimals)`;
  if (value > max) return `${label} % cannot exceed ${max}`;
  return null;
}

/** YYYY-MM-DD date that is not in the future. */
export function getPastDateIssue(date: string, todayIso: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Choose a valid date';
  if (date > todayIso) return 'Date cannot be in the future';
  return null;
}

/* ---------------------------------------------------------------- schemas */

const nullableNumber = (max: number) => z.number().min(0).max(max).nullable().optional();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

const ItemFieldsSchema = z.object({
  kind: ItemKindSchema.default('PRODUCT'),
  name: z.string().trim().min(1).max(ITEM_NAME_MAX),
  unit: z.string().max(20).default('NOS'),
  secondaryUnit: z.enum(ITEM_UNIT_CODES).nullable().optional(),
  conversionRate: z.number().positive().max(MAX_CONVERSION).nullable().optional(),
  sellingPriceMinor: z
    .number()
    .int()
    .min(0)
    .max(MAX_PRICE_RUPEES * 100)
    .default(0),
  purchasePriceMinor: z
    .number()
    .int()
    .min(0)
    .max(MAX_PRICE_RUPEES * 100)
    .default(0),
  taxIncluded: z.boolean().default(true),
  lowStockThreshold: nullableNumber(MAX_QUANTITY),
  hsnCode: z.string().max(8).nullable().optional(),
  gstOption: z.enum(['EXEMPT', 'RATE', 'CUSTOM']).nullable().optional(),
  gstRate: nullableNumber(100),
  cessRate: nullableNumber(500),
  sku: z.string().max(50).optional().nullable(),
  category: z.string().max(100).optional().nullable(),
});

type ItemFields = Partial<z.infer<typeof ItemFieldsSchema>>;

/** Cross-field rules shared by create and update. */
function refineItem(item: ItemFields, ctx: z.RefinementCtx) {
  const issue = (path: string, message: string) =>
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
  if (item.secondaryUnit) {
    if (item.secondaryUnit === item.unit) issue('secondaryUnit', 'Must differ from primary unit');
    if (!item.conversionRate) issue('conversionRate', 'Conversion is required');
  }
  if (item.hsnCode) {
    const bad = item.kind === 'SERVICE' ? getSacIssue(item.hsnCode) : getHsnIssue(item.hsnCode);
    if (bad) issue('hsnCode', bad);
  }
  const option = item.gstOption as GstOption | null | undefined;
  if (option === 'RATE' && (item.gstRate == null || !isStandardGstRate(item.gstRate))) {
    issue('gstRate', 'Choose a valid GST slab');
  }
  if (option === 'CUSTOM' && item.gstRate == null) issue('gstRate', 'GST % is required');
}

export const InventoryItemSchema = ItemFieldsSchema.extend({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  openingStock: z.number().default(0),
  openingStockDate: isoDate.nullable().optional(),
  currentStock: z.number().default(0),
  photoKey: z.string().nullable().optional(),
  isArchived: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type InventoryItem = z.infer<typeof InventoryItemSchema>;

export const CreateInventoryItemSchema = ItemFieldsSchema.extend({
  id: z.string().uuid(),
  businessId: z.string().uuid().optional(),
  openingStock: z.number().min(0).max(MAX_QUANTITY).default(0),
  openingStockDate: isoDate.nullable().optional(),
}).superRefine(refineItem);
export type CreateInventoryItemInput = z.infer<typeof CreateInventoryItemSchema>;

/** Everything except opening stock is editable. */
export const UpdateInventoryItemSchema = ItemFieldsSchema.partial().superRefine(refineItem);
export type UpdateInventoryItemInput = z.infer<typeof UpdateInventoryItemSchema>;

export const StockMovementSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  itemId: z.string().uuid(),
  movementType: StockMovementTypeSchema,
  /** Signed change in PRIMARY units (positive in, negative out). */
  quantityChange: z.number(),
  /** Quantity as typed, in `unit`. */
  quantity: z.number().nullable().optional(),
  unit: z.string().nullable().optional(),
  /** Price per `unit`, in paise. */
  rateMinor: z.number().int().min(0).nullable().optional(),
  reason: z.string().max(MOVEMENT_NOTE_MAX).default(''),
  referenceId: z.string().uuid().optional().nullable(),
  occurredAt: z.string().datetime(),
  createdByUserId: z.string().uuid().optional().nullable(),
  createdAt: z.string().datetime(),
});
export type StockMovement = z.infer<typeof StockMovementSchema>;

export const RecordStockMovementSchema = z
  .object({
    id: z.string().uuid(),
    businessId: z.string().uuid().optional(),
    itemId: z.string().uuid(),
    movementType: StockMovementTypeSchema,
    quantityChange: z.number().refine((v) => v !== 0, 'Quantity must not be 0'),
    quantity: z.number().positive().max(MAX_QUANTITY).nullable().optional(),
    unit: z.string().max(20).nullable().optional(),
    rateMinor: z
      .number()
      .int()
      .min(0)
      .max(MAX_PRICE_RUPEES * 100)
      .nullable()
      .optional(),
    reason: z.string().max(MOVEMENT_NOTE_MAX).default(''),
    referenceId: z.string().uuid().optional().nullable(),
    occurredAt: z.string().datetime(),
  })
  .superRefine((m, ctx) => {
    const inward = m.movementType === 'STOCK_IN' || m.movementType === 'INVOICE_RETURN';
    const outward = m.movementType === 'STOCK_OUT' || m.movementType === 'INVOICE_SALE';
    if ((inward && m.quantityChange < 0) || (outward && m.quantityChange > 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['quantityChange'],
        message: 'Quantity sign does not match movement type',
      });
    }
  });
export type RecordStockMovementInput = z.infer<typeof RecordStockMovementSchema>;

/** Allowed item photo types and size (validated on device and server). */
export const ITEM_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const ITEM_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
