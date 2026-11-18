import * as SQLite from 'expo-sqlite';
import { getLocalDb, enqueueOutbox } from './sqlite';
import { generateUUID } from '../utils/uuid';
import {
  Customer,
  LedgerEntry,
  Payment,
  PaymentAllocation,
  Invoice,
  InvoiceItem,
  InventoryItem,
  StockMovement,
} from '@tally-lake/contracts';
import {
  calculateCustomerBalance,
  calculateRunningBalances,
  calculateParentConsolidatedSummary,
  validateHierarchyAssignment,
} from '@tally-lake/core';

// ================= CUSTOMERS =================

export async function getLocalCustomers(
  businessId: string
): Promise<Array<Customer & { balance: any }>> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM customers WHERE business_id = ? AND is_archived = 0 ORDER BY name ASC`,
    [businessId]
  );

  const result = [];
  for (const row of rows) {
    const entries = await getLocalLedger(row.id);
    const balance = calculateCustomerBalance(entries);
    result.push({
      id: row.id,
      businessId: row.business_id,
      name: row.name,
      phone: row.phone,
      address: row.address,
      email: row.email,
      notes: row.notes,
      parentCustomerId: row.parent_customer_id,
      isArchived: row.is_archived === 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      balance,
    });
  }
  return result;
}

export async function getLocalCustomerById(customerId: string): Promise<Customer | null> {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<any>(`SELECT * FROM customers WHERE id = ?`, [customerId]);
  if (!row) return null;
  return {
    id: row.id,
    businessId: row.business_id,
    name: row.name,
    phone: row.phone,
    address: row.address,
    email: row.email,
    notes: row.notes,
    parentCustomerId: row.parent_customer_id,
    isArchived: row.is_archived === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function saveLocalCustomer(
  dbOrCustomer: SQLite.SQLiteDatabase | Customer,
  customerOrOpeningMinor?: Customer | number,
  openingMinorOrType?: number | ('YOU_GAVE' | 'YOU_GOT'),
  maybeType?: 'YOU_GAVE' | 'YOU_GOT'
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let customer: Customer;
  let openingBalanceMinor = 0;
  let openingBalanceType: 'YOU_GAVE' | 'YOU_GOT' = 'YOU_GAVE';

  if ('execAsync' in dbOrCustomer) {
    db = dbOrCustomer as SQLite.SQLiteDatabase;
    customer = customerOrOpeningMinor as Customer;
    openingBalanceMinor = typeof openingMinorOrType === 'number' ? openingMinorOrType : 0;
    openingBalanceType = maybeType ?? 'YOU_GAVE';
  } else {
    db = await getLocalDb();
    customer = dbOrCustomer as Customer;
    openingBalanceMinor = typeof customerOrOpeningMinor === 'number' ? customerOrOpeningMinor : 0;
    openingBalanceType = (openingMinorOrType as 'YOU_GAVE' | 'YOU_GOT') ?? 'YOU_GAVE';
  }

  await db.runAsync(
    `INSERT OR REPLACE INTO customers (id, business_id, name, phone, address, email, notes, parent_customer_id, opening_balance_type, is_archived, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      customer.id,
      customer.businessId,
      customer.name,
      customer.phone ?? null,
      customer.address ?? null,
      customer.email ?? null,
      customer.notes ?? null,
      customer.parentCustomerId ?? null,
      openingBalanceMinor > 0 ? openingBalanceType : null,
      customer.isArchived ? 1 : 0,
      customer.createdAt,
      customer.updatedAt,
    ]
  );

  // Enqueue to outbox
  await enqueueOutbox('CUSTOMER', customer.id, 'INSERT', customer as any);

  // If opening balance > 0, create opening balance entry
  if (openingBalanceMinor > 0) {
    const entryId = generateUUID();
    const entry: LedgerEntry = {
      id: entryId,
      businessId: customer.businessId,
      customerId: customer.id,
      entryType: 'OPENING_BALANCE',
      openingBalanceType,
      amountMinor: openingBalanceMinor,
      currency: 'INR',
      occurredAt: new Date().toISOString(),
      dueDate: null,
      description: 'Opening Balance',
      paymentMethod: null,
      reference: null,
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await saveLocalLedgerEntry(db, entry);
  }
}

export async function convertCustomerHierarchy(
  dbOrParams: SQLite.SQLiteDatabase | { customerId: string; newParentCustomerId: string | null },
  maybeParams?: { customerId: string; newParentCustomerId: string | null }
): Promise<{ success: boolean; preservedLedgerCount: number }> {
  let db: SQLite.SQLiteDatabase;
  let params: { customerId: string; newParentCustomerId: string | null };

  if ('execAsync' in dbOrParams) {
    db = dbOrParams as SQLite.SQLiteDatabase;
    params = maybeParams!;
  } else {
    db = await getLocalDb();
    params = dbOrParams;
  }

  const { customerId, newParentCustomerId } = params;

  // 1. Fetch customer being converted
  const customerRow = await db.getFirstAsync<any>(`SELECT * FROM customers WHERE id = ?`, [
    customerId,
  ]);
  if (!customerRow) {
    throw new Error(`Customer with id ${customerId} not found.`);
  }

  const customer: Customer = {
    id: customerRow.id,
    businessId: customerRow.business_id,
    name: customerRow.name,
    phone: customerRow.phone,
    address: customerRow.address,
    email: customerRow.email,
    notes: customerRow.notes,
    parentCustomerId: customerRow.parent_customer_id,
    isArchived: customerRow.is_archived === 1,
    createdAt: customerRow.created_at,
    updatedAt: customerRow.updated_at,
  };

  // 2. Fetch target parent if specified
  let targetParent: Customer | null = null;
  if (newParentCustomerId) {
    const parentRow = await db.getFirstAsync<any>(`SELECT * FROM customers WHERE id = ?`, [
      newParentCustomerId,
    ]);
    if (!parentRow) {
      throw new Error(`Target parent customer with id ${newParentCustomerId} not found.`);
    }
    targetParent = {
      id: parentRow.id,
      businessId: parentRow.business_id,
      name: parentRow.name,
      phone: parentRow.phone,
      address: parentRow.address,
      email: parentRow.email,
      notes: parentRow.notes,
      parentCustomerId: parentRow.parent_customer_id,
      isArchived: parentRow.is_archived === 1,
      createdAt: parentRow.created_at,
      updatedAt: parentRow.updated_at,
    };
  }

  // 3. Fetch any existing sub-customers of the customer being converted
  const subRows = await db.getAllAsync<any>(
    `SELECT * FROM customers WHERE parent_customer_id = ? AND is_archived = 0`,
    [customerId]
  );
  const existingSubCustomersOfCustomer = subRows.map((r) => ({
    id: r.id,
    businessId: r.business_id,
    parentCustomerId: r.parent_customer_id,
    isArchived: r.is_archived === 1,
  }));

  // 4. Validate hierarchy assignment using @tally-lake/core rule engine
  const validation = validateHierarchyAssignment({
    customer: {
      id: customer.id,
      businessId: customer.businessId,
      parentCustomerId: customer.parentCustomerId,
      isArchived: customer.isArchived,
    },
    targetParent: targetParent
      ? {
          id: targetParent.id,
          businessId: targetParent.businessId,
          parentCustomerId: targetParent.parentCustomerId,
          isArchived: targetParent.isArchived,
        }
      : null,
    existingSubCustomersOfCustomer,
  });

  if (!validation.valid) {
    throw new Error(validation.error || 'Hierarchy assignment validation failed');
  }

  // 5. Invariant check: Verify ledger history is 100% untouched
  const preCountRow = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) as count FROM ledger_entries WHERE customer_id = ?`,
    [customerId]
  );
  const preCount = preCountRow?.count ?? 0;

  // 6. Update customer parent linkage
  const now = new Date().toISOString();
  await db.runAsync(`UPDATE customers SET parent_customer_id = ?, updated_at = ? WHERE id = ?`, [
    newParentCustomerId,
    now,
    customerId,
  ]);

  // 7. Verify ledger count post-update matches pre-update exactly
  const postCountRow = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) as count FROM ledger_entries WHERE customer_id = ?`,
    [customerId]
  );
  const postCount = postCountRow?.count ?? 0;

  if (preCount !== postCount) {
    throw new Error(
      `Ledger invariant violation: historical entry count changed from ${preCount} to ${postCount}.`
    );
  }

  // 8. Enqueue outbox mutation
  await enqueueOutbox('CUSTOMER', customerId, 'UPDATE', {
    id: customerId,
    parentCustomerId: newParentCustomerId,
    updatedAt: now,
  });

  return { success: true, preservedLedgerCount: postCount };
}

export async function updateLocalCustomerParent(
  customerId: string,
  newParentCustomerId: string | null
): Promise<void> {
  const db = await getLocalDb();
  await convertCustomerHierarchy(db, { customerId, newParentCustomerId });
}

// ================= LEDGER =================

export async function getLocalLedger(
  dbOrCustomerId: SQLite.SQLiteDatabase | string,
  maybeCustomerId?: string
): Promise<LedgerEntry[]> {
  let db: SQLite.SQLiteDatabase;
  let customerId: string;

  if (typeof dbOrCustomerId === 'string') {
    db = await getLocalDb();
    customerId = dbOrCustomerId;
  } else {
    db = dbOrCustomerId;
    customerId = maybeCustomerId!;
  }

  const rows = await db.getAllAsync<any>(
    `SELECT * FROM ledger_entries WHERE customer_id = ? ORDER BY occurred_at ASC`,
    [customerId]
  );

  return rows.map((r) => ({
    id: r.id,
    businessId: r.business_id,
    customerId: r.customer_id,
    entryType: r.entry_type,
    openingBalanceType: r.opening_balance_type ?? null,
    amountMinor: r.amount_minor,
    currency: r.currency,
    occurredAt: r.occurred_at,
    dueDate: r.due_date,
    description: r.description,
    paymentMethod: r.payment_method,
    reference: r.reference,
    attachmentUri: r.attachment_uri,
    status: r.status,
    reversalOfId: r.reversal_of_id,
    reversalReason: r.reversal_reason,
    createdByUserId: r.created_by_user_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function saveLocalLedgerEntry(
  dbOrEntry: SQLite.SQLiteDatabase | LedgerEntry,
  maybeEntry?: LedgerEntry
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let entry: LedgerEntry;

  if ('execAsync' in dbOrEntry) {
    db = dbOrEntry as SQLite.SQLiteDatabase;
    entry = maybeEntry!;
  } else {
    db = await getLocalDb();
    entry = dbOrEntry as LedgerEntry;
  }

  await db.runAsync(
    `INSERT OR REPLACE INTO ledger_entries
     (id, business_id, customer_id, entry_type, opening_balance_type, amount_minor, currency, occurred_at, due_date, description, payment_method, reference, attachment_uri, status, reversal_of_id, reversal_reason, created_by_user_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.id,
      entry.businessId,
      entry.customerId,
      entry.entryType,
      entry.openingBalanceType ?? null,
      entry.amountMinor,
      entry.currency ?? 'INR',
      entry.occurredAt,
      entry.dueDate ?? null,
      entry.description ?? '',
      entry.paymentMethod ?? null,
      entry.reference ?? null,
      entry.attachmentUri ?? null,
      entry.status ?? 'POSTED',
      entry.reversalOfId ?? null,
      entry.reversalReason ?? null,
      entry.createdByUserId ?? null,
      entry.createdAt,
      entry.updatedAt,
    ]
  );

  await enqueueOutbox('LEDGER_ENTRY', entry.id, 'INSERT', entry as any);
}

export async function reverseLocalLedgerEntry(entryId: string, reason: string): Promise<void> {
  const db = await getLocalDb();
  const now = new Date().toISOString();
  await db.runAsync(
    `UPDATE ledger_entries SET status = 'REVERSED', reversal_reason = ?, updated_at = ? WHERE id = ?`,
    [reason, now, entryId]
  );

  const rows = await db.getAllAsync<any>(`SELECT * FROM ledger_entries WHERE id = ?`, [entryId]);
  if (rows[0]) {
    await enqueueOutbox('LEDGER_ENTRY', entryId, 'UPDATE', {
      id: entryId,
      status: 'REVERSED',
      reversalReason: reason,
    });
  }
}

// ================= CONSOLIDATED PARENT VIEW =================

export async function getLocalParentConsolidatedView(parentCustomerId: string, businessId: string) {
  const db = await getLocalDb();

  const parent = await getLocalCustomerById(parentCustomerId);
  if (!parent) return null;

  const parentEntries = await getLocalLedger(parentCustomerId);
  const parentBal = calculateCustomerBalance(parentEntries);

  const subCustomers = await db.getAllAsync<any>(
    `SELECT * FROM customers WHERE parent_customer_id = ? AND business_id = ? AND is_archived = 0`,
    [parentCustomerId, businessId]
  );

  const subCustomerBalances = [];
  for (const sc of subCustomers) {
    const scEntries = await getLocalLedger(sc.id);
    const bal = calculateCustomerBalance(scEntries);
    subCustomerBalances.push({
      customerId: sc.id,
      name: sc.name,
      outstandingBalanceMinor: Math.max(0, bal.netBalanceMinor),
    });
  }

  const payments = await db.getAllAsync<any>(
    `SELECT * FROM payments WHERE customer_id = ? AND business_id = ? ORDER BY payment_date DESC`,
    [parentCustomerId, businessId]
  );

  const paymentsWithAllocations = [];
  for (const p of payments) {
    const allocRows = await db.getAllAsync<any>(
      `SELECT pa.id, pa.payment_id, pa.sub_customer_id, pa.amount_minor, pa.created_at,
              c.name as sub_customer_name
       FROM payment_allocations pa
       LEFT JOIN customers c ON c.id = pa.sub_customer_id
       WHERE pa.payment_id = ?
       ORDER BY pa.created_at ASC`,
      [p.id]
    );
    paymentsWithAllocations.push({
      ...p,
      allocations: allocRows.map((a) => ({
        id: a.id,
        paymentId: a.payment_id,
        subCustomerId: a.sub_customer_id,
        subCustomerName: a.sub_customer_name,
        amountMinor: a.amount_minor,
        createdAt: a.created_at,
      })),
    });
  }

  const unallocatedCreditsMinor = payments.reduce((sum, p) => sum + p.unallocated_amount_minor, 0);

  const summary = calculateParentConsolidatedSummary({
    parentOwnBalanceMinor: Math.max(0, parentBal.netBalanceMinor),
    subCustomers: subCustomerBalances,
    unallocatedCreditsMinor,
  });

  return {
    parent,
    summary,
    payments: paymentsWithAllocations,
  };
}

// ================= PAYMENTS & ALLOCATIONS =================

/**
 * Queries the oldest unpaid debt date (MIN(COALESCE(due_date, occurred_at))) for each sub-customer.
 * For customers with credits, traces chronological debits via FIFO to find the true oldest unsatisfied debt date.
 */
export async function getSubCustomerOldestDebtDates(
  dbOrIds: SQLite.SQLiteDatabase | string[],
  maybeIds?: string[]
): Promise<Record<string, string>> {
  let db: SQLite.SQLiteDatabase;
  let subCustomerIds: string[];

  if (Array.isArray(dbOrIds)) {
    db = await getLocalDb();
    subCustomerIds = dbOrIds;
  } else {
    db = dbOrIds;
    subCustomerIds = maybeIds || [];
  }

  const dateMap: Record<string, string> = {};

  if (subCustomerIds.length === 0) {
    return dateMap;
  }

  // 1. Initial SQL query for MIN(COALESCE(due_date, occurred_at)) on debit entries
  const placeholders = subCustomerIds.map(() => '?').join(',');
  const rows = await db.getAllAsync<{ customer_id: string; oldest_date: string }>(
    `SELECT customer_id, MIN(COALESCE(due_date, occurred_at)) as oldest_date
     FROM ledger_entries
     WHERE customer_id IN (${placeholders})
       AND status = 'POSTED'
       AND (entry_type = 'YOU_GAVE' OR (entry_type = 'OPENING_BALANCE' AND (opening_balance_type IS NULL OR opening_balance_type = 'YOU_GAVE')))
     GROUP BY customer_id`,
    subCustomerIds
  );

  for (const r of rows) {
    if (r.oldest_date) {
      dateMap[r.customer_id] = r.oldest_date;
    }
  }

  // 2. FIFO verification for customers that have credit entries to ensure accurate oldest *unpaid* debt
  for (const customerId of subCustomerIds) {
    const entries = await db.getAllAsync<any>(
      `SELECT entry_type, opening_balance_type, amount_minor, occurred_at, due_date
       FROM ledger_entries
       WHERE customer_id = ? AND status = 'POSTED'
       ORDER BY occurred_at ASC`,
      [customerId]
    );

    if (entries.length === 0) continue;

    const hasCredits = entries.some(
      (e) =>
        e.entry_type === 'YOU_GOT' ||
        (e.entry_type === 'OPENING_BALANCE' && e.opening_balance_type === 'YOU_GOT')
    );

    if (hasCredits) {
      let creditsRemaining = entries
        .filter(
          (e) =>
            e.entry_type === 'YOU_GOT' ||
            (e.entry_type === 'OPENING_BALANCE' && e.opening_balance_type === 'YOU_GOT')
        )
        .reduce((sum, e) => sum + e.amount_minor, 0);

      let fifoOldestDate: string | null = null;
      for (const e of entries) {
        const isDebit =
          e.entry_type === 'YOU_GAVE' ||
          (e.entry_type === 'OPENING_BALANCE' && e.opening_balance_type !== 'YOU_GOT');
        if (isDebit) {
          if (creditsRemaining >= e.amount_minor) {
            creditsRemaining -= e.amount_minor;
          } else {
            fifoOldestDate = e.due_date || e.occurred_at;
            break;
          }
        }
      }

      if (fifoOldestDate) {
        dateMap[customerId] = fifoOldestDate;
      }
    }
  }

  return dateMap;
}

export async function saveLocalPayment(
  dbOrPayment: SQLite.SQLiteDatabase | Payment,
  paymentOrAllocations?: Payment | Array<{ subCustomerId: string; amountMinor: number }>,
  maybeAllocations?: Array<{ subCustomerId: string; amountMinor: number }>
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let payment: Payment;
  let allocations: Array<{ subCustomerId: string; amountMinor: number }>;

  if ('execAsync' in dbOrPayment) {
    db = dbOrPayment as SQLite.SQLiteDatabase;
    payment = paymentOrAllocations as Payment;
    allocations = maybeAllocations ?? [];
  } else {
    db = await getLocalDb();
    payment = dbOrPayment as Payment;
    allocations =
      (paymentOrAllocations as Array<{ subCustomerId: string; amountMinor: number }>) ?? [];
  }

  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM payments WHERE id = ?`,
      [payment.id]
    );

    const now = new Date().toISOString();

    await db.runAsync(
      `INSERT INTO payments (
         id, business_id, customer_id, amount_minor, unallocated_amount_minor,
         payment_date, payment_method, reference, notes, created_by_user_id,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         unallocated_amount_minor = excluded.unallocated_amount_minor,
         notes = excluded.notes,
         reference = excluded.reference,
         payment_method = excluded.payment_method,
         updated_at = excluded.updated_at`,
      [
        payment.id,
        payment.businessId,
        payment.customerId,
        payment.amountMinor,
        payment.unallocatedAmountMinor,
        payment.paymentDate,
        payment.paymentMethod ?? 'CASH',
        payment.reference ?? null,
        payment.notes ?? null,
        payment.createdByUserId ?? null,
        payment.createdAt,
        payment.updatedAt || now,
      ]
    );

    if (existing) {
      await enqueueOutbox('PAYMENT', payment.id, 'UPDATE', {
        id: payment.id,
        unallocatedAmountMinor: payment.unallocatedAmountMinor,
        notes: payment.notes,
        reference: payment.reference,
        paymentMethod: payment.paymentMethod,
        updatedAt: payment.updatedAt || now,
      });
    } else {
      await enqueueOutbox('PAYMENT', payment.id, 'INSERT', payment as any);
    }

    // Save allocations if any
    for (const alloc of allocations) {
      const allocId = generateUUID();
      await db.runAsync(
        `INSERT INTO payment_allocations (
           id, payment_id, business_id, sub_customer_id, amount_minor,
           allocated_by_user_id, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          allocId,
          payment.id,
          payment.businessId,
          alloc.subCustomerId,
          alloc.amountMinor,
          payment.createdByUserId ?? null,
          now,
        ]
      );

      await enqueueOutbox('PAYMENT_ALLOCATION', allocId, 'INSERT', {
        id: allocId,
        paymentId: payment.id,
        businessId: payment.businessId,
        subCustomerId: alloc.subCustomerId,
        amountMinor: alloc.amountMinor,
      });

      // Record YOU_GOT ledger entry for the allocated sub-customer
      const entryId = generateUUID();
      const childEntry: LedgerEntry = {
        id: entryId,
        businessId: payment.businessId,
        customerId: alloc.subCustomerId,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: alloc.amountMinor,
        currency: 'INR',
        occurredAt: payment.paymentDate,
        dueDate: null,
        description: `Payment allocation from parent (${payment.reference || 'Auto'})`,
        paymentMethod: payment.paymentMethod ?? 'CASH',
        reference: payment.reference ?? null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: payment.createdByUserId,
        createdAt: now,
        updatedAt: now,
      };
      await saveLocalLedgerEntry(db, childEntry);
    }
  });
}

export interface CustomerAllocationSummary {
  id: string;
  paymentId: string;
  businessId: string;
  subCustomerId: string;
  subCustomerName?: string;
  amountMinor: number;
  paymentDate: string;
  paymentReference?: string | null;
  paymentMethod?: string | null;
  createdAt: string;
}

export async function getCustomerAllocations(
  customerId: string
): Promise<CustomerAllocationSummary[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<any>(
    `SELECT pa.id, pa.payment_id, pa.business_id, pa.sub_customer_id, pa.amount_minor, pa.created_at,
            c.name as sub_customer_name, p.payment_date, p.reference as payment_reference, p.payment_method
     FROM payment_allocations pa
     JOIN payments p ON p.id = pa.payment_id
     LEFT JOIN customers c ON c.id = pa.sub_customer_id
     WHERE pa.sub_customer_id = ? OR p.customer_id = ?
     ORDER BY pa.created_at DESC`,
    [customerId, customerId]
  );

  return rows.map((r) => ({
    id: r.id,
    paymentId: r.payment_id,
    businessId: r.business_id,
    subCustomerId: r.sub_customer_id,
    subCustomerName: r.sub_customer_name,
    amountMinor: r.amount_minor,
    paymentDate: r.payment_date,
    paymentReference: r.payment_reference,
    paymentMethod: r.payment_method,
    createdAt: r.created_at,
  }));
}

// ================= INVOICES =================

export async function getLocalInvoices(businessId: string): Promise<Invoice[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM invoices WHERE business_id = ? ORDER BY invoice_date DESC`,
    [businessId]
  );

  const result: Invoice[] = [];
  for (const r of rows) {
    const items = await db.getAllAsync<any>(`SELECT * FROM invoice_items WHERE invoice_id = ?`, [
      r.id,
    ]);

    result.push({
      id: r.id,
      businessId: r.business_id,
      invoiceNumber: r.invoice_number,
      customerId: r.customer_id,
      customerName: r.customer_name,
      customerPhone: r.customer_phone,
      customerAddress: r.customer_address,
      customerGstin: r.customer_gstin,
      invoiceDate: r.invoice_date,
      dueDate: r.due_date,
      isGst: r.is_gst === 1,
      subtotalMinor: r.subtotal_minor,
      taxTotalMinor: r.tax_total_minor,
      discountTotalMinor: r.discount_total_minor,
      grandTotalMinor: r.grand_total_minor,
      amountPaidMinor: r.amount_paid_minor,
      status: r.status,
      notes: r.notes,
      terms: r.terms,
      createdByUserId: r.created_by_user_id,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      items: items.map((it) => ({
        id: it.id,
        invoiceId: it.invoice_id,
        itemId: it.item_id,
        description: it.description,
        quantity: it.quantity,
        unit: it.unit,
        unitPriceMinor: it.unit_price_minor,
        discountMinor: it.discount_minor,
        taxRatePercent: it.tax_rate_percent,
        taxAmountMinor: it.tax_amount_minor,
        lineTotalMinor: it.line_total_minor,
      })),
    });
  }
  return result;
}

export async function saveLocalInvoice(invoice: Invoice, postToLedger = true): Promise<void> {
  const db = await getLocalDb();

  await db.runAsync(
    `INSERT INTO invoices
     (id, business_id, invoice_number, customer_id, customer_name, customer_phone, customer_address, customer_gstin, invoice_date, due_date, is_gst, subtotal_minor, tax_total_minor, discount_total_minor, grand_total_minor, amount_paid_minor, status, notes, terms, created_by_user_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      invoice.id,
      invoice.businessId,
      invoice.invoiceNumber,
      invoice.customerId ?? null,
      invoice.customerName,
      invoice.customerPhone ?? null,
      invoice.customerAddress ?? null,
      invoice.customerGstin ?? null,
      invoice.invoiceDate,
      invoice.dueDate ?? null,
      invoice.isGst ? 1 : 0,
      invoice.subtotalMinor,
      invoice.taxTotalMinor,
      invoice.discountTotalMinor,
      invoice.grandTotalMinor,
      invoice.amountPaidMinor,
      invoice.status,
      invoice.notes ?? null,
      invoice.terms ?? null,
      invoice.createdByUserId ?? null,
      invoice.createdAt,
      invoice.updatedAt,
    ]
  );

  for (const item of invoice.items) {
    await db.runAsync(
      `INSERT INTO invoice_items
       (id, invoice_id, item_id, description, quantity, unit, unit_price_minor, discount_minor, tax_rate_percent, tax_amount_minor, line_total_minor)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.id,
        invoice.id,
        item.itemId ?? null,
        item.description,
        item.quantity,
        item.unit,
        item.unitPriceMinor,
        item.discountMinor,
        item.taxRatePercent,
        item.taxAmountMinor,
        item.lineTotalMinor,
      ]
    );

    // If item is tracked in inventory, record stock-out
    if (item.itemId) {
      const movId = generateUUID();
      const now = new Date().toISOString();
      await db.runAsync(
        `INSERT INTO stock_movements (id, business_id, item_id, movement_type, quantity_change, reason, reference_id, occurred_at, created_by_user_id, created_at)
         VALUES (?, ?, ?, 'INVOICE_SALE', ?, ?, ?, ?, ?, ?)`,
        [
          movId,
          invoice.businessId,
          item.itemId,
          -Math.abs(item.quantity),
          `Invoice ${invoice.invoiceNumber}`,
          invoice.id,
          invoice.invoiceDate,
          invoice.createdByUserId ?? null,
          now,
        ]
      );

      // Decrement stock in inventory_items
      await db.runAsync(
        `UPDATE inventory_items SET current_stock = current_stock - ?, updated_at = ? WHERE id = ?`,
        [item.quantity, now, item.itemId]
      );
    }
  }

  await enqueueOutbox('INVOICE', invoice.id, 'INSERT', invoice as any);

  // Post YOU_GAVE entry to customer ledger if linked
  if (invoice.customerId && postToLedger) {
    const entryId = generateUUID();
    const entry: LedgerEntry = {
      id: entryId,
      businessId: invoice.businessId,
      customerId: invoice.customerId,
      entryType: 'YOU_GAVE',
      amountMinor: invoice.grandTotalMinor,
      currency: 'INR',
      occurredAt: new Date(invoice.invoiceDate).toISOString(),
      dueDate: invoice.dueDate,
      description: `Bill #${invoice.invoiceNumber}`,
      paymentMethod: null,
      reference: invoice.invoiceNumber,
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: invoice.createdByUserId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await saveLocalLedgerEntry(entry);
  }
}

// ================= DASHBOARD METRICS =================

export async function getLocalDashboardMetrics(businessId: string) {
  const db = await getLocalDb();

  const customers = await getLocalCustomers(businessId);
  let totalReceivableMinor = 0;
  let totalPayableMinor = 0;
  let overdueCustomersCount = 0;

  const todayStr = new Date().toISOString().slice(0, 10);

  for (const c of customers) {
    if (c.balance.netBalanceMinor > 0) {
      totalReceivableMinor += c.balance.netBalanceMinor;
    } else if (c.balance.netBalanceMinor < 0) {
      totalPayableMinor += Math.abs(c.balance.netBalanceMinor);
    }
  }

  // Check overdue entries
  const overdueRows = await db.getAllAsync<any>(
    `SELECT DISTINCT customer_id FROM ledger_entries
     WHERE business_id = ? AND entry_type = 'YOU_GAVE' AND status = 'POSTED' AND due_date < ?`,
    [businessId, todayStr]
  );
  overdueCustomersCount = overdueRows.length;

  // Recent transactions
  const recentRows = await db.getAllAsync<any>(
    `SELECT l.*, c.name as customer_name FROM ledger_entries l
     JOIN customers c ON l.customer_id = c.id
     WHERE l.business_id = ? ORDER BY l.occurred_at DESC LIMIT 10`,
    [businessId]
  );

  // Low stock items count
  const lowStockRows = await db.getAllAsync<any>(
    `SELECT COUNT(*) as count FROM inventory_items WHERE business_id = ? AND current_stock <= low_stock_threshold AND is_archived = 0`,
    [businessId]
  );
  const lowStockCount = lowStockRows[0]?.count ?? 0;

  return {
    totalCustomers: customers.length,
    totalReceivableMinor,
    totalPayableMinor,
    overdueCustomersCount,
    lowStockCount,
    recentTransactions: recentRows,
  };
}

// ================= OFFLINE CASHBOOK =================

export interface LocalCashTransaction {
  id: string;
  businessId: string;
  amountMinor: number;
  type: 'IN' | 'OUT' | 'CASH_IN' | 'CASH_OUT';
  category?: string;
  contactName?: string | null;
  notes?: string | null;
  occurredAt: string;
  createdAt?: string;
  updatedAt?: string;
}

export async function saveLocalCashTransaction(
  dbOrTx: SQLite.SQLiteDatabase | LocalCashTransaction,
  maybeTx?: LocalCashTransaction
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let tx: LocalCashTransaction;

  if ('execAsync' in dbOrTx) {
    db = dbOrTx as SQLite.SQLiteDatabase;
    tx = maybeTx!;
  } else {
    db = await getLocalDb();
    tx = dbOrTx as LocalCashTransaction;
  }

  if (tx.amountMinor <= 0) {
    throw new Error('Cash transaction amount must be greater than zero.');
  }

  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO cash_transactions (
       id, business_id, amount_minor, type, category, contact_name, notes, occurred_at, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       amount_minor = excluded.amount_minor,
       type = excluded.type,
       category = excluded.category,
       contact_name = excluded.contact_name,
       notes = excluded.notes,
       occurred_at = excluded.occurred_at,
       updated_at = excluded.updated_at`,
    [
      tx.id,
      tx.businessId,
      tx.amountMinor,
      tx.type,
      tx.category || 'GENERAL',
      tx.contactName ?? null,
      tx.notes ?? null,
      tx.occurredAt,
      tx.createdAt || now,
      tx.updatedAt || now,
    ]
  );
}

export async function getLocalCashTransactions(
  dbOrBusinessId: SQLite.SQLiteDatabase | string,
  businessIdOrOptions?: string | { startDate?: string; endDate?: string; category?: string },
  maybeOptions?: { startDate?: string; endDate?: string; category?: string }
): Promise<LocalCashTransaction[]> {
  let db: SQLite.SQLiteDatabase;
  let businessId: string;
  let options: { startDate?: string; endDate?: string; category?: string } | undefined;

  if (typeof dbOrBusinessId === 'string') {
    db = await getLocalDb();
    businessId = dbOrBusinessId;
    options = businessIdOrOptions as any;
  } else {
    db = dbOrBusinessId;
    businessId = businessIdOrOptions as string;
    options = maybeOptions;
  }

  let query = `SELECT * FROM cash_transactions WHERE business_id = ?`;
  const params: any[] = [businessId];

  if (options?.startDate) {
    query += ` AND occurred_at >= ?`;
    params.push(options.startDate);
  }
  if (options?.endDate) {
    query += ` AND occurred_at <= ?`;
    params.push(options.endDate);
  }
  if (options?.category) {
    query += ` AND category = ?`;
    params.push(options.category);
  }
  query += ` ORDER BY occurred_at ASC`;

  const rows = await db.getAllAsync<any>(query, params);
  return rows.map((r) => ({
    id: r.id,
    businessId: r.business_id,
    amountMinor: r.amount_minor,
    type: r.type,
    category: r.category,
    contactName: r.contact_name,
    notes: r.notes,
    occurredAt: r.occurred_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function getLocalCashbookSummary(
  dbOrBusinessId: SQLite.SQLiteDatabase | string,
  maybeBusinessId?: string
): Promise<{ totalInMinor: number; totalOutMinor: number; netCashBalanceMinor: number }> {
  let db: SQLite.SQLiteDatabase;
  let businessId: string;

  if (typeof dbOrBusinessId === 'string') {
    db = await getLocalDb();
    businessId = dbOrBusinessId;
  } else {
    db = dbOrBusinessId;
    businessId = maybeBusinessId!;
  }

  const row = await db.getFirstAsync<any>(
    `SELECT
       COALESCE(SUM(CASE WHEN type IN ('IN', 'CASH_IN') THEN amount_minor ELSE 0 END), 0) AS total_in_minor,
       COALESCE(SUM(CASE WHEN type IN ('OUT', 'CASH_OUT') THEN amount_minor ELSE 0 END), 0) AS total_out_minor
     FROM cash_transactions
     WHERE business_id = ?`,
    [businessId]
  );

  const totalInMinor = row?.total_in_minor ?? 0;
  const totalOutMinor = row?.total_out_minor ?? 0;
  return {
    totalInMinor,
    totalOutMinor,
    netCashBalanceMinor: totalInMinor - totalOutMinor,
  };
}

// ================= OFFLINE EXPENSES =================

export interface LocalExpense {
  id: string;
  businessId: string;
  amountMinor: number;
  category: string;
  description?: string | null;
  paymentMethod?: string | null;
  attachmentUri?: string | null;
  expenseDate: string;
  createdAt?: string;
  updatedAt?: string;
}

export async function saveLocalExpense(
  dbOrExpense: SQLite.SQLiteDatabase | LocalExpense,
  maybeExpense?: LocalExpense
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let expense: LocalExpense;

  if ('execAsync' in dbOrExpense) {
    db = dbOrExpense as SQLite.SQLiteDatabase;
    expense = maybeExpense!;
  } else {
    db = await getLocalDb();
    expense = dbOrExpense as LocalExpense;
  }

  if (expense.amountMinor <= 0) {
    throw new Error('Expense amount must be greater than zero.');
  }

  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO expenses (
       id, business_id, amount_minor, category, description, payment_method, attachment_uri, expense_date, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       amount_minor = excluded.amount_minor,
       category = excluded.category,
       description = excluded.description,
       payment_method = excluded.payment_method,
       attachment_uri = excluded.attachment_uri,
       expense_date = excluded.expense_date,
       updated_at = excluded.updated_at`,
    [
      expense.id,
      expense.businessId,
      expense.amountMinor,
      expense.category,
      expense.description ?? null,
      expense.paymentMethod ?? 'CASH',
      expense.attachmentUri ?? null,
      expense.expenseDate,
      expense.createdAt || now,
      expense.updatedAt || now,
    ]
  );
}

export async function getLocalExpenses(
  dbOrBusinessId: SQLite.SQLiteDatabase | string,
  businessIdOrOptions?: string | { startDate?: string; endDate?: string; category?: string },
  maybeOptions?: { startDate?: string; endDate?: string; category?: string }
): Promise<LocalExpense[]> {
  let db: SQLite.SQLiteDatabase;
  let businessId: string;
  let options: { startDate?: string; endDate?: string; category?: string } | undefined;

  if (typeof dbOrBusinessId === 'string') {
    db = await getLocalDb();
    businessId = dbOrBusinessId;
    options = businessIdOrOptions as any;
  } else {
    db = dbOrBusinessId;
    businessId = businessIdOrOptions as string;
    options = maybeOptions;
  }

  let query = `SELECT * FROM expenses WHERE business_id = ?`;
  const params: any[] = [businessId];

  if (options?.startDate) {
    query += ` AND expense_date >= ?`;
    params.push(options.startDate);
  }
  if (options?.endDate) {
    query += ` AND expense_date <= ?`;
    params.push(options.endDate);
  }
  if (options?.category) {
    query += ` AND category = ?`;
    params.push(options.category);
  }
  query += ` ORDER BY expense_date DESC`;

  const rows = await db.getAllAsync<any>(query, params);
  return rows.map((r) => ({
    id: r.id,
    businessId: r.business_id,
    amountMinor: r.amount_minor,
    category: r.category,
    description: r.description,
    paymentMethod: r.payment_method,
    attachmentUri: r.attachment_uri,
    expenseDate: r.expense_date,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function getLocalExpenseSummary(
  dbOrBusinessId: SQLite.SQLiteDatabase | string,
  businessIdOrOptions?: string | { startDate?: string; endDate?: string },
  maybeOptions?: { startDate?: string; endDate?: string }
): Promise<{ categoryTotals: Record<string, number>; totalExpenseMinor: number }> {
  let db: SQLite.SQLiteDatabase;
  let businessId: string;
  let options: { startDate?: string; endDate?: string } | undefined;

  if (typeof dbOrBusinessId === 'string') {
    db = await getLocalDb();
    businessId = dbOrBusinessId;
    options = businessIdOrOptions as any;
  } else {
    db = dbOrBusinessId;
    businessId = businessIdOrOptions as string;
    options = maybeOptions;
  }

  let query = `SELECT category, SUM(amount_minor) as total_minor FROM expenses WHERE business_id = ?`;
  const params: any[] = [businessId];

  if (options?.startDate) {
    query += ` AND expense_date >= ?`;
    params.push(options.startDate);
  }
  if (options?.endDate) {
    query += ` AND expense_date <= ?`;
    params.push(options.endDate);
  }
  query += ` GROUP BY category`;

  const rows = await db.getAllAsync<any>(query, params);
  const categoryTotals: Record<string, number> = {};
  let totalExpenseMinor = 0;

  for (const r of rows) {
    categoryTotals[r.category] = Number(r.total_minor);
    totalExpenseMinor += Number(r.total_minor);
  }

  return { categoryTotals, totalExpenseMinor };
}

// ================= LOCAL FINANCIAL REPORTS =================

export async function getLocalFinancialReports(
  dbOrBusinessId: SQLite.SQLiteDatabase | string,
  maybeBusinessId?: string
): Promise<{
  totalKhataReceivablesMinor: number;
  totalCashBalanceMinor: number;
  totalExpensesMinor: number;
  netFinancialPositionMinor: number;
}> {
  let db: SQLite.SQLiteDatabase;
  let businessId: string;

  if (typeof dbOrBusinessId === 'string') {
    db = await getLocalDb();
    businessId = dbOrBusinessId;
  } else {
    db = dbOrBusinessId;
    businessId = maybeBusinessId!;
  }

  // 1. Consolidated khata receivables (sum of all customer net balances > 0)
  const customers = await db.getAllAsync<any>(
    `SELECT id FROM customers WHERE business_id = ? AND is_archived = 0`,
    [businessId]
  );

  let totalKhataReceivablesMinor = 0;
  for (const c of customers) {
    const entries = await getLocalLedger(db, c.id);
    const bal = calculateCustomerBalance(entries);
    if (bal.netBalanceMinor > 0) {
      totalKhataReceivablesMinor += bal.netBalanceMinor;
    }
  }

  // 2. Cashbook balance
  const cashSummary = await getLocalCashbookSummary(db, businessId);
  const totalCashBalanceMinor = cashSummary.netCashBalanceMinor;

  // 3. Total expenses
  const expSummary = await getLocalExpenseSummary(db, businessId);
  const totalExpensesMinor = expSummary.totalExpenseMinor;

  // 4. Net financial position = khata receivables + cashbook balance - total expenses
  const netFinancialPositionMinor =
    totalKhataReceivablesMinor + totalCashBalanceMinor - totalExpensesMinor;

  return {
    totalKhataReceivablesMinor,
    totalCashBalanceMinor,
    totalExpensesMinor,
    netFinancialPositionMinor,
  };
}

// -----------------------------------------------------------------------------
// Attachments & Offline Bill Storage Queries
// -----------------------------------------------------------------------------

export interface LocalAttachment {
  id: string;
  businessId: string;
  entityType: 'LEDGER_ENTRY' | 'EXPENSE' | 'PAYMENT';
  entityId: string;
  localFilePath: string;
  fileKey: string;
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
  status: 'pending_upload' | 'synced' | 'failed';
  uploadError?: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function saveLocalAttachment(
  attachmentOrDb: LocalAttachment | SQLite.SQLiteDatabase,
  maybeAttachment?: LocalAttachment
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let attachment: LocalAttachment;

  if ('execAsync' in attachmentOrDb) {
    db = attachmentOrDb;
    attachment = maybeAttachment!;
  } else {
    db = await getLocalDb();
    attachment = attachmentOrDb;
  }

  const query = `
    INSERT INTO attachments (
      id, business_id, entity_type, entity_id, local_file_path, file_key,
      file_name, content_type, file_size_bytes, status, upload_error, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      local_file_path = excluded.local_file_path,
      file_key = excluded.file_key,
      file_name = excluded.file_name,
      content_type = excluded.content_type,
      file_size_bytes = excluded.file_size_bytes,
      status = excluded.status,
      upload_error = excluded.upload_error,
      updated_at = excluded.updated_at;
  `;

  await db.runAsync(query, [
    attachment.id,
    attachment.businessId,
    attachment.entityType,
    attachment.entityId,
    attachment.localFilePath,
    attachment.fileKey,
    attachment.fileName,
    attachment.contentType,
    attachment.fileSizeBytes,
    attachment.status,
    attachment.uploadError ?? null,
    attachment.createdAt,
    attachment.updatedAt,
  ]);
}

export async function getLocalAttachmentsForEntity(
  dbOrEntityId: SQLite.SQLiteDatabase | string,
  maybeEntityId?: string
): Promise<LocalAttachment[]> {
  let db: SQLite.SQLiteDatabase;
  let entityId: string;

  if (typeof dbOrEntityId === 'string') {
    db = await getLocalDb();
    entityId = dbOrEntityId;
  } else {
    db = dbOrEntityId;
    entityId = maybeEntityId!;
  }

  const query = `SELECT * FROM attachments WHERE entity_id = ? ORDER BY created_at ASC;`;
  const rows = await db.getAllAsync<any>(query, [entityId]);

  return rows.map((r) => ({
    id: r.id,
    businessId: r.business_id,
    entityType: r.entity_type,
    entityId: r.entity_id,
    localFilePath: r.local_file_path,
    fileKey: r.file_key,
    fileName: r.file_name,
    contentType: r.content_type,
    fileSizeBytes: r.file_size_bytes,
    status: r.status,
    uploadError: r.upload_error,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function getPendingAttachments(
  dbOrBusinessId: SQLite.SQLiteDatabase | string,
  maybeBusinessId?: string
): Promise<LocalAttachment[]> {
  let db: SQLite.SQLiteDatabase;
  let businessId: string;

  if (typeof dbOrBusinessId === 'string') {
    db = await getLocalDb();
    businessId = dbOrBusinessId;
  } else {
    db = dbOrBusinessId;
    businessId = maybeBusinessId!;
  }

  const query = `
    SELECT * FROM attachments 
    WHERE business_id = ? AND status IN ('pending_upload', 'failed')
    ORDER BY created_at ASC;
  `;
  const rows = await db.getAllAsync<any>(query, [businessId]);

  return rows.map((r) => ({
    id: r.id,
    businessId: r.business_id,
    entityType: r.entity_type,
    entityId: r.entity_id,
    localFilePath: r.local_file_path,
    fileKey: r.file_key,
    fileName: r.file_name,
    contentType: r.content_type,
    fileSizeBytes: r.file_size_bytes,
    status: r.status,
    uploadError: r.upload_error,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function updateAttachmentStatus(
  dbOrId: SQLite.SQLiteDatabase | string,
  idOrStatus: string,
  maybeStatusOrError?: 'pending_upload' | 'synced' | 'failed' | null,
  maybeError?: string | null
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let id: string;
  let status: 'pending_upload' | 'synced' | 'failed';
  let uploadError: string | null = null;

  if (typeof dbOrId === 'string') {
    db = await getLocalDb();
    id = dbOrId;
    status = idOrStatus as any;
    uploadError = (maybeStatusOrError as string) ?? null;
  } else {
    db = dbOrId;
    id = idOrStatus;
    status = maybeStatusOrError as any;
    uploadError = maybeError ?? null;
  }

  const now = new Date().toISOString();
  await db.runAsync(
    `UPDATE attachments SET status = ?, upload_error = ?, updated_at = ? WHERE id = ?;`,
    [status, uploadError, now, id]
  );
}

export async function deleteLocalAttachment(
  dbOrId: SQLite.SQLiteDatabase | string,
  maybeId?: string
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let id: string;

  if (typeof dbOrId === 'string') {
    db = await getLocalDb();
    id = dbOrId;
  } else {
    db = dbOrId;
    id = maybeId!;
  }

  await db.runAsync(`DELETE FROM attachments WHERE id = ?;`, [id]);
}
