import type { LedgerEntry } from '@tally-lake/contracts';

export interface CustomerBalanceSummary {
  openingBalanceMinor: number;
  totalGaveMinor: number;
  totalGotMinor: number;
  netBalanceMinor: number; // Positive = Customer owes us (Debit/Receivable), Negative = We owe customer (Credit/Advance)
  balanceType: 'RECEIVABLE' | 'ADVANCE' | 'SETTLED';
}

export interface EntryWithRunningBalance extends LedgerEntry {
  runningBalanceMinor: number;
}

/**
 * Calculate net customer balance from posted ledger entries.
 * Receivables rule:
 * Closing due = Opening due + You Gave - You Got
 */
export function calculateCustomerBalance(entries: LedgerEntry[]): CustomerBalanceSummary {
  let openingBalanceMinor = 0;
  let totalGaveMinor = 0;
  let totalGotMinor = 0;

  for (const entry of entries) {
    if (entry.status === 'REVERSED') continue;

    switch (entry.entryType) {
      case 'OPENING_BALANCE':
        openingBalanceMinor += entry.amountMinor;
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

  const netBalanceMinor = openingBalanceMinor + totalGaveMinor - totalGotMinor;

  let balanceType: CustomerBalanceSummary['balanceType'] = 'SETTLED';
  if (netBalanceMinor > 0) {
    balanceType = 'RECEIVABLE'; // Customer owes business
  } else if (netBalanceMinor < 0) {
    balanceType = 'ADVANCE'; // Customer has advance / overpaid
  }

  return {
    openingBalanceMinor,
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
  // Sort oldest first
  const sorted = [...entries].sort(
    (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
  );

  let currentBalance = 0;
  return sorted.map((entry) => {
    if (entry.status !== 'REVERSED') {
      if (entry.entryType === 'OPENING_BALANCE' || entry.entryType === 'YOU_GAVE') {
        currentBalance += entry.amountMinor;
      } else if (entry.entryType === 'YOU_GOT') {
        currentBalance -= entry.amountMinor;
      }
    }
    return {
      ...entry,
      runningBalanceMinor: currentBalance,
    };
  });
}
