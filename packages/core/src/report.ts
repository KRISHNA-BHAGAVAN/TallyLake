import type { LedgerEntry, SupplierLedgerEntry } from '@tally-lake/contracts';

export type ReportDatePreset =
  'ALL' | 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'SINGLE_DATE' | 'CUSTOM';

export type ReportEntryTypeFilter = 'ALL' | 'YOU_GAVE' | 'YOU_GOT';

export interface ReportFilterCriteria {
  datePreset: ReportDatePreset;
  startDate?: string | null; // 'YYYY-MM-DD'
  endDate?: string | null; // 'YYYY-MM-DD'
  entryType: ReportEntryTypeFilter;
  searchQuery?: string;
}

export interface ReportSummary {
  totalDebitMinor: number; // sum of YOU_GAVE
  totalCreditMinor: number; // sum of YOU_GOT
  netBalanceMinor: number; // absolute net balance
  entryCount: number;
  balanceLabel: string; // 'You will get' | 'You will give' | 'Settled up'
  balanceColorType: 'DEBIT' | 'CREDIT' | 'NEUTRAL';
}

/**
 * Formats a Date object into 'YYYY-MM-DD' in local time.
 */
export function toDateString(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Returns startDate and endDate strings ('YYYY-MM-DD') for a given preset.
 */
export function getDateRangeForPreset(
  preset: ReportDatePreset,
  referenceDate: Date = new Date()
): { startDate: string | null; endDate: string | null } {
  const ref = new Date(referenceDate);
  ref.setHours(0, 0, 0, 0);

  switch (preset) {
    case 'ALL':
      return { startDate: null, endDate: null };
    case 'TODAY': {
      const todayStr = toDateString(ref);
      return { startDate: todayStr, endDate: todayStr };
    }
    case 'THIS_WEEK': {
      const day = ref.getDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      const monday = new Date(ref);
      monday.setDate(ref.getDate() + diffToMonday);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      return { startDate: toDateString(monday), endDate: toDateString(sunday) };
    }
    case 'THIS_MONTH': {
      const firstDay = new Date(ref.getFullYear(), ref.getMonth(), 1);
      const lastDay = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
      return { startDate: toDateString(firstDay), endDate: toDateString(lastDay) };
    }
    case 'SINGLE_DATE': {
      const singleStr = toDateString(ref);
      return { startDate: singleStr, endDate: singleStr };
    }
    case 'CUSTOM':
    default:
      return { startDate: null, endDate: null };
  }
}

/**
 * Filters ledger entries according to criteria:
 * - Omits REVERSED entries
 * - Matches date boundaries
 * - Matches entry type (ALL / YOU_GAVE / YOU_GOT)
 * - Matches search query against description, reference, or amount
 */
export function filterReportEntries<T extends LedgerEntry | SupplierLedgerEntry>(
  entries: T[],
  criteria: ReportFilterCriteria,
  partyType: 'CUSTOMER' | 'SUPPLIER'
): T[] {
  return entries.filter((entry) => {
    // 1. Skip reversed entries from report table
    if (entry.status === 'REVERSED') return false;

    // 2. Date filtering
    if (criteria.startDate || criteria.endDate) {
      const d = new Date(entry.occurredAt);
      if (!Number.isNaN(d.getTime())) {
        const entryDate = toDateString(d);
        if (criteria.startDate && entryDate < criteria.startDate) return false;
        if (criteria.endDate && entryDate > criteria.endDate) return false;
      }
    }

    // 3. Entry type filtering
    if (criteria.entryType !== 'ALL') {
      const isGave =
        entry.entryType === 'YOU_GAVE' ||
        (entry.entryType === 'OPENING_BALANCE' &&
          (partyType === 'CUSTOMER'
            ? (entry as any).openingBalanceType !== 'YOU_GOT'
            : (entry as any).openingBalanceType === 'YOU_GAVE'));

      const isGot =
        entry.entryType === 'YOU_GOT' ||
        (entry.entryType === 'OPENING_BALANCE' &&
          (partyType === 'CUSTOMER'
            ? (entry as any).openingBalanceType === 'YOU_GOT'
            : (entry as any).openingBalanceType !== 'YOU_GAVE'));

      if (criteria.entryType === 'YOU_GAVE' && !isGave) return false;
      if (criteria.entryType === 'YOU_GOT' && !isGot) return false;
    }

    // 4. Search query filtering
    if (criteria.searchQuery && criteria.searchQuery.trim().length > 0) {
      const q = criteria.searchQuery.trim().toLowerCase();
      const desc = (entry.description || '').toLowerCase();
      const ref = (entry.reference || '').toLowerCase();
      const rupees = (entry.amountMinor / 100).toString();
      const match = desc.includes(q) || ref.includes(q) || rupees.includes(q);
      if (!match) return false;
    }

    return true;
  });
}

/**
 * Calculates report summary metrics matching Khatabook/TallyLake:
 * - Total Debit(-) Paired with You Gave
 * - Total Credit(+) Paired with You Got
 * - Net Balance with absolute amount and dynamic balance label
 */
export function calculateReportSummary<T extends LedgerEntry | SupplierLedgerEntry>(
  entries: T[],
  partyType: 'CUSTOMER' | 'SUPPLIER'
): ReportSummary {
  let totalDebitMinor = 0;
  let totalCreditMinor = 0;

  for (const entry of entries) {
    if (entry.status === 'REVERSED') continue;

    const isGave =
      entry.entryType === 'YOU_GAVE' ||
      (entry.entryType === 'OPENING_BALANCE' &&
        (partyType === 'CUSTOMER'
          ? (entry as any).openingBalanceType !== 'YOU_GOT'
          : (entry as any).openingBalanceType === 'YOU_GAVE'));

    const isGot =
      entry.entryType === 'YOU_GOT' ||
      (entry.entryType === 'OPENING_BALANCE' &&
        (partyType === 'CUSTOMER'
          ? (entry as any).openingBalanceType === 'YOU_GOT'
          : (entry as any).openingBalanceType !== 'YOU_GAVE'));

    if (isGave) {
      totalDebitMinor += entry.amountMinor;
    } else if (isGot) {
      totalCreditMinor += entry.amountMinor;
    }
  }

  const diff = totalDebitMinor - totalCreditMinor;
  const netBalanceMinor = Math.abs(diff);

  let balanceLabel = 'Settled up';
  let balanceColorType: 'DEBIT' | 'CREDIT' | 'NEUTRAL' = 'NEUTRAL';

  if (partyType === 'CUSTOMER') {
    if (diff > 0) {
      balanceLabel = 'You will get';
      balanceColorType = 'DEBIT';
    } else if (diff < 0) {
      balanceLabel = 'You will give';
      balanceColorType = 'CREDIT';
    }
  } else {
    // Supplier: Debit (You Gave) > Credit (You Got) means we paid advance -> You will get
    if (diff > 0) {
      balanceLabel = 'You will get';
      balanceColorType = 'DEBIT'; // Red in supplier_report_option_view.jpeg
    } else if (diff < 0) {
      balanceLabel = 'You will give';
      balanceColorType = 'CREDIT';
    }
  }

  return {
    totalDebitMinor,
    totalCreditMinor,
    netBalanceMinor,
    entryCount: entries.filter((e) => e.status !== 'REVERSED').length,
    balanceLabel,
    balanceColorType,
  };
}
