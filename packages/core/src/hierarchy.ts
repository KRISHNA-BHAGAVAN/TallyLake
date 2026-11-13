export interface CustomerHierarchyNode {
  id: string;
  businessId: string;
  parentCustomerId?: string | null;
}

export interface SubCustomerBalanceInfo {
  customerId: string;
  name: string;
  outstandingBalanceMinor: number;
}

export interface ParentConsolidatedSummary {
  parentOwnBalanceMinor: number;
  subCustomers: SubCustomerBalanceInfo[];
  subCustomersGrossOutstandingMinor: number;
  grossConsolidatedOutstandingMinor: number;
  unallocatedCreditsMinor: number;
  netConsolidatedDueMinor: number;
}

/**
 * Validates whether a customer can be linked to a new parent.
 * Rules:
 * 1. Customer cannot become its own parent.
 * 2. Parent must have parentCustomerId === null (only 1 level deep).
 * 3. Customer being converted cannot have sub-customers of its own.
 */
export function validateHierarchyAssignment(params: {
  customer: CustomerHierarchyNode;
  targetParent: CustomerHierarchyNode | null;
  existingSubCustomersOfCustomer: CustomerHierarchyNode[];
}): { valid: boolean; error?: string } {
  const { customer, targetParent, existingSubCustomersOfCustomer } = params;

  // Making independent is always allowed as long as tenant matches
  if (!targetParent) {
    return { valid: true };
  }

  if (customer.id === targetParent.id) {
    return { valid: false, error: 'A customer cannot be its own parent.' };
  }

  if (customer.businessId !== targetParent.businessId) {
    return { valid: false, error: 'Parent and child must belong to the same business.' };
  }

  // Check if targetParent is already a sub-customer
  if (targetParent.parentCustomerId) {
    return {
      valid: false,
      error: 'Target parent is already a sub-customer. Only 1-level hierarchy allowed.',
    };
  }

  // Check if customer being converted already has sub-customers
  if (existingSubCustomersOfCustomer.length > 0) {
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
 * Net consolidated due = Gross consolidated outstanding - Unallocated parent-level credits
 */
export function calculateParentConsolidatedSummary(params: {
  parentOwnBalanceMinor: number;
  subCustomers: SubCustomerBalanceInfo[];
  unallocatedCreditsMinor: number;
}): ParentConsolidatedSummary {
  const { parentOwnBalanceMinor, subCustomers, unallocatedCreditsMinor } = params;

  const subCustomersGrossOutstandingMinor = subCustomers.reduce(
    (sum, sc) => sum + sc.outstandingBalanceMinor,
    0
  );

  const grossConsolidatedOutstandingMinor =
    parentOwnBalanceMinor + subCustomersGrossOutstandingMinor;

  const netConsolidatedDueMinor = Math.max(
    0,
    grossConsolidatedOutstandingMinor - unallocatedCreditsMinor
  );

  return {
    parentOwnBalanceMinor,
    subCustomers,
    subCustomersGrossOutstandingMinor,
    grossConsolidatedOutstandingMinor,
    unallocatedCreditsMinor,
    netConsolidatedDueMinor,
  };
}
