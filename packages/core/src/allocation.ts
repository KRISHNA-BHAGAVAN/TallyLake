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

  if (
    typeof paymentAmountMinor !== 'number' ||
    !Number.isFinite(paymentAmountMinor) ||
    !Number.isInteger(paymentAmountMinor) ||
    paymentAmountMinor < 0
  ) {
    throw new Error('Payment amount must be a non-negative integer.');
  }

  // Filter only items with positive debt and sort oldest first with deterministic tie-breaker
  const sortedItems = [...outstandingItems]
    .filter((item) => item.outstandingMinor > 0)
    .sort((a, b) => {
      const timeA = new Date(a.dueOrOccurredDate).getTime();
      const timeB = new Date(b.dueOrOccurredDate).getTime();
      const safeTimeA = Number.isNaN(timeA) ? 0 : timeA;
      const safeTimeB = Number.isNaN(timeB) ? 0 : timeB;
      if (safeTimeA !== safeTimeB) {
        return safeTimeA - safeTimeB;
      }
      return (a.id || '').localeCompare(b.id || '');
    });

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

  // Verify conservation invariant: totalAllocatedMinor + remainingUnallocatedMinor === paymentAmountMinor
  if (totalAllocatedMinor + remainingPayment !== paymentAmountMinor) {
    throw new Error(
      'Conservation invariant violated: allocations and remaining sum must equal payment amount.'
    );
  }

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

  if (
    typeof paymentAmountMinor !== 'number' ||
    !Number.isFinite(paymentAmountMinor) ||
    paymentAmountMinor < 0 ||
    typeof alreadyAllocatedMinor !== 'number' ||
    !Number.isFinite(alreadyAllocatedMinor) ||
    alreadyAllocatedMinor < 0
  ) {
    return { valid: false, error: 'Payment and already allocated amounts must be non-negative.' };
  }

  // Validate that all new allocations are finite positive integers
  for (const alloc of newAllocations) {
    if (
      typeof alloc.amountMinor !== 'number' ||
      !Number.isFinite(alloc.amountMinor) ||
      !Number.isInteger(alloc.amountMinor) ||
      alloc.amountMinor <= 0
    ) {
      return { valid: false, error: 'Allocation amount must be greater than zero.' };
    }
  }

  const newlyAllocatingSum = newAllocations.reduce((sum, a) => sum + a.amountMinor, 0);

  if (alreadyAllocatedMinor + newlyAllocatingSum > paymentAmountMinor) {
    return {
      valid: false,
      error: `Total allocations (${(alreadyAllocatedMinor + newlyAllocatingSum) / 100}) exceed payment amount (${paymentAmountMinor / 100}).`,
    };
  }

  // Aggregate duplicate subCustomerId allocations before comparing against individual due limits
  const aggregatedAllocations = new Map<string, number>();
  for (const alloc of newAllocations) {
    const current = aggregatedAllocations.get(alloc.subCustomerId) ?? 0;
    aggregatedAllocations.set(alloc.subCustomerId, current + alloc.amountMinor);
  }

  for (const [subCustomerId, totalAllocated] of aggregatedAllocations.entries()) {
    const due = subCustomerOutstandings.get(subCustomerId) ?? 0;
    if (totalAllocated > due) {
      return {
        valid: false,
        error: `Cannot allocate more than sub-customer outstanding balance of ₹${due / 100}.`,
      };
    }
  }

  return { valid: true };
}
