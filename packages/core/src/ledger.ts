import type { LedgerEntry } from '@tally-lake/contracts';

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
