import {
  normalizePhone,
  businessCategoryLabel,
  businessTypeLabel,
  maskAccountNumber,
  getGstinIssue,
  normalizeGstin,
  getPincodeIssue,
  getAccountNumberIssue,
  getIfscIssue,
} from '@tally-lake/contracts';
import type { BusinessProfile } from '../db/business-profile-queries';

const PLACEHOLDER_OWNER = 'Business Owner';

/** Owner name for this book; falls back to the signed-in user's name. */
export function displayOwnerName(
  profile: Pick<BusinessProfile, 'ownerName'> | null,
  userName?: string | null
): string {
  const owner = profile?.ownerName?.trim();
  if (owner && owner !== PLACEHOLDER_OWNER) return owner;
  return userName?.trim() || '';
}

/** The verified mobile number of the account (never an email). */
export function registeredNumber(userPhone?: string | null, bookPhone?: string | null): string {
  return normalizePhone(userPhone) ?? normalizePhone(bookPhone) ?? '';
}

export function categoryText(code: string | null | undefined): string {
  return businessCategoryLabel(code) ?? '';
}

export function typeText(code: string | null | undefined): string {
  return businessTypeLabel(code) ?? '';
}

export function bankSummary(
  profile: Pick<BusinessProfile, 'bankAccountNumber' | 'bankIfsc' | 'bankName'>
): string {
  if (!profile.bankAccountNumber) return '';
  const bank = profile.bankName?.trim() || profile.bankIfsc || '';
  return [bank, maskAccountNumber(profile.bankAccountNumber)].filter(Boolean).join('  ');
}

export function validateRequiredName(value: string, label: string): string | null {
  const v = value.trim();
  if (v.length < 2) return `Enter ${label}`;
  if (v.length > 100) return `${label.charAt(0).toUpperCase()}${label.slice(1)} is too long`;
  return null;
}

export function validateBusinessName(value: string): string | null {
  const v = value.trim();
  if (v.length < 2) return 'Enter business name';
  if (v.length > 200) return 'Business name is too long';
  return null;
}

/** GSTIN is optional: empty clears it. */
export function validateOptionalGstin(value: string): string | null {
  return normalizeGstin(value) ? getGstinIssue(value) : null;
}

/** Case-insensitive search over category labels; "Other" always stays available. */
export function filterCategories<T extends { code: string; label: string }>(
  list: readonly T[],
  query: string
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...list];
  const hits = list.filter(
    (c) => c.label.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)
  );
  const other = list.find((c) => c.code === 'OTHER');
  return other && !hits.includes(other) ? [...hits, other] : hits;
}

export interface AddressForm {
  addressBuilding: string;
  addressArea: string;
  pincode: string;
}

/** Field errors for the business address form (building is optional). */
export function validateAddressForm(form: AddressForm): Partial<Record<keyof AddressForm, string>> {
  const errors: Partial<Record<keyof AddressForm, string>> = {};
  if (form.addressArea.trim().length < 2) errors.addressArea = 'Enter area / locality and city';
  const pinIssue = getPincodeIssue(form.pincode);
  if (pinIssue) errors.pincode = pinIssue;
  return errors;
}

export interface BankForm {
  bankAccountHolder: string;
  bankAccountNumber: string;
  confirmAccountNumber: string;
  bankIfsc: string;
  bankName: string;
}

/** Field errors for the bank account form (bank name is optional). */
export function validateBankForm(form: BankForm): Partial<Record<keyof BankForm, string>> {
  const errors: Partial<Record<keyof BankForm, string>> = {};
  if (form.bankAccountHolder.trim().length < 2)
    errors.bankAccountHolder = 'Enter the account holder name';
  const acc = getAccountNumberIssue(form.bankAccountNumber);
  if (acc) errors.bankAccountNumber = acc;
  else if (
    form.bankAccountNumber.replace(/\s/g, '') !== form.confirmAccountNumber.replace(/\s/g, '')
  ) {
    errors.confirmAccountNumber = 'Account numbers do not match';
  }
  const ifsc = getIfscIssue(form.bankIfsc);
  if (ifsc) errors.bankIfsc = ifsc;
  return errors;
}
