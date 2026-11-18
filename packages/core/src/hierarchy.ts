export interface CustomerHierarchyNode {
  id: string;
  businessId: string;
  parentCustomerId?: string | null;
  isArchived?: boolean;
}

export interface SubCustomerBalanceInfo {
  customerId: string;
  name: string;
  outstandingBalanceMinor: number;
}

export interface HierarchyValidationResult {
  valid: boolean;
  error?: string;
}

export interface CalculateParentConsolidatedSummaryParams {
  parentOwnBalanceMinor?: number;
  parentBalanceMinor?: number;
  subCustomers?: SubCustomerBalanceInfo[];
  subCustomerBalancesMinor?: number[];
  unallocatedCreditsMinor?: number;
}

export interface ParentConsolidatedSummary {
  parentOwnBalanceMinor: number;
  subCustomers: SubCustomerBalanceInfo[];
  subCustomersGrossOutstandingMinor: number;
  grossConsolidatedOutstandingMinor: number;
  unallocatedCreditsMinor: number;
  netConsolidatedDueMinor: number; // Signed: >0 receivable, <0 advance, 0 settled
  netConsolidatedAdvanceMinor: number; // Math.max(0, -netConsolidatedDueMinor)
  balanceType: 'RECEIVABLE' | 'ADVANCE' | 'SETTLED';
}

/**
 * Validates whether a customer can be linked to a new parent.
 * Rules:
 * 1. Customer cannot become its own parent.
 * 2. Parent must belong to the same business and have valid businessId.
 * 3. Parent cannot be archived.
 * 4. Parent must have parentCustomerId === null (only 1 level deep).
 * 5. Customer being converted cannot have sub-customers of its own.
 */
export function validateHierarchyAssignment(params: {
  customer: CustomerHierarchyNode;
  targetParent: CustomerHierarchyNode | null;
  existingSubCustomersOfCustomer?: CustomerHierarchyNode[];
}): HierarchyValidationResult {
  const { customer, targetParent, existingSubCustomersOfCustomer = [] } = params;

  // Making independent is always allowed as long as tenant matches
  if (!targetParent) {
    return { valid: true };
  }

  if (customer.id === targetParent.id) {
    return { valid: false, error: 'A customer cannot be its own parent.' };
  }

  if (
    !customer.businessId ||
    !targetParent.businessId ||
    customer.businessId !== targetParent.businessId
  ) {
    return { valid: false, error: 'Parent and child must belong to the same business.' };
  }

  // Check if targetParent is already a sub-customer
  if (targetParent.parentCustomerId) {
    return {
      valid: false,
      error: 'Target parent is already a sub-customer. Only 1-level hierarchy allowed.',
    };
  }

  // Check if targetParent is archived
  if (targetParent.isArchived) {
    return {
      valid: false,
      error: 'Target parent is archived and cannot accept sub-customers.',
    };
  }

  // Check if customer being converted already has sub-customers
  if (existingSubCustomersOfCustomer && existingSubCustomersOfCustomer.length > 0) {
    return {
      valid: false,
      error: 'Cannot convert customer that already has sub-customers. Reassign its children first.',
    };
  }

  return { valid: true };
}

/**
 * Computes consolidated parent balance:
 * Gross consolidated outstanding = Parent ledger outstanding + sum(Sub-customers' outstandings)
 * Net consolidated due = Gross consolidated outstanding - Unallocated parent-level credits (signed integer)
 */
export function calculateParentConsolidatedSummary(
  params: CalculateParentConsolidatedSummaryParams
): ParentConsolidatedSummary {
  const parentOwnBalanceMinor = params.parentOwnBalanceMinor ?? params.parentBalanceMinor ?? 0;

  const subCustomers = params.subCustomers ?? [];

  const subCustomersGrossOutstandingMinor = params.subCustomerBalancesMinor
    ? params.subCustomerBalancesMinor.reduce((sum, b) => sum + b, 0)
    : subCustomers.reduce((sum, sc) => sum + sc.outstandingBalanceMinor, 0);

  const unallocatedCreditsMinor = params.unallocatedCreditsMinor ?? 0;

  const grossConsolidatedOutstandingMinor =
    parentOwnBalanceMinor + subCustomersGrossOutstandingMinor;

  // Signed integer invariant: NOT clamped to 0
  const netConsolidatedDueMinor = grossConsolidatedOutstandingMinor - unallocatedCreditsMinor;

  const netConsolidatedAdvanceMinor = Math.max(0, -netConsolidatedDueMinor);

  let balanceType: ParentConsolidatedSummary['balanceType'] = 'SETTLED';
  if (netConsolidatedDueMinor > 0) {
    balanceType = 'RECEIVABLE';
  } else if (netConsolidatedDueMinor < 0) {
    balanceType = 'ADVANCE';
  }

  return {
    parentOwnBalanceMinor,
    subCustomers,
    subCustomersGrossOutstandingMinor,
    grossConsolidatedOutstandingMinor,
    unallocatedCreditsMinor,
    netConsolidatedDueMinor,
    netConsolidatedAdvanceMinor,
    balanceType,
  };
}
