import { z } from 'zod';

/** "What do you work as?" */
export const BUSINESS_TYPES = [
  { code: 'RETAILER', label: 'Retailer / Shop' },
  { code: 'WHOLESALER', label: 'Wholesaler' },
  { code: 'DISTRIBUTOR', label: 'Distributor' },
  { code: 'SERVICES', label: 'Services' },
  { code: 'MANUFACTURER', label: 'Manufacturer' },
  { code: 'OTHER', label: 'Other' },
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number]['code'];
export const BusinessTypeSchema = z.enum(
  BUSINESS_TYPES.map((t) => t.code) as [BusinessType, ...BusinessType[]]
);

export const BUSINESS_CATEGORIES = [
  { code: 'KIRANA_GENERAL_STORE', label: 'Kirana / General Store' },
  { code: 'GROCERY_SUPERMARKET', label: 'Grocery / Supermarket' },
  { code: 'FRUITS_VEGETABLES', label: 'Fruits & Vegetables' },
  { code: 'DAIRY_MILK', label: 'Dairy & Milk' },
  { code: 'BAKERY_SWEETS', label: 'Bakery & Sweets' },
  { code: 'RESTAURANT_HOTEL', label: 'Restaurant / Hotel / Food' },
  { code: 'CLOTHING_FASHION', label: 'Clothing & Fashion' },
  { code: 'FOOTWEAR', label: 'Footwear' },
  { code: 'ELECTRONICS', label: 'Electronics & Appliances' },
  { code: 'MOBILE_ACCESSORIES', label: 'Mobile & Accessories' },
  { code: 'COMPUTERS_IT', label: 'Computers & IT' },
  { code: 'HARDWARE_SANITARY', label: 'Hardware & Sanitary' },
  { code: 'BUILDING_MATERIALS', label: 'Building Materials' },
  { code: 'CONSTRUCTION', label: 'Construction & Contractor' },
  { code: 'ELECTRICAL', label: 'Electrical' },
  { code: 'PAINTS', label: 'Paints' },
  { code: 'FURNITURE', label: 'Furniture & Home Decor' },
  { code: 'JEWELLERY', label: 'Jewellery' },
  { code: 'PHARMACY_MEDICAL', label: 'Pharmacy / Medical Store' },
  { code: 'HOSPITAL_CLINIC', label: 'Hospital / Clinic' },
  { code: 'COSMETICS_BEAUTY', label: 'Cosmetics & Beauty' },
  { code: 'SALON_SPA', label: 'Salon & Spa' },
  { code: 'STATIONERY_BOOKS', label: 'Stationery & Books' },
  { code: 'GIFTS_TOYS', label: 'Gifts & Toys' },
  { code: 'AUTOMOBILE_SPARES', label: 'Automobile & Spare Parts' },
  { code: 'TRANSPORT_SERVICES', label: 'Transport Services' },
  { code: 'TRAVEL_TOURS', label: 'Travel & Tours' },
  { code: 'AGRICULTURE', label: 'Agriculture, Seeds & Fertilizers' },
  { code: 'POULTRY_MEAT_FISH', label: 'Poultry, Meat & Fish' },
  { code: 'TEXTILES', label: 'Textiles' },
  { code: 'PRINTING', label: 'Printing & Advertising' },
  { code: 'EDUCATION_COACHING', label: 'Education & Coaching' },
  { code: 'REPAIR_SERVICES', label: 'Repair Services' },
  { code: 'FINANCE_LENDING', label: 'Finance & Lending' },
  { code: 'REAL_ESTATE', label: 'Real Estate' },
  { code: 'OTHER', label: 'Other' },
] as const;
export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number]['code'];
export const BusinessCategorySchema = z.enum(
  BUSINESS_CATEGORIES.map((c) => c.code) as [BusinessCategory, ...BusinessCategory[]]
);

export function businessTypeLabel(code: string | null | undefined): string | null {
  return BUSINESS_TYPES.find((t) => t.code === code)?.label ?? null;
}

/** Label for a category code. Unknown codes are humanised (TRANSPORT_SERVICES -> Transport Services). */
export function businessCategoryLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  const known = BUSINESS_CATEGORIES.find((c) => c.code === code);
  if (known) return known.label;
  return code
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_PATTERN = /^[0-3][0-9][A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function normalizeGstin(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\s/g, '').toUpperCase();
}

/** Expected GSTIN check character (15th) computed from the first 14 characters. */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const value = GSTIN_CHARS.indexOf(first14[i]!);
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36]!;
}

/** Returns an error message for an invalid GSTIN, or null when valid. */
export function getGstinIssue(raw: string): string | null {
  const gstin = normalizeGstin(raw);
  if (gstin.length !== 15) return 'GSTIN must be 15 characters';
  if (!GSTIN_PATTERN.test(gstin)) return 'Enter a valid GSTIN, e.g. 29AAGCB7383J1Z4';
  const state = Number(gstin.slice(0, 2));
  if (state < 1 || state > 38) return 'GSTIN has an invalid state code';
  if (gstinCheckChar(gstin.slice(0, 14)) !== gstin[14]) return 'GSTIN check digit does not match';
  return null;
}

export function getPincodeIssue(raw: string): string | null {
  return /^[1-9][0-9]{5}$/.test(raw.trim()) ? null : 'Enter a valid 6-digit pincode';
}

export function normalizeIfsc(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\s/g, '').toUpperCase();
}

export function getIfscIssue(raw: string): string | null {
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(normalizeIfsc(raw))
    ? null
    : 'Enter a valid 11-character IFSC, e.g. SBIN0001234';
}

export function getAccountNumberIssue(raw: string): string | null {
  return /^[0-9]{9,18}$/.test(raw.replace(/\s/g, ''))
    ? null
    : 'Account number must be 9 to 18 digits';
}

/** "XXXXXX1234" for display. */
export function maskAccountNumber(accountNumber: string | null | undefined): string {
  const digits = (accountNumber ?? '').replace(/\s/g, '');
  if (digits.length <= 4) return digits;
  return `${'X'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

/** Joins address parts the way they appear on the profile row: "Building, Area, City - 533401". */
export function formatBusinessAddress(parts: {
  addressBuilding?: string | null;
  addressArea?: string | null;
  pincode?: string | null;
}): string {
  const main = [parts.addressBuilding, parts.addressArea]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(', ');
  const pin = (parts.pincode ?? '').trim();
  if (main && pin) return `${main} - ${pin}`;
  return main || pin;
}

const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

export const BusinessAddressSchema = z.object({
  addressBuilding: optionalText(200),
  addressArea: z.string().trim().min(2, 'Enter area / locality and city').max(300),
  pincode: z
    .string()
    .trim()
    .refine((v) => !getPincodeIssue(v), 'Enter a valid 6-digit pincode'),
});
export type BusinessAddressInput = z.infer<typeof BusinessAddressSchema>;

export const BankAccountSchema = z.object({
  bankAccountHolder: z.string().trim().min(2, 'Enter the account holder name').max(100),
  bankAccountNumber: z
    .string()
    .transform((v) => v.replace(/\s/g, ''))
    .refine((v) => !getAccountNumberIssue(v), 'Account number must be 9 to 18 digits'),
  bankIfsc: z
    .string()
    .transform(normalizeIfsc)
    .refine((v) => !getIfscIssue(v), 'Enter a valid 11-character IFSC'),
  bankName: optionalText(100),
});
export type BankAccountInput = z.infer<typeof BankAccountSchema>;

export const GstinSchema = z
  .string()
  .transform(normalizeGstin)
  .refine((v) => !getGstinIssue(v), { message: 'Enter a valid GSTIN' });
