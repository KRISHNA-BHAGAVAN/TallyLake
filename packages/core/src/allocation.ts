export interface OutstandingBillItem {
  id: string; // ledger entry id or subCustomerId
  subCustomerId: string;
  subCustomerName?: string;
  dueOrOccurredDate: string; // ISO date string
  outstandingMinor: number;
}

export interface ProposedAllocation {
  subCustomerId: string;
  amountMinor: number;
}

export interface AllocationResult {
  allocations: ProposedAllocation[];
  totalAllocatedMinor: number;
  remainingUnallocatedMinor: number;
}

/**
 * Oldest-outstanding-first payment allocation algorithm.
 * Applies payment to oldest outstanding debts first, until payment is exhausted.
 */
export function allocatePaymentOldestFirst(params: {
  paymentAmountMinor: number;
  outstandingItems: OutstandingBillItem[];
}): AllocationResult {
  const { paymentAmountMinor, outstandingItems } = params;

  // Filter only items with positive debt and sort oldest first
  const sortedItems = [...outstandingItems]
    .filter((item) => item.outstandingMinor > 0)
    .sort(
      (a, b) => new Date(a.dueOrOccurredDate).getTime() - new Date(b.dueOrOccurredDate).getTime()
    );

  let remainingPayment = paymentAmountMinor;
  const allocationsMap = new Map<string, number>();

  for (const item of sortedItems) {
    if (remainingPayment <= 0) break;

    const allocAmount = Math.min(remainingPayment, item.outstandingMinor);
    const current = allocationsMap.get(item.subCustomerId) || 0;
    allocationsMap.set(item.subCustomerId, current + allocAmount);
    remainingPayment -= allocAmount;
  }

  const allocations: ProposedAllocation[] = Array.from(allocationsMap.entries()).map(
    ([subCustomerId, amountMinor]) => ({
      subCustomerId,
      amountMinor,
    })
  );

  const totalAllocatedMinor = paymentAmountMinor - remainingPayment;

  return {
    allocations,
    totalAllocatedMinor,
    remainingUnallocatedMinor: remainingPayment,
  };
}

/**
 * Validates manual payment allocations against payment amount and sub-customer dues.
 */
export function validateManualAllocations(params: {
  paymentAmountMinor: number;
  alreadyAllocatedMinor: number;
  newAllocations: ProposedAllocation[];
  subCustomerOutstandings: Map<string, number>;
}): { valid: boolean; error?: string } {
  const { paymentAmountMinor, alreadyAllocatedMinor, newAllocations, subCustomerOutstandings } =
    params;

  const newlyAllocatingSum = newAllocations.reduce((sum, a) => sum + a.amountMinor, 0);

  if (alreadyAllocatedMinor + newlyAllocatingSum > paymentAmountMinor) {
    return {
      valid: false,
      error: `Total allocations (${(alreadyAllocatedMinor + newlyAllocatingSum) / 100}) exceed payment amount (${paymentAmountMinor / 100}).`,
    };
  }

  for (const alloc of newAllocations) {
    if (alloc.amountMinor <= 0) {
      return { valid: false, error: 'Allocation amount must be greater than zero.' };
    }
    const due = subCustomerOutstandings.get(alloc.subCustomerId) ?? 0;
    if (alloc.amountMinor > due) {
      return {
        valid: false,
        error: `Cannot allocate more than sub-customer outstanding balance of ₹${due / 100}.`,
      };
    }
  }

  return { valid: true };
}
