import type { LedgerEntry } from '../../packages/contracts/src/ledger';

export interface CashTransaction {
  id: string;
  businessId: string;
  type: 'CASH_IN' | 'CASH_OUT';
  amountMinor: number;
  occurredAt: string;
  category?: string;
  contactName?: string;
  notes?: string;
}

export interface RunningCashTransaction extends CashTransaction {
  runningCashMinor: number;
}

export function calculateCashbookSummary(transactions: CashTransaction[]): {
  totalInMinor: number;
  totalOutMinor: number;
  netCashBalanceMinor: number;
  runningTransactions: RunningCashTransaction[];
} {
  const sorted = [...transactions].sort(
    (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
  );

  let totalInMinor = 0;
  let totalOutMinor = 0;
  let running = 0;

  const runningTransactions: RunningCashTransaction[] = sorted.map((tx) => {
    if (tx.type === 'CASH_IN') {
      totalInMinor += tx.amountMinor;
      running += tx.amountMinor;
    } else {
      totalOutMinor += tx.amountMinor;
      running -= tx.amountMinor;
    }
    return {
      ...tx,
      runningCashMinor: running,
    };
  });

  return {
    totalInMinor,
    totalOutMinor,
    netCashBalanceMinor: totalInMinor - totalOutMinor,
    runningTransactions,
  };
}

export interface BusinessExpense {
  id: string;
  businessId: string;
  category: 'RENT' | 'TRANSPORT' | 'UTILITIES' | 'TEA_SNACKS' | 'WAGES' | 'OTHER';
  amountMinor: number;
  expenseDate: string;
  paymentMethod: 'CASH' | 'UPI' | 'BANK';
  notes?: string;
}

export function aggregateExpensesByCategory(expenses: BusinessExpense[]): {
  categoryTotals: Record<string, number>;
  totalExpenseMinor: number;
} {
  const categoryTotals: Record<string, number> = {};
  let totalExpenseMinor = 0;

  for (const exp of expenses) {
    totalExpenseMinor += exp.amountMinor;
    categoryTotals[exp.category] = (categoryTotals[exp.category] || 0) + exp.amountMinor;
  }

  return { categoryTotals, totalExpenseMinor };
}

export function normalizeIndianPhoneNumber(rawPhone: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return { valid: false, error: 'Phone number is required.' };
  }

  const cleaned = rawPhone.replace(/[\s\-().]/g, '');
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

  if (!/^[6-9]\d{9}$/.test(tenDigitNumber)) {
    return { valid: false, error: 'Indian mobile numbers must start with 6, 7, 8, or 9.' };
  }

  return {
    valid: true,
    normalized: `+91${tenDigitNumber}`,
  };
}

export function createMockLedgerEntry(params: {
  id?: string;
  businessId?: string;
  customerId: string;
  entryType: 'YOU_GAVE' | 'YOU_GOT' | 'OPENING_BALANCE' | 'REVERSAL';
  amountMinor: number;
  occurredAt?: string;
  status?: 'POSTED' | 'REVERSED';
  description?: string;
  paymentMethod?: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'OTHER' | null;
  reference?: string | null;
}): LedgerEntry {
  return {
    id: params.id || crypto.randomUUID(),
    businessId: params.businessId || '11111111-1111-4111-8111-111111111111',
    customerId: params.customerId,
    entryType: params.entryType,
    amountMinor: params.amountMinor,
    currency: 'INR',
    occurredAt: params.occurredAt || '2026-11-01T00:00:00Z',
    dueDate: null,
    description: params.description || '',
    paymentMethod: params.paymentMethod ?? null,
    reference: params.reference ?? null,
    attachmentUri: null,
    status: params.status || 'POSTED',
    reversalOfId: null,
    reversalReason: null,
    createdByUserId: null,
    createdAt: params.occurredAt || '2026-11-01T00:00:00Z',
    updatedAt: params.occurredAt || '2026-11-01T00:00:00Z',
  };
}
