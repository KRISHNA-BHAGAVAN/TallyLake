import { getLocalDb, enqueueOutbox } from './sqlite';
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
  customer: Customer,
  openingBalanceMinor = 0,
  openingBalanceType: 'YOU_GAVE' | 'YOU_GOT' = 'YOU_GAVE'
): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO customers (id, business_id, name, phone, address, email, notes, parent_customer_id, is_archived, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      customer.id,
      customer.businessId,
      customer.name,
      customer.phone ?? null,
      customer.address ?? null,
      customer.email ?? null,
      customer.notes ?? null,
      customer.parentCustomerId ?? null,
      customer.isArchived ? 1 : 0,
      customer.createdAt,
      customer.updatedAt,
    ]
  );

  // Enqueue to outbox
  await enqueueOutbox('CUSTOMER', customer.id, 'INSERT', customer as any);

  // If opening balance > 0, create opening balance entry
  if (openingBalanceMinor > 0) {
    const entryId = crypto.randomUUID();
    const entry: LedgerEntry = {
      id: entryId,
      businessId: customer.businessId,
      customerId: customer.id,
      entryType: 'OPENING_BALANCE',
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
    await saveLocalLedgerEntry(entry);
  }
}

export async function updateLocalCustomerParent(
  customerId: string,
  newParentCustomerId: string | null
): Promise<void> {
  const db = await getLocalDb();
  const now = new Date().toISOString();
  await db.runAsync(`UPDATE customers SET parent_customer_id = ?, updated_at = ? WHERE id = ?`, [
    newParentCustomerId,
    now,
    customerId,
  ]);

  const updated = await getLocalCustomerById(customerId);
  if (updated) {
    await enqueueOutbox('CUSTOMER', customerId, 'UPDATE', updated as any);
  }
}

// ================= LEDGER =================

export async function getLocalLedger(customerId: string): Promise<LedgerEntry[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM ledger_entries WHERE customer_id = ? ORDER BY occurred_at ASC`,
    [customerId]
  );

  return rows.map((r) => ({
    id: r.id,
    businessId: r.business_id,
    customerId: r.customer_id,
    entryType: r.entry_type,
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

export async function saveLocalLedgerEntry(entry: LedgerEntry): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO ledger_entries
     (id, business_id, customer_id, entry_type, amount_minor, currency, occurred_at, due_date, description, payment_method, reference, attachment_uri, status, reversal_of_id, reversal_reason, created_by_user_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.id,
      entry.businessId,
      entry.customerId,
      entry.entryType,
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

  const unallocatedCreditsMinor = payments.reduce((sum, p) => sum + p.unallocated_amount_minor, 0);

  const summary = calculateParentConsolidatedSummary({
    parentOwnBalanceMinor: Math.max(0, parentBal.netBalanceMinor),
    subCustomers: subCustomerBalances,
    unallocatedCreditsMinor,
  });

  return {
    parent,
    summary,
    payments,
  };
}

// ================= PAYMENTS & ALLOCATIONS =================

export async function saveLocalPayment(
  payment: Payment,
  allocations: Array<{ subCustomerId: string; amountMinor: number }>
): Promise<void> {
  const db = await getLocalDb();

  await db.runAsync(
    `INSERT INTO payments (id, business_id, customer_id, amount_minor, unallocated_amount_minor, payment_date, payment_method, reference, notes, created_by_user_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      payment.updatedAt,
    ]
  );

  await enqueueOutbox('PAYMENT', payment.id, 'INSERT', payment as any);

  // Save allocations if any
  for (const alloc of allocations) {
    const allocId = crypto.randomUUID();
    const now = new Date().toISOString();
    await db.runAsync(
      `INSERT INTO payment_allocations (id, payment_id, business_id, sub_customer_id, amount_minor, allocated_by_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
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
    const entryId = crypto.randomUUID();
    const childEntry: LedgerEntry = {
      id: entryId,
      businessId: payment.businessId,
      customerId: alloc.subCustomerId,
      entryType: 'YOU_GOT',
      amountMinor: alloc.amountMinor,
      currency: 'INR',
      occurredAt: payment.paymentDate,
      dueDate: null,
      description: `Payment allocation from parent (${payment.reference || 'Auto'})`,
      paymentMethod: payment.paymentMethod,
      reference: payment.reference ?? null,
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: payment.createdByUserId,
      createdAt: now,
      updatedAt: now,
    };
    await saveLocalLedgerEntry(childEntry);
  }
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
      const movId = crypto.randomUUID();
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
    const entryId = crypto.randomUUID();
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
