import { rupeesToPaise, validateManualAllocations, ProposedAllocation } from '@tally-lake/core';

export interface PhoneNormalizationResult {
  valid: boolean;
  normalized?: string;
  error?: string;
}

/**
 * Authoritative Indian Phone Normalizer & Validator per F21 specification.
 * Supports:
 * - 10-digit mobile numbers starting with 6, 7, 8, or 9
 * - 11-digit numbers with leading '0' prefix
 * - 12-digit numbers with '91' prefix
 * - Numbers with international prefix '+91'
 * - Formats with spaces, hyphens, dots, and parentheses
 */
export function normalizeIndianPhoneNumber(rawPhone: string): PhoneNormalizationResult {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return { valid: false, error: 'Phone number is required.' };
  }

  // Remove spaces, hyphens, parentheses, and dots
  const cleaned = rawPhone.replace(/[\s\-().]/g, '');

  // Must only contain digits after stripping leading +
  const digitsOnly = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned;
  if (!/^\d+$/.test(digitsOnly)) {
    return { valid: false, error: 'Phone number contains invalid non-numeric characters.' };
  }

  let tenDigitNumber = '';

  if (cleaned.startsWith('+91')) {
    tenDigitNumber = cleaned.slice(3);
  } else if (cleaned.startsWith('91') && cleaned.length === 12) {
    tenDigitNumber = cleaned.slice(2);
  } else if (cleaned.startsWith('0') && cleaned.length === 11) {
    tenDigitNumber = cleaned.slice(1);
  } else if (cleaned.length === 10) {
    tenDigitNumber = cleaned;
  } else {
    return {
      valid: false,
      error: `Invalid phone length (${cleaned.length} characters). Indian numbers must be 10 digits.`,
    };
  }

  // In India, mobile numbers start with 6, 7, 8, or 9
  if (!/^[6-9]\d{9}$/.test(tenDigitNumber)) {
    return { valid: false, error: 'Indian mobile numbers must start with 6, 7, 8, or 9.' };
  }

  return {
    valid: true,
    normalized: `+91${tenDigitNumber}`,
  };
}

/**
 * Validates calendar date string in YYYY-MM-DD format (including month-end and leap year checking).
 */
export function isValidDateString(val?: string | null): boolean {
  if (!val || typeof val !== 'string') return false;
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(val)) return false;
  const parts = val.split('-').map(Number);
  const year = parts[0]!;
  const month = parts[1]!;
  const day = parts[2]!;
  const dt = new Date(year, month - 1, day);
  return dt.getFullYear() === year && dt.getMonth() + 1 === month && dt.getDate() === day;
}

export interface CustomerValidationInput {
  name: string;
  phone?: string;
  openingBalance?: string;
}

export interface CustomerValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  normalizedPhone: string | null;
  openingBalancePaise: number;
  openingBalanceMinor?: number;
}

export function validateCustomerForm(input: CustomerValidationInput): CustomerValidationResult {
  const errors: Record<string, string> = {};
  const trimmedName = input.name.trim();

  if (!trimmedName) {
    errors.name = 'Customer name is required.';
  } else if (trimmedName.length > 200) {
    errors.name = 'Customer name cannot exceed 200 characters.';
  }

  let normalizedPhone: string | null = null;
  const trimmedPhone = input.phone?.trim();
  if (trimmedPhone) {
    const phoneResult = normalizeIndianPhoneNumber(trimmedPhone);
    if (!phoneResult.valid) {
      errors.phone = phoneResult.error || 'Please enter a valid 10-digit Indian mobile number.';
    } else {
      normalizedPhone = phoneResult.normalized ?? null;
    }
  }

  let openingBalancePaise = 0;
  const trimmedBalance = input.openingBalance?.trim();
  if (trimmedBalance) {
    const num = parseFloat(trimmedBalance);
    if (isNaN(num) || num < 0 || !/^\d+(\.\d{1,2})?$/.test(trimmedBalance)) {
      errors.openingBalance = 'Opening balance must be 0 or greater (up to 2 decimals).';
    } else {
      openingBalancePaise = rupeesToPaise(num);
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedPhone,
    openingBalancePaise,
  };
}

export interface SupplierValidationInput {
  name: string;
  phone?: string;
  openingBalance?: string;
  gstin?: string;
}

export function validateSupplierForm(input: SupplierValidationInput): CustomerValidationResult {
  const errors: Record<string, string> = {};
  const trimmedName = input.name.trim();

  if (!trimmedName) {
    errors.name = 'Supplier name is required.';
  } else if (trimmedName.length > 200) {
    errors.name = 'Supplier name cannot exceed 200 characters.';
  }

  let normalizedPhone: string | null = null;
  const trimmedPhone = input.phone?.trim();
  if (trimmedPhone) {
    const phoneResult = normalizeIndianPhoneNumber(trimmedPhone);
    if (!phoneResult.valid) {
      errors.phone = phoneResult.error || 'Please enter a valid 10-digit Indian mobile number.';
    } else {
      normalizedPhone = phoneResult.normalized ?? null;
    }
  }

  let openingBalancePaise = 0;
  const trimmedBalance = input.openingBalance?.trim();
  if (trimmedBalance) {
    const num = parseFloat(trimmedBalance);
    if (isNaN(num) || num < 0 || !/^\d+(\.\d{1,2})?$/.test(trimmedBalance)) {
      errors.openingBalance = 'Opening balance must be 0 or greater (up to 2 decimals).';
    } else {
      openingBalancePaise = rupeesToPaise(num);
    }
  }

  if (input.gstin?.trim()) {
    const cleanGstin = input.gstin.trim().toUpperCase();
    if (cleanGstin.length !== 15 || !/^[0-9A-Z]{15}$/.test(cleanGstin)) {
      errors.gstin = 'GSTIN must be a 15-character alphanumeric code.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedPhone,
    openingBalancePaise,
    openingBalanceMinor: openingBalancePaise,
  };
}

export interface TransactionValidationInput {
  amount: string;
  description?: string;
  dueDate?: string;
  isGave: boolean;
  reference?: string;
}

export interface TransactionValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  amountMinor: number;
}

export function validateTransactionForm(
  input: TransactionValidationInput
): TransactionValidationResult {
  const errors: Record<string, string> = {};
  const trimmedAmount = input.amount.trim();

  let amountMinor = 0;
  if (!trimmedAmount) {
    errors.amount = 'Amount is required.';
  } else {
    const val = parseFloat(trimmedAmount);
    if (isNaN(val) || val <= 0 || !/^\d+(\.\d{1,2})?$/.test(trimmedAmount)) {
      errors.amount = 'Please enter a valid amount greater than ₹0 (up to 2 decimals).';
    } else if (val > 100000000) {
      errors.amount = 'Amount cannot exceed ₹10,00,00,000.';
    } else {
      amountMinor = rupeesToPaise(val);
    }
  }

  const trimmedDesc = input.description?.trim();
  if (trimmedDesc && trimmedDesc.length > 500) {
    errors.description = 'Description cannot exceed 500 characters.';
  }

  if (input.isGave && input.dueDate?.trim()) {
    const trimmedDue = input.dueDate.trim();
    if (!isValidDateString(trimmedDue)) {
      errors.dueDate = 'Due date must be in YYYY-MM-DD format (e.g. 2026-11-20).';
    }
  }

  if (!input.isGave && input.reference?.trim()) {
    const trimmedRef = input.reference.trim();
    if (trimmedRef.length > 100) {
      errors.reference = 'Reference cannot exceed 100 characters.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    amountMinor,
  };
}

export interface LineItemValidationInput {
  description?: string;
  quantity: string;
  unitPrice: string;
}

export interface InvoiceValidationInput {
  customerName: string;
  customerPhone?: string;
  items: LineItemValidationInput[];
  grandTotalMinor: number;
}

export interface InvoiceValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  normalizedPhone: string | null;
}

export function validateInvoiceForm(input: InvoiceValidationInput): InvoiceValidationResult {
  const errors: Record<string, string> = {};
  const trimmedName = input.customerName.trim();

  if (!trimmedName) {
    errors.customerName = 'Customer name is required.';
  } else if (trimmedName.length > 200) {
    errors.customerName = 'Customer name cannot exceed 200 characters.';
  }

  let normalizedPhone: string | null = null;
  const trimmedPhone = input.customerPhone?.trim();
  if (trimmedPhone) {
    const phoneResult = normalizeIndianPhoneNumber(trimmedPhone);
    if (!phoneResult.valid) {
      errors.customerPhone =
        phoneResult.error || 'Please enter a valid 10-digit Indian mobile number.';
    } else {
      normalizedPhone = phoneResult.normalized ?? null;
    }
  }

  if (!input.items || input.items.length === 0) {
    errors.items = 'At least one line item is required.';
  } else {
    let hasInvalid = false;
    for (const item of input.items) {
      const q = parseFloat(item.quantity);
      const p = parseFloat(item.unitPrice);
      if (isNaN(q) || q <= 0 || isNaN(p) || p < 0 || item.unitPrice.trim() === '') {
        hasInvalid = true;
        break;
      }
    }
    if (hasInvalid) {
      errors.items = 'Please ensure each item has quantity > 0 and a valid price (₹0 or greater).';
    } else if (input.grandTotalMinor <= 0) {
      errors.items = 'Grand total must be greater than ₹0.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedPhone,
  };
}

export interface ParentPaymentValidationInput {
  amount: string;
  reference?: string;
  notes?: string;
}

export interface ParentPaymentValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  amountMinor: number;
}

export function validateParentPaymentForm(
  input: ParentPaymentValidationInput
): ParentPaymentValidationResult {
  const errors: Record<string, string> = {};
  const trimmed = input.amount.trim();

  let amountMinor = 0;
  if (!trimmed) {
    errors.amount = 'Payment amount is required.';
  } else {
    const val = parseFloat(trimmed);
    if (isNaN(val) || val <= 0 || !/^\d+(\.\d{1,2})?$/.test(trimmed)) {
      errors.amount = 'Enter a valid amount greater than ₹0 (up to 2 decimals).';
    } else if (val > 100000000) {
      errors.amount = 'Payment amount cannot exceed ₹10,00,00,000.';
    } else {
      amountMinor = rupeesToPaise(val);
    }
  }

  if (input.reference && input.reference.trim().length > 100) {
    errors.reference = 'Reference cannot exceed 100 characters.';
  }

  if (input.notes && input.notes.trim().length > 500) {
    errors.notes = 'Notes cannot exceed 500 characters.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    amountMinor,
  };
}

export interface AllocationValidationParams {
  paymentAmountMinor: number;
  alreadyAllocatedMinor: number;
  allocationInputs: Record<string, string>; // subCustomerId -> text input in rupees
  subCustomerOutstandings: Map<string, number>; // subCustomerId -> due minor
}

export interface AllocationValidationResult {
  valid: boolean;
  errors: Record<string, string>; // subCustomerId -> error string, plus 'form' error
  allocationsToSave: ProposedAllocation[];
  totalAllocatingMinor: number;
  remainingUnallocatedMinor: number;
}

export function validateAllocationInputs(
  params: AllocationValidationParams
): AllocationValidationResult {
  const { paymentAmountMinor, alreadyAllocatedMinor, allocationInputs, subCustomerOutstandings } =
    params;
  const errors: Record<string, string> = {};
  const allocationsToSave: ProposedAllocation[] = [];
  let totalAllocatingMinor = 0;

  for (const [subCustomerId, textVal] of Object.entries(allocationInputs)) {
    const trimmed = textVal.trim();
    if (!trimmed) continue;

    const val = parseFloat(trimmed);
    if (isNaN(val) || val <= 0 || !/^\d+(\.\d{1,2})?$/.test(trimmed)) {
      errors[subCustomerId] = 'Enter a valid amount greater than ₹0.';
      continue;
    }

    const minor = rupeesToPaise(val);
    const due = subCustomerOutstandings.get(subCustomerId) ?? 0;

    if (minor > due) {
      errors[subCustomerId] = `Cannot exceed debt of ₹${(due / 100).toFixed(2)}.`;
    }

    allocationsToSave.push({ subCustomerId, amountMinor: minor });
    totalAllocatingMinor += minor;
  }

  const availableMinor = paymentAmountMinor - alreadyAllocatedMinor;
  if (totalAllocatingMinor > availableMinor) {
    errors.form = `Total allocating (₹${(totalAllocatingMinor / 100).toFixed(2)}) exceeds available credit (₹${(availableMinor / 100).toFixed(2)}).`;
  }

  const coreCheck = validateManualAllocations({
    paymentAmountMinor,
    alreadyAllocatedMinor,
    newAllocations: allocationsToSave,
    subCustomerOutstandings,
  });

  if (!coreCheck.valid && !errors.form) {
    errors.form = coreCheck.error || 'Allocation validation failed.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    allocationsToSave,
    totalAllocatingMinor,
    remainingUnallocatedMinor: availableMinor - totalAllocatingMinor,
  };
}

export interface AddressValidationInput {
  flatBuilding?: string;
  buildingNumber?: string;
  areaLocality: string;
  pincode: string;
  city: string;
  state: string;
  shippingSameAsBilling: boolean;
  shippingFlatBuilding?: string;
  shippingBuildingNumber?: string;
  shippingAreaLocality?: string;
  shippingPincode?: string;
  shippingCity?: string;
  shippingState?: string;
}

export interface AddressValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  compositeAddress: string;
}

export function validateAddressForm(input: AddressValidationInput): AddressValidationResult {
  const errors: Record<string, string> = {};

  const flat = (input.flatBuilding ?? input.buildingNumber ?? '').trim();
  if (!flat) {
    errors.flatBuilding = 'Flat / Building Number is required.';
    errors.buildingNumber = 'Flat / Building Number is required.';
  } else if (flat.length > 200) {
    errors.flatBuilding = 'Flat / Building Number cannot exceed 200 characters.';
    errors.buildingNumber = 'Flat / Building Number cannot exceed 200 characters.';
  }

  const area = input.areaLocality?.trim() || '';
  if (!area) {
    errors.areaLocality = 'Area / Locality is required.';
  } else if (area.length > 200) {
    errors.areaLocality = 'Area / Locality cannot exceed 200 characters.';
  }

  const pin = input.pincode?.trim() || '';
  if (!pin) {
    errors.pincode = 'Pincode is required.';
  } else if (!/^[1-9]\d{5}$/.test(pin)) {
    errors.pincode = 'Please enter a valid 6-digit Indian pincode.';
  }

  const c = input.city?.trim() || '';
  if (!c) {
    errors.city = 'City is required.';
  } else if (c.length > 100) {
    errors.city = 'City cannot exceed 100 characters.';
  }

  const st = input.state?.trim() || '';
  if (!st) {
    errors.state = 'State is required.';
  } else if (st.length > 100) {
    errors.state = 'State cannot exceed 100 characters.';
  }

  if (!input.shippingSameAsBilling) {
    const shipFlat = (input.shippingFlatBuilding ?? input.shippingBuildingNumber ?? '').trim();
    if (!shipFlat) {
      errors.shippingFlatBuilding = 'Shipping Flat / Building Number is required.';
      errors.shippingBuildingNumber = 'Shipping Flat / Building Number is required.';
    } else if (shipFlat.length > 200) {
      errors.shippingFlatBuilding = 'Shipping Flat / Building Number cannot exceed 200 characters.';
      errors.shippingBuildingNumber =
        'Shipping Flat / Building Number cannot exceed 200 characters.';
    }

    const shipArea = input.shippingAreaLocality?.trim() || '';
    if (!shipArea) {
      errors.shippingAreaLocality = 'Shipping Area / Locality is required.';
    } else if (shipArea.length > 200) {
      errors.shippingAreaLocality = 'Shipping Area / Locality cannot exceed 200 characters.';
    }

    const shipPin = input.shippingPincode?.trim() || '';
    if (!shipPin) {
      errors.shippingPincode = 'Shipping Pincode is required.';
    } else if (!/^[1-9]\d{5}$/.test(shipPin)) {
      errors.shippingPincode = 'Please enter a valid 6-digit Indian pincode.';
    }

    const shipCity = input.shippingCity?.trim() || '';
    if (!shipCity) {
      errors.shippingCity = 'Shipping City is required.';
    } else if (shipCity.length > 100) {
      errors.shippingCity = 'Shipping City cannot exceed 100 characters.';
    }

    const shipState = input.shippingState?.trim() || '';
    if (!shipState) {
      errors.shippingState = 'Shipping State is required.';
    } else if (shipState.length > 100) {
      errors.shippingState = 'Shipping State cannot exceed 100 characters.';
    }
  }

  const compositeParts = [flat, area, c, st].filter(Boolean);
  let compositeAddress = compositeParts.join(', ');
  if (pin) {
    compositeAddress = compositeAddress ? `${compositeAddress} - ${pin}` : pin;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    compositeAddress,
  };
}
