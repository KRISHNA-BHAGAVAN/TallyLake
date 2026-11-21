import type { LedgerEntry, SupplierLedgerEntry, SupplierBalance } from '@tally-lake/contracts';

export interface CustomerBalanceSummary {
  openingBalanceMinor: number;
  openingReceivableMinor: number;
  openingAdvanceMinor: number;
  totalGaveMinor: number;
  totalGotMinor: number;
  netBalanceMinor: number; // Positive = Customer owes us (Debit/Receivable), Negative = We owe customer (Credit/Advance)
  balanceType: 'RECEIVABLE' | 'ADVANCE' | 'SETTLED';
}

export interface EntryWithRunningBalance extends LedgerEntry {
  runningBalanceMinor: number;
}

export type SupplierBalanceSummary = SupplierBalance;

export interface SupplierEntryWithRunningBalance extends SupplierLedgerEntry {
  runningBalanceMinor: number;
}

/**
 * Calculate net customer balance from posted ledger entries.
 * Receivables rule:
 * Closing due = Opening due + You Gave - You Got
 */
export function calculateCustomerBalance(entries: LedgerEntry[]): CustomerBalanceSummary {
  let openingReceivableMinor = 0;
  let openingAdvanceMinor = 0;
  let totalGaveMinor = 0;
  let totalGotMinor = 0;

  for (const entry of entries) {
    if (entry.status === 'REVERSED') continue;

    switch (entry.entryType) {
      case 'OPENING_BALANCE':
        if (entry.openingBalanceType === 'YOU_GOT') {
          openingAdvanceMinor += entry.amountMinor;
        } else {
          // Defaults to YOU_GAVE (receivable/debt) if undefined or null
          openingReceivableMinor += entry.amountMinor;
        }
        break;
      case 'YOU_GAVE':
        totalGaveMinor += entry.amountMinor;
        break;
      case 'YOU_GOT':
        totalGotMinor += entry.amountMinor;
        break;
      case 'REVERSAL':
        // Reversals can either cancel a GAVE or a GOT depending on the reversed entry
        // If an entry is marked REVERSED, it is ignored above.
        break;
    }
  }

  const openingBalanceMinor = openingReceivableMinor - openingAdvanceMinor;
  const netBalanceMinor = openingBalanceMinor + totalGaveMinor - totalGotMinor;

  let balanceType: CustomerBalanceSummary['balanceType'] = 'SETTLED';
  if (netBalanceMinor > 0) {
    balanceType = 'RECEIVABLE'; // Customer owes business
  } else if (netBalanceMinor < 0) {
    balanceType = 'ADVANCE'; // Customer has advance / overpaid
  }

  return {
    openingBalanceMinor,
    openingReceivableMinor,
    openingAdvanceMinor,
    totalGaveMinor,
    totalGotMinor,
    netBalanceMinor,
    balanceType,
  };
}

/**
 * Computes chronological running balance for an ordered list of entries
 * (oldest to newest).
 */
export function calculateRunningBalances(entries: LedgerEntry[]): EntryWithRunningBalance[] {
  // Sort oldest first with deterministic tie-breaker
  const sorted = [...entries].sort((a, b) => {
    const timeA = new Date(a.occurredAt).getTime();
    const timeB = new Date(b.occurredAt).getTime();
    const safeTimeA = Number.isNaN(timeA) ? 0 : timeA;
    const safeTimeB = Number.isNaN(timeB) ? 0 : timeB;
    if (safeTimeA !== safeTimeB) {
      return safeTimeA - safeTimeB;
    }
    return (a.id || '').localeCompare(b.id || '');
  });

  let currentBalance = 0;
  return sorted.map((entry) => {
    if (entry.status !== 'REVERSED') {
      const isCredit =
        entry.entryType === 'YOU_GOT' ||
        (entry.entryType === 'OPENING_BALANCE' && entry.openingBalanceType === 'YOU_GOT');

      if (isCredit) {
        currentBalance -= entry.amountMinor;
      } else if (entry.entryType === 'YOU_GAVE' || entry.entryType === 'OPENING_BALANCE') {
        currentBalance += entry.amountMinor;
      }
    }
    return {
      ...entry,
      runningBalanceMinor: currentBalance,
    };
  });
}

/**
 * Calculate net supplier balance from posted supplier ledger entries.
 * Payables rule:
 * Closing due = Opening due + You Got - You Gave
 * Net balance sign convention:
 * > 0: Merchant owes supplier ("You will give", PAYABLE)
 * < 0: Supplier owes merchant ("You will get", ADVANCE)
 * = 0: Settled ("SETTLED")
 */
export function calculateSupplierBalance(entries: SupplierLedgerEntry[]): SupplierBalance {
  let openingPayableMinor = 0;
  let openingAdvanceMinor = 0;
  let totalGotMinor = 0;
  let totalGaveMinor = 0;

  for (const entry of entries) {
    if (entry.status === 'REVERSED') continue;

    switch (entry.entryType) {
      case 'OPENING_BALANCE':
        if (entry.openingBalanceType === 'YOU_GAVE') {
          // Merchant paid advance previously
          openingAdvanceMinor += entry.amountMinor;
        } else {
          // Defaults to YOU_GOT (payable debt owed to supplier)
          openingPayableMinor += entry.amountMinor;
        }
        break;
      case 'YOU_GOT':
        // Goods/services received on credit -> increases debt
        totalGotMinor += entry.amountMinor;
        break;
      case 'YOU_GAVE':
        // Payment made to supplier -> decreases debt
        totalGaveMinor += entry.amountMinor;
        break;
      case 'REVERSAL':
        // Reversal rows are ignored if status === 'REVERSED'
        break;
    }
  }

  const openingBalanceMinor = openingPayableMinor - openingAdvanceMinor;
  const netBalanceMinor = openingBalanceMinor + totalGotMinor - totalGaveMinor;

  let balanceType: SupplierBalance['balanceType'] = 'SETTLED';
  if (netBalanceMinor > 0) {
    balanceType = 'PAYABLE';
  } else if (netBalanceMinor < 0) {
    balanceType = 'ADVANCE';
  }

  return {
    openingBalanceMinor,
    openingPayableMinor,
    openingAdvanceMinor,
    totalGotMinor,
    totalGaveMinor,
    netBalanceMinor,
    balanceType,
  };
}

/**
 * Computes chronological running balance for an ordered list of supplier entries
 * (oldest to newest).
 */
export function calculateSupplierRunningBalances(
  entries: SupplierLedgerEntry[]
): SupplierEntryWithRunningBalance[] {
  // Sort oldest first with deterministic tie-breaker
  const sorted = [...entries].sort((a, b) => {
    const timeA = new Date(a.occurredAt).getTime();
    const timeB = new Date(b.occurredAt).getTime();
    const safeTimeA = Number.isNaN(timeA) ? 0 : timeA;
    const safeTimeB = Number.isNaN(timeB) ? 0 : timeB;
    if (safeTimeA !== safeTimeB) {
      return safeTimeA - safeTimeB;
    }
    return (a.id || '').localeCompare(b.id || '');
  });

  let currentBalance = 0;
  return sorted.map((entry) => {
    if (entry.status !== 'REVERSED') {
      const isPayableIncrease =
        entry.entryType === 'YOU_GOT' ||
        (entry.entryType === 'OPENING_BALANCE' && entry.openingBalanceType !== 'YOU_GAVE');

      if (isPayableIncrease) {
        currentBalance += entry.amountMinor;
      } else if (
        entry.entryType === 'YOU_GAVE' ||
        (entry.entryType === 'OPENING_BALANCE' && entry.openingBalanceType === 'YOU_GAVE')
      ) {
        currentBalance -= entry.amountMinor;
      }
    }
    return {
      ...entry,
      runningBalanceMinor: currentBalance,
    };
  });
}

/**
 * Aggregate summary across all suppliers for business dashboard / supplier list header
 */
export interface SuppliersAggregateSummary {
  totalYouWillGiveMinor: number; // Sum of positive supplier balances (we owe them)
  totalYouWillGetMinor: number; // Sum of negative supplier balances as absolute positive (they owe us)
  netPayableMinor: number; // totalYouWillGiveMinor - totalYouWillGetMinor
}

export function calculateSuppliersAggregateSummary(
  balances: Array<{ netBalanceMinor: number }>
): SuppliersAggregateSummary {
  let totalYouWillGiveMinor = 0;
  let totalYouWillGetMinor = 0;

  for (const b of balances) {
    if (b.netBalanceMinor > 0) {
      totalYouWillGiveMinor += b.netBalanceMinor;
    } else if (b.netBalanceMinor < 0) {
      totalYouWillGetMinor += Math.abs(b.netBalanceMinor);
    }
  }

  return {
    totalYouWillGiveMinor,
    totalYouWillGetMinor,
    netPayableMinor: totalYouWillGiveMinor - totalYouWillGetMinor,
  };
}

/**
 * Aggregate summary across all customers for business dashboard / customer list header
 */
export interface CustomersAggregateSummary {
  totalYouWillGiveMinor: number; // Sum of negative customer balances (advances owed to customers)
  totalYouWillGetMinor: number; // Sum of positive customer balances (receivable debt due from customers)
  netReceivableMinor: number; // totalYouWillGetMinor - totalYouWillGiveMinor
}

export function calculateCustomersAggregateSummary(
  balances: Array<{ netBalanceMinor: number }>
): CustomersAggregateSummary {
  let totalYouWillGiveMinor = 0;
  let totalYouWillGetMinor = 0;

  for (const b of balances) {
    if (b.netBalanceMinor > 0) {
      totalYouWillGetMinor += b.netBalanceMinor;
    } else if (b.netBalanceMinor < 0) {
      totalYouWillGiveMinor += Math.abs(b.netBalanceMinor);
    }
  }

  return {
    totalYouWillGiveMinor,
    totalYouWillGetMinor,
    netReceivableMinor: totalYouWillGetMinor - totalYouWillGiveMinor,
  };
}

/**
 * Formats relative timestamp according to standard Khata convention:
 * Today, Yesterday, X days ago, X weeks ago, X months ago, X years ago.
 */
export function formatRelativeRecency(
  dateStr: string | null | undefined,
  now: Date = new Date()
): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';

  const dMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const nowMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round(
    (nowMidnight.getTime() - dMidnight.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 14) return `${diffDays} days ago`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffDays < 30) return `${diffWeeks} ${diffWeeks === 1 ? 'week' : 'weeks'} ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths} ${diffMonths === 1 ? 'month' : 'months'} ago`;
  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears} ${diffYears === 1 ? 'year' : 'years'} ago`;
}
