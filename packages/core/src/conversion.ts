import type { CustomerBalanceSummary, SupplierBalanceSummary } from './ledger';

export interface CustomerConversionCandidate {
  id: string;
  businessId: string;
  name: string;
  phone?: string | null;
  address?: string | null;
  email?: string | null;
  notes?: string | null;
  parentCustomerId?: string | null;
  openingBalanceMinor?: number;
  openingBalanceType?: 'YOU_GAVE' | 'YOU_GOT' | null;
  isArchived?: boolean;
}

export interface SupplierConversionCandidate {
  id: string;
  businessId: string;
  name: string;
  phone?: string | null;
  address?: string | null;
  email?: string | null;
  gstin?: string | null;
  notes?: string | null;
  openingBalanceMinor?: number;
  openingBalanceType?: 'YOU_GAVE' | 'YOU_GOT' | null;
  isArchived?: boolean;
}

export interface ConversionValidationResult {
  valid: boolean;
  error?: string;
  code?: 'CUSTOMER_ARCHIVED' | 'HAS_SUB_CUSTOMERS' | 'IS_SUB_CUSTOMER' | 'SUPPLIER_ARCHIVED';
}

export interface ConversionEntryCandidate {
  id: string;
  businessId: string;
  entryType: 'YOU_GAVE' | 'YOU_GOT' | 'OPENING_BALANCE' | 'REVERSAL';
  openingBalanceType?: 'YOU_GAVE' | 'YOU_GOT' | null;
  amountMinor: number;
  currency?: string;
  occurredAt: string;
  dueDate?: string | null;
  description?: string;
  paymentMethod?: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'OTHER' | null;
  reference?: string | null;
  attachmentUri?: string | null;
  status?: 'POSTED' | 'REVERSED';
  reversalOfId?: string | null;
  reversalReason?: string | null;
  createdByUserId?: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Validates whether a customer can be converted to a supplier.
 * Constraints:
 * 1. Customer cannot be archived.
 * 2. Customer cannot have active sub-customers (parent hierarchy must be resolved first).
 * 3. Customer cannot be a sub-customer (must be made independent first).
 */
export function validateCustomerToSupplierConversion(params: {
  customer: CustomerConversionCandidate;
  activeSubCustomerCount: number;
}): ConversionValidationResult {
  const { customer, activeSubCustomerCount } = params;

  if (customer.isArchived) {
    return {
      valid: false,
      error: 'Cannot convert an archived customer to a supplier.',
      code: 'CUSTOMER_ARCHIVED',
    };
  }

  if (activeSubCustomerCount > 0) {
    return {
      valid: false,
      error: `Cannot convert customer with ${activeSubCustomerCount} sub-customer(s) to a supplier. Detach or reassign sub-customers first.`,
      code: 'HAS_SUB_CUSTOMERS',
    };
  }

  if (customer.parentCustomerId) {
    return {
      valid: false,
      error:
        'Cannot convert a sub-customer directly to a supplier. Convert to an independent customer first.',
      code: 'IS_SUB_CUSTOMER',
    };
  }

  return { valid: true };
}

/**
 * Validates whether a supplier can be converted to a customer.
 * Constraints:
 * 1. Supplier cannot be archived.
 */
export function validateSupplierToCustomerConversion(params: {
  supplier: SupplierConversionCandidate;
}): ConversionValidationResult {
  const { supplier } = params;

  if (supplier.isArchived) {
    return {
      valid: false,
      error: 'Cannot convert an archived supplier to a customer.',
      code: 'SUPPLIER_ARCHIVED',
    };
  }

  return { valid: true };
}

/**
 * Unified validation dispatcher for role conversion
 */
export function validateRoleConversion(params: {
  role: 'CUSTOMER_TO_SUPPLIER' | 'SUPPLIER_TO_CUSTOMER';
  customer?: CustomerConversionCandidate;
  supplier?: SupplierConversionCandidate;
  activeSubCustomerCount?: number;
}): ConversionValidationResult {
  if (params.role === 'CUSTOMER_TO_SUPPLIER') {
    if (!params.customer) {
      return { valid: false, error: 'Customer is required for customer-to-supplier conversion.' };
    }
    return validateCustomerToSupplierConversion({
      customer: params.customer,
      activeSubCustomerCount: params.activeSubCustomerCount ?? 0,
    });
  } else {
    if (!params.supplier) {
      return { valid: false, error: 'Supplier is required for supplier-to-customer conversion.' };
    }
    return validateSupplierToCustomerConversion({
      supplier: params.supplier,
    });
  }
}

/**
 * Maps a customer ledger entry to a supplier ledger entry during conversion.
 * Guaranteed 100% preservation of:
 * - ID
 * - Amounts (paise)
 * - Dates / timestamps
 * - Types (YOU_GAVE, YOU_GOT, OPENING_BALANCE, REVERSAL)
 * - Descriptions, references, payment methods, attachments
 */
export function mapCustomerEntryToSupplierEntry<
  T extends ConversionEntryCandidate & { customerId?: string },
>(entry: T, targetSupplierId: string): Omit<T, 'customerId'> & { supplierId: string } {
  const { customerId: _, ...rest } = entry;
  const openingBalanceType =
    entry.entryType === 'OPENING_BALANCE'
      ? (entry.openingBalanceType ?? 'YOU_GAVE')
      : entry.openingBalanceType;
  return {
    ...rest,
    supplierId: targetSupplierId,
    openingBalanceType,
    currency: entry.currency || 'INR',
    description: entry.description ?? '',
    status: entry.status || 'POSTED',
  };
}

/**
 * Maps a supplier ledger entry to a customer ledger entry during reverse conversion.
 */
export function mapSupplierEntryToCustomerEntry<
  T extends ConversionEntryCandidate & { supplierId?: string },
>(entry: T, targetCustomerId: string): Omit<T, 'supplierId'> & { customerId: string } {
  const { supplierId: _, ...rest } = entry;
  const openingBalanceType =
    entry.entryType === 'OPENING_BALANCE'
      ? (entry.openingBalanceType ?? 'YOU_GOT')
      : entry.openingBalanceType;
  return {
    ...rest,
    customerId: targetCustomerId,
    openingBalanceType,
    currency: entry.currency || 'INR',
    description: entry.description ?? '',
    status: entry.status || 'POSTED',
  };
}

// Aliases matching prompt and explorer specs
export const mapCustomerToSupplier = mapCustomerEntryToSupplierEntry;
export const mapSupplierToCustomer = mapSupplierEntryToCustomerEntry;

/**
 * Pure verification of the mathematical invariant after role conversion.
 * Expects supplier.netBalanceMinor === -1 * customer.netBalanceMinor.
 */
export function verifyConversionBalanceInvariant(params: {
  customerBalance: CustomerBalanceSummary;
  supplierBalance: SupplierBalanceSummary;
}): { invariantPreserved: boolean; reason?: string } {
  const { customerBalance, supplierBalance } = params;

  if (customerBalance.totalGaveMinor !== supplierBalance.totalGaveMinor) {
    return {
      invariantPreserved: false,
      reason: `Total GAVE mismatch: customer=${customerBalance.totalGaveMinor}, supplier=${supplierBalance.totalGaveMinor}`,
    };
  }

  if (customerBalance.totalGotMinor !== supplierBalance.totalGotMinor) {
    return {
      invariantPreserved: false,
      reason: `Total GOT mismatch: customer=${customerBalance.totalGotMinor}, supplier=${supplierBalance.totalGotMinor}`,
    };
  }

  if (customerBalance.netBalanceMinor !== -supplierBalance.netBalanceMinor) {
    return {
      invariantPreserved: false,
      reason: `Net balance invariant failed: customer=${customerBalance.netBalanceMinor}, supplier=${supplierBalance.netBalanceMinor}`,
    };
  }

  return { invariantPreserved: true };
}
