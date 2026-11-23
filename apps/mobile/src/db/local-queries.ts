import * as SQLite from 'expo-sqlite';
import { getLocalDb, enqueueOutbox } from './sqlite';
import { applyRemoteBusinessProfile } from './business-profile-queries';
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
  Supplier,
  SupplierLedgerEntry,
  StructuredAddress,
  StructuredAddressSchema,
  formatStructuredAddress,
  UpdateCustomerAddressInput,
  UpdateCustomerProfileInput,
  UpdateCustomerProfileSchema,
} from '@tally-lake/contracts';
import {
  calculateCustomerBalance,
  calculateRunningBalances,
  calculateParentConsolidatedSummary,
  validateHierarchyAssignment,
  calculateSupplierBalance,
  calculateSupplierRunningBalances,
  type SupplierBalanceSummary,
  validateCustomerToSupplierConversion,
  validateSupplierToCustomerConversion,
  mapCustomerToSupplier,
  mapSupplierToCustomer,
} from '@tally-lake/core';

// ================= CUSTOMERS =================

export async function getLocalCustomers(
  dbOrBusinessId: SQLite.SQLiteDatabase | string,
  maybeBusinessId?: string
): Promise<Array<Customer & { balance: any }>> {
  let db: SQLite.SQLiteDatabase;
  let businessId: string;

  if (typeof dbOrBusinessId === 'string') {
    db = await getLocalDb();
    businessId = dbOrBusinessId;
  } else {
    db = dbOrBusinessId;
    businessId = maybeBusinessId!;
  }

  const rows = await db.getAllAsync<any>(
    `SELECT * FROM customers WHERE business_id = ? AND is_archived = 0 ORDER BY name ASC`,
    [businessId]
  );

  const result = [];
  for (const row of rows) {
    const entries = await getLocalLedger(db, row.id);
    const balance = calculateCustomerBalance(entries);
    const lastEntry = entries.length > 0 ? entries[entries.length - 1] : null;
    const lastActivityAt = lastEntry
      ? lastEntry.occurredAt || (lastEntry as any).transactionDate
      : row.created_at || null;
    result.push({
      id: row.id,
      businessId: row.business_id,
      name: row.name,
      phone: row.phone,
      address: row.address,
      email: row.email,
      notes: row.notes,
      parentCustomerId: row.parent_customer_id,
      openingBalanceType: row.opening_balance_type,
      buildingNumber: row.building_number ?? null,
      areaLocality: row.area_locality ?? null,
      pincode: row.pincode ?? null,
      city: row.city ?? null,
      state: row.state ?? null,
      shippingSameAsBilling:
        row.shipping_same_as_billing !== undefined && row.shipping_same_as_billing !== null
          ? row.shipping_same_as_billing !== 0
          : true,
      shippingAddress: row.shipping_address ?? null,
      gstin: row.gstin ?? null,
      photoUri: row.photo_uri ?? null,
      smsLanguage: row.sms_language ?? 'English',
      smsEnabled:
        row.sms_enabled !== undefined && row.sms_enabled !== null ? row.sms_enabled !== 0 : true,
      isArchived: row.is_archived === 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      balance,
      lastActivityAt,
      entryCount: entries.length,
    });
  }
  return result;
}

export async function getLocalCustomerById(
  dbOrCustomerId: SQLite.SQLiteDatabase | string,
  maybeCustomerId?: string
): Promise<Customer | null> {
  let db: SQLite.SQLiteDatabase;
  let customerId: string;

  if (typeof dbOrCustomerId === 'string') {
    db = await getLocalDb();
    customerId = dbOrCustomerId;
  } else {
    db = dbOrCustomerId;
    customerId = maybeCustomerId!;
  }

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
    openingBalanceType: row.opening_balance_type,
    buildingNumber: row.building_number ?? null,
    areaLocality: row.area_locality ?? null,
    pincode: row.pincode ?? null,
    city: row.city ?? null,
    state: row.state ?? null,
    shippingSameAsBilling:
      row.shipping_same_as_billing !== undefined && row.shipping_same_as_billing !== null
        ? row.shipping_same_as_billing !== 0
        : true,
    shippingAddress: row.shipping_address ?? null,
    gstin: row.gstin ?? null,
    photoUri: row.photo_uri ?? null,
    smsLanguage: row.sms_language ?? 'English',
    smsEnabled:
      row.sms_enabled !== undefined && row.sms_enabled !== null ? row.sms_enabled !== 0 : true,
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

  const now = new Date().toISOString();

  await db.runAsync(
    `INSERT OR REPLACE INTO customers (
       id, business_id, name, phone, address, email, notes, parent_customer_id,
       opening_balance_type, building_number, area_locality, pincode, city, state,
       shipping_same_as_billing, shipping_address, gstin, photo_uri, sms_language,
       sms_enabled, is_archived, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      customer.buildingNumber ?? null,
      customer.areaLocality ?? null,
      customer.pincode ?? null,
      customer.city ?? null,
      customer.state ?? null,
      customer.shippingSameAsBilling !== undefined ? (customer.shippingSameAsBilling ? 1 : 0) : 1,
      customer.shippingAddress ?? null,
      customer.gstin ?? null,
      customer.photoUri ?? null,
      customer.smsLanguage ?? 'English',
      customer.smsEnabled !== undefined ? (customer.smsEnabled ? 1 : 0) : 1,
      customer.isArchived ? 1 : 0,
      customer.createdAt || now,
      customer.updatedAt || now,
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

export async function updateCustomerAddress(
  dbOrCustomerId: SQLite.SQLiteDatabase | string,
  customerIdOrData: string | StructuredAddress,
  maybeData?: StructuredAddress
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let customerId: string;
  let addressData: StructuredAddress;

  if (typeof dbOrCustomerId === 'string') {
    db = await getLocalDb();
    customerId = dbOrCustomerId;
    addressData = customerIdOrData as StructuredAddress;
  } else {
    db = dbOrCustomerId;
    customerId = customerIdOrData as string;
    addressData = maybeData!;
  }

  // Validate address contract
  const validated = StructuredAddressSchema.parse(addressData);
  const formattedAddress = formatStructuredAddress(validated);
  const now = new Date().toISOString();

  await db.runAsync(
    `UPDATE customers SET
       building_number = ?,
       area_locality = ?,
       pincode = ?,
       city = ?,
       state = ?,
       shipping_same_as_billing = ?,
       shipping_address = ?,
       address = ?,
       version = version + 1,
       updated_at = ?
     WHERE id = ?`,
    [
      validated.buildingNumber || validated.flatBuilding || '',
      validated.areaLocality,
      validated.pincode,
      validated.city,
      validated.state,
      validated.shippingSameAsBilling ? 1 : 0,
      validated.shippingSameAsBilling ? null : (validated.shippingAddress ?? null),
      formattedAddress,
      now,
      customerId,
    ]
  );

  await enqueueOutbox('CUSTOMER', customerId, 'UPDATE', {
    id: customerId,
    buildingNumber: validated.flatBuilding,
    areaLocality: validated.areaLocality,
    pincode: validated.pincode,
    city: validated.city,
    state: validated.state,
    shippingSameAsBilling: validated.shippingSameAsBilling,
    shippingAddress: validated.shippingSameAsBilling ? null : validated.shippingAddress,
    address: formattedAddress,
    updatedAt: now,
  });
}

export async function updateCustomerProfile(
  dbOrCustomerId: SQLite.SQLiteDatabase | string,
  customerIdOrData: string | UpdateCustomerProfileInput,
  maybeData?: UpdateCustomerProfileInput
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let customerId: string;
  let profileData: UpdateCustomerProfileInput;

  if (typeof dbOrCustomerId === 'string') {
    db = await getLocalDb();
    customerId = dbOrCustomerId;
    profileData = customerIdOrData as UpdateCustomerProfileInput;
  } else {
    db = dbOrCustomerId;
    customerId = customerIdOrData as string;
    profileData = maybeData!;
  }

  const validated = UpdateCustomerProfileSchema.parse(profileData);
  const setClauses: string[] = [];
  const params: any[] = [];

  if (validated.name !== undefined) {
    setClauses.push('name = ?');
    params.push(validated.name);
  }
  if (validated.phone !== undefined) {
    setClauses.push('phone = ?');
    params.push(validated.phone);
  }
  if (validated.email !== undefined) {
    setClauses.push('email = ?');
    params.push(validated.email);
  }
  if (validated.notes !== undefined) {
    setClauses.push('notes = ?');
    params.push(validated.notes);
  }
  if (validated.gstin !== undefined) {
    setClauses.push('gstin = ?');
    params.push(validated.gstin);
  }
  if (validated.photoUri !== undefined) {
    setClauses.push('photo_uri = ?');
    params.push(validated.photoUri);
  }
  if (validated.smsLanguage !== undefined) {
    setClauses.push('sms_language = ?');
    params.push(validated.smsLanguage);
  }
  if (validated.smsEnabled !== undefined) {
    setClauses.push('sms_enabled = ?');
    params.push(validated.smsEnabled ? 1 : 0);
  }

  if (setClauses.length === 0) return;

  const now = new Date().toISOString();
  setClauses.push('version = version + 1');
  setClauses.push('updated_at = ?');
  params.push(now);

  params.push(customerId);

  await db.runAsync(`UPDATE customers SET ${setClauses.join(', ')} WHERE id = ?`, params);

  await enqueueOutbox('CUSTOMER', customerId, 'UPDATE', {
    id: customerId,
    ...validated,
    updatedAt: now,
  });
}
export const updateLocalCustomerProfile = updateCustomerProfile;

export async function deleteCustomer(
  dbOrCustomerId: SQLite.SQLiteDatabase | string,
  maybeCustomerId?: string
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let customerId: string;

  if (typeof dbOrCustomerId === 'string') {
    db = await getLocalDb();
    customerId = dbOrCustomerId;
  } else {
    db = dbOrCustomerId;
    customerId = maybeCustomerId!;
  }

  // 1. Check customer existence
  const customer = await db.getFirstAsync<{ id: string; name: string }>(
    `SELECT id, name FROM customers WHERE id = ?`,
    [customerId]
  );
  if (!customer) {
    throw new Error(`Customer with id ${customerId} not found.`);
  }

  // 2. Hierarchy invariant check: parent cannot be archived while having active sub-customers
  const subRow = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) as count FROM customers WHERE parent_customer_id = ? AND is_archived = 0`,
    [customerId]
  );
  const activeSubCount = subRow?.count ?? 0;
  if (activeSubCount > 0) {
    throw new Error(
      `Cannot delete customer with ${activeSubCount} active sub-customer(s). Reassign or delete sub-customers first.`
    );
  }

  // 3. Perform soft-delete
  const now = new Date().toISOString();
  await db.runAsync(
    `UPDATE customers SET is_archived = 1, version = version + 1, updated_at = ? WHERE id = ?`,
    [now, customerId]
  );

  // 4. Enqueue sync outbox mutation
  await enqueueOutbox('CUSTOMER', customerId, 'UPDATE', {
    id: customerId,
    isArchived: true,
    updatedAt: now,
  });
}
export const deleteLocalCustomer = deleteCustomer;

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
    buildingNumber: customerRow.building_number ?? null,
    areaLocality: customerRow.area_locality ?? null,
    pincode: customerRow.pincode ?? null,
    city: customerRow.city ?? null,
    state: customerRow.state ?? null,
    shippingSameAsBilling:
      customerRow.shipping_same_as_billing !== undefined &&
      customerRow.shipping_same_as_billing !== null
        ? customerRow.shipping_same_as_billing !== 0
        : true,
    shippingAddress: customerRow.shipping_address ?? null,
    gstin: customerRow.gstin ?? null,
    photoUri: customerRow.photo_uri ?? null,
    smsLanguage: customerRow.sms_language ?? 'English',
    smsEnabled:
      customerRow.sms_enabled !== undefined && customerRow.sms_enabled !== null
        ? customerRow.sms_enabled !== 0
        : true,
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
      buildingNumber: parentRow.building_number ?? null,
      areaLocality: parentRow.area_locality ?? null,
      pincode: parentRow.pincode ?? null,
      city: parentRow.city ?? null,
      state: parentRow.state ?? null,
      shippingSameAsBilling:
        parentRow.shipping_same_as_billing !== undefined &&
        parentRow.shipping_same_as_billing !== null
          ? parentRow.shipping_same_as_billing !== 0
          : true,
      shippingAddress: parentRow.shipping_address ?? null,
      gstin: parentRow.gstin ?? null,
      photoUri: parentRow.photo_uri ?? null,
      smsLanguage: parentRow.sms_language ?? 'English',
      smsEnabled:
        parentRow.sms_enabled !== undefined && parentRow.sms_enabled !== null
          ? parentRow.sms_enabled !== 0
          : true,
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
  maybeCustomerIdOrBusinessId?: string,
  maybeBusinessId?: string
): Promise<LedgerEntry[]> {
  let db: SQLite.SQLiteDatabase;
  let customerId: string;
  let businessId: string | undefined;

  if (typeof dbOrCustomerId === 'string') {
    db = await getLocalDb();
    customerId = dbOrCustomerId;
    businessId = maybeCustomerIdOrBusinessId;
  } else {
    db = dbOrCustomerId;
    customerId = maybeCustomerIdOrBusinessId!;
    businessId = maybeBusinessId;
  }

  const query = businessId
    ? `SELECT * FROM ledger_entries WHERE customer_id = ? AND business_id = ? ORDER BY occurred_at ASC`
    : `SELECT * FROM ledger_entries WHERE customer_id = ? ORDER BY occurred_at ASC`;
  const params = businessId ? [customerId, businessId] : [customerId];

  const rows = await db.getAllAsync<any>(query, params);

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
      entry.createdAt || new Date().toISOString(),
      entry.updatedAt || new Date().toISOString(),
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

export async function getLocalLedgerEntryById(
  dbOrEntryId: SQLite.SQLiteDatabase | string,
  maybeEntryId?: string
): Promise<(LedgerEntry & { attachments?: any[] }) | null> {
  let db: SQLite.SQLiteDatabase;
  let entryId: string;
  if (typeof dbOrEntryId === 'string') {
    db = await getLocalDb();
    entryId = dbOrEntryId;
  } else {
    db = dbOrEntryId;
    entryId = maybeEntryId!;
  }

  const row = await db.getFirstAsync<any>(`SELECT * FROM ledger_entries WHERE id = ?`, [entryId]);
  if (!row) return null;

  const attRows = await db.getAllAsync<any>(
    `SELECT * FROM attachments WHERE entity_id = ? AND entity_type = 'LEDGER_ENTRY'`,
    [entryId]
  );

  return {
    id: row.id,
    businessId: row.business_id,
    customerId: row.customer_id,
    entryType: row.entry_type,
    openingBalanceType: row.opening_balance_type ?? null,
    amountMinor: row.amount_minor,
    currency: row.currency || 'INR',
    occurredAt: row.occurred_at,
    dueDate: row.due_date ?? null,
    description: row.description ?? '',
    paymentMethod: row.payment_method ?? null,
    reference: row.reference ?? null,
    attachmentUri: row.attachment_uri ?? null,
    status: row.status,
    reversalOfId: row.reversal_of_id ?? null,
    reversalReason: row.reversal_reason ?? null,
    createdByUserId: row.created_by_user_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    attachments: attRows.map((r) => ({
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
    })),
  };
}

export interface UpdateLedgerEntryInput {
  id: string;
  amountMinor?: number;
  entryType?: 'YOU_GAVE' | 'YOU_GOT' | 'OPENING_BALANCE';
  occurredAt?: string;
  dueDate?: string | null;
  description?: string;
  paymentMethod?: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'OTHER' | null;
  reference?: string | null;
  attachmentUri?: string | null;
  newAttachments?: Array<{
    id: string;
    localFilePath: string;
    fileName: string;
    contentType: string;
    fileSizeBytes: number;
  }>;
  removedAttachmentIds?: string[];
}

export async function updateLocalLedgerEntry(
  dbOrInput: SQLite.SQLiteDatabase | UpdateLedgerEntryInput,
  maybeInput?: UpdateLedgerEntryInput
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let input: UpdateLedgerEntryInput;
  if ('runAsync' in dbOrInput || 'execAsync' in dbOrInput) {
    db = dbOrInput as SQLite.SQLiteDatabase;
    input = maybeInput!;
  } else {
    db = await getLocalDb();
    input = dbOrInput as UpdateLedgerEntryInput;
  }

  const existing = await getLocalLedgerEntryById(db, input.id);
  if (!existing) {
    throw new Error(`Ledger entry not found: ${input.id}`);
  }
  if (existing.status === 'REVERSED') {
    throw new Error(`Cannot edit reversed ledger entry: ${input.id}`);
  }

  const now = new Date().toISOString();
  const updatedAmountMinor =
    input.amountMinor !== undefined ? input.amountMinor : existing.amountMinor;
  const updatedEntryType = input.entryType !== undefined ? input.entryType : existing.entryType;
  const updatedOccurredAt = input.occurredAt !== undefined ? input.occurredAt : existing.occurredAt;
  const updatedDueDate = input.dueDate !== undefined ? input.dueDate : existing.dueDate;
  const updatedDescription =
    input.description !== undefined ? input.description : existing.description;
  const updatedPaymentMethod =
    input.paymentMethod !== undefined ? input.paymentMethod : existing.paymentMethod;
  const updatedReference = input.reference !== undefined ? input.reference : existing.reference;
  const updatedAttachmentUri =
    input.attachmentUri !== undefined ? input.attachmentUri : existing.attachmentUri;

  await db.runAsync(
    `UPDATE ledger_entries SET
      amount_minor = ?,
      entry_type = ?,
      occurred_at = ?,
      due_date = ?,
      description = ?,
      payment_method = ?,
      reference = ?,
      attachment_uri = ?,
      updated_at = ?
     WHERE id = ?`,
    [
      updatedAmountMinor,
      updatedEntryType,
      updatedOccurredAt,
      updatedDueDate ?? null,
      updatedDescription ?? '',
      updatedPaymentMethod ?? null,
      updatedReference ?? null,
      updatedAttachmentUri ?? null,
      now,
      input.id,
    ]
  );

  // Manage attachments
  if (input.removedAttachmentIds && input.removedAttachmentIds.length > 0) {
    for (const attId of input.removedAttachmentIds) {
      await db.runAsync(`DELETE FROM attachments WHERE id = ? AND entity_id = ?`, [
        attId,
        input.id,
      ]);
    }
  }
  if (input.newAttachments && input.newAttachments.length > 0) {
    for (const att of input.newAttachments) {
      const fileKey = `${existing.businessId}/attachments/${att.id}.${att.contentType === 'application/pdf' ? 'pdf' : 'jpg'}`;
      await db.runAsync(
        `INSERT OR REPLACE INTO attachments (id, business_id, entity_type, entity_id, local_file_path, file_key, file_name, content_type, file_size_bytes, status, created_at, updated_at)
         VALUES (?, ?, 'LEDGER_ENTRY', ?, ?, ?, ?, ?, ?, 'pending_upload', ?, ?)`,
        [
          att.id,
          existing.businessId,
          input.id,
          att.localFilePath,
          fileKey,
          att.fileName,
          att.contentType,
          att.fileSizeBytes,
          now,
          now,
        ]
      );
    }
  }

  // Enqueue UPDATE into outbox
  await enqueueOutbox('LEDGER_ENTRY', input.id, 'UPDATE', {
    id: input.id,
    customerId: existing.customerId,
    businessId: existing.businessId,
    entryType: updatedEntryType,
    amountMinor: updatedAmountMinor,
    occurredAt: updatedOccurredAt,
    dueDate: updatedDueDate,
    description: updatedDescription,
    paymentMethod: updatedPaymentMethod,
    reference: updatedReference,
    attachmentUri: updatedAttachmentUri,
    updatedAt: now,
  });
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
        `INSERT INTO stock_movements (id, business_id, item_id, movement_type, quantity_change, quantity, unit, rate_minor, reason, reference_id, occurred_at, created_by_user_id, created_at)
         VALUES (?, ?, ?, 'INVOICE_SALE', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          movId,
          invoice.businessId,
          item.itemId,
          -Math.abs(item.quantity),
          Math.abs(item.quantity),
          item.unit ?? null,
          item.unitPriceMinor,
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

export async function getLocalDashboardMetrics(
  dbOrBusinessId: SQLite.SQLiteDatabase | string,
  maybeBusinessId?: string
) {
  let db: SQLite.SQLiteDatabase;
  let businessId: string;

  if (typeof dbOrBusinessId === 'string') {
    db = await getLocalDb();
    businessId = dbOrBusinessId;
  } else {
    db = dbOrBusinessId;
    businessId = maybeBusinessId!;
  }

  // 1. Customers: calculate total receivables ("You will get")
  const customers = await getLocalCustomers(db, businessId);
  let totalReceivableMinor = 0;
  for (const c of customers) {
    if (c.balance.netBalanceMinor > 0) {
      totalReceivableMinor += c.balance.netBalanceMinor;
    }
  }

  // 2. Suppliers: calculate real total payables ("You will give") from active suppliers
  const suppliers = await getLocalSuppliers(db, businessId);
  let totalPayableMinor = 0;
  for (const s of suppliers) {
    // In supplier ledger: netBalanceMinor > 0 means merchant owes supplier (Payable debt)
    if (s.balance.netBalanceMinor > 0) {
      totalPayableMinor += s.balance.netBalanceMinor;
    }
  }

  // Check overdue entries
  const todayStr = new Date().toISOString().slice(0, 10);
  const overdueRows = await db.getAllAsync<any>(
    `SELECT DISTINCT customer_id FROM ledger_entries
     WHERE business_id = ? AND entry_type = 'YOU_GAVE' AND status = 'POSTED' AND due_date < ?`,
    [businessId, todayStr]
  );
  const overdueCustomersCount = overdueRows.length;

  // Recent transactions
  const recentRows = await db.getAllAsync<any>(
    `SELECT l.*, c.name as customer_name FROM ledger_entries l
     JOIN customers c ON l.customer_id = c.id
     WHERE l.business_id = ? ORDER BY l.occurred_at DESC LIMIT 10`,
    [businessId]
  );

  // Low stock items count
  const lowStockRows = await db.getAllAsync<any>(
    `SELECT COUNT(*) as count FROM inventory_items WHERE business_id = ? AND COALESCE(kind, 'PRODUCT') = 'PRODUCT' AND low_stock_threshold IS NOT NULL AND current_stock <= low_stock_threshold AND is_archived = 0`,
    [businessId]
  );
  const lowStockCount = lowStockRows[0]?.count ?? 0;

  return {
    totalCustomers: customers.length,
    totalSuppliers: suppliers.length,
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
  entityType: 'LEDGER_ENTRY' | 'EXPENSE' | 'PAYMENT' | 'SUPPLIER_LEDGER_ENTRY';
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

  const now = new Date().toISOString();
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
    attachment.status || 'pending_upload',
    attachment.uploadError ?? null,
    attachment.createdAt || now,
    attachment.updatedAt || now,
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

// ================= SUPPLIERS & ROLE CONVERSION (M7) =================

export async function saveLocalSupplier(
  dbOrSupplier: SQLite.SQLiteDatabase | Supplier,
  supplierOrOpeningMinor?: Supplier | number,
  openingMinorOrType?: number | ('YOU_GAVE' | 'YOU_GOT'),
  maybeType?: 'YOU_GAVE' | 'YOU_GOT'
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let supplier: Supplier;
  let openingBalanceMinor = 0;
  let openingBalanceType: 'YOU_GAVE' | 'YOU_GOT' = 'YOU_GOT';

  if ('execAsync' in dbOrSupplier || 'runAsync' in dbOrSupplier) {
    db = dbOrSupplier as SQLite.SQLiteDatabase;
    supplier = supplierOrOpeningMinor as Supplier;
    openingBalanceMinor =
      typeof openingMinorOrType === 'number'
        ? openingMinorOrType
        : (supplier.openingBalanceMinor ?? 0);
    openingBalanceType = maybeType ?? supplier.openingBalanceType ?? 'YOU_GOT';
  } else {
    db = await getLocalDb();
    supplier = dbOrSupplier as Supplier;
    openingBalanceMinor =
      typeof supplierOrOpeningMinor === 'number'
        ? supplierOrOpeningMinor
        : (supplier.openingBalanceMinor ?? 0);
    openingBalanceType =
      (openingMinorOrType as 'YOU_GAVE' | 'YOU_GOT') ?? supplier.openingBalanceType ?? 'YOU_GOT';
  }

  const now = new Date().toISOString();
  const createdAt = supplier.createdAt || now;
  const updatedAt = supplier.updatedAt || now;

  supplier.openingBalanceMinor = openingBalanceMinor;
  supplier.openingBalanceType = openingBalanceType;

  await db.runAsync(
    `INSERT OR REPLACE INTO suppliers (
      id, business_id, name, phone, address, email, gstin, notes,
      opening_balance_minor, opening_balance_type,
      building_number, area_locality, pincode, city, state,
      shipping_same_as_billing, shipping_address, photo_uri, sms_language, sms_enabled,
      is_archived, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      supplier.id,
      supplier.businessId,
      supplier.name,
      supplier.phone ?? null,
      supplier.address ?? null,
      supplier.email ?? null,
      supplier.gstin ?? null,
      supplier.notes ?? null,
      openingBalanceMinor,
      openingBalanceType,
      supplier.buildingNumber ?? null,
      supplier.areaLocality ?? null,
      supplier.pincode ?? null,
      supplier.city ?? null,
      supplier.state ?? null,
      supplier.shippingSameAsBilling !== undefined ? (supplier.shippingSameAsBilling ? 1 : 0) : 1,
      supplier.shippingAddress ?? null,
      supplier.photoUri ?? null,
      supplier.smsLanguage ?? 'English',
      supplier.smsEnabled !== undefined ? (supplier.smsEnabled ? 1 : 0) : 1,
      supplier.isArchived ? 1 : 0,
      (supplier as any).version ?? 1,
      createdAt,
      updatedAt,
    ]
  );

  // Enqueue outbox mutation
  await enqueueOutbox('SUPPLIER' as any, supplier.id, 'INSERT', supplier as any);

  // If opening balance > 0, ensure initial opening ledger entry exists
  if (openingBalanceMinor > 0) {
    const existingOpening = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM supplier_ledger_entries WHERE supplier_id = ? AND entry_type = 'OPENING_BALANCE'`,
      [supplier.id]
    );

    if (!existingOpening) {
      const openingEntry: SupplierLedgerEntry = {
        id: generateUUID(),
        businessId: supplier.businessId,
        supplierId: supplier.id,
        entryType: 'OPENING_BALANCE',
        openingBalanceType,
        amountMinor: openingBalanceMinor,
        currency: 'INR',
        occurredAt: createdAt,
        dueDate: null,
        description: 'Opening Balance',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt,
        updatedAt,
      };
      await saveLocalSupplierTransaction(db, openingEntry);
    }
  }
}

export async function getLocalSuppliers(
  dbOrBusinessId: SQLite.SQLiteDatabase | string,
  maybeBusinessId?: string
): Promise<
  Array<
    Supplier & {
      balance: SupplierBalanceSummary;
      lastActivityAt?: string | null;
      entryCount?: number;
    }
  >
> {
  let db: SQLite.SQLiteDatabase;
  let businessId: string;

  if (typeof dbOrBusinessId === 'string') {
    db = await getLocalDb();
    businessId = dbOrBusinessId;
  } else {
    db = dbOrBusinessId;
    businessId = maybeBusinessId!;
  }

  const rows = await db.getAllAsync<any>(
    `SELECT * FROM suppliers WHERE business_id = ? AND is_archived = 0 ORDER BY name ASC`,
    [businessId]
  );

  const result: Array<
    Supplier & {
      balance: SupplierBalanceSummary;
      lastActivityAt?: string | null;
      entryCount?: number;
    }
  > = [];
  for (const row of rows) {
    const entries = await getLocalSupplierLedger(db, row.id);
    const balance = calculateSupplierBalance(entries);
    const lastEntry = entries.length > 0 ? entries[entries.length - 1] : null;
    const lastActivityAt = lastEntry
      ? lastEntry.occurredAt || (lastEntry as any).transactionDate
      : row.created_at || null;
    result.push({
      id: row.id,
      businessId: row.business_id,
      name: row.name,
      phone: row.phone,
      address: row.address,
      email: row.email,
      gstin: row.gstin,
      notes: row.notes,
      openingBalanceMinor: row.opening_balance_minor ?? 0,
      openingBalanceType: row.opening_balance_type ?? 'YOU_GOT',
      buildingNumber: row.building_number ?? null,
      areaLocality: row.area_locality ?? null,
      pincode: row.pincode ?? null,
      city: row.city ?? null,
      state: row.state ?? null,
      shippingSameAsBilling:
        row.shipping_same_as_billing !== undefined && row.shipping_same_as_billing !== null
          ? row.shipping_same_as_billing !== 0
          : true,
      shippingAddress: row.shipping_address ?? null,
      photoUri: row.photo_uri ?? null,
      smsLanguage: row.sms_language ?? 'English',
      smsEnabled:
        row.sms_enabled !== undefined && row.sms_enabled !== null ? row.sms_enabled !== 0 : true,
      isArchived: row.is_archived === 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      balance,
      lastActivityAt,
      entryCount: entries.length,
    });
  }
  return result;
}

export async function deleteSupplier(
  dbOrSupplierId: SQLite.SQLiteDatabase | string,
  maybeSupplierId?: string
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let supplierId: string;

  if (typeof dbOrSupplierId === 'string') {
    db = await getLocalDb();
    supplierId = dbOrSupplierId;
  } else {
    db = dbOrSupplierId;
    supplierId = maybeSupplierId!;
  }

  const supplier = await db.getFirstAsync<any>(`SELECT * FROM suppliers WHERE id = ?`, [
    supplierId,
  ]);
  if (!supplier) {
    throw new Error(`Supplier with id ${supplierId} not found`);
  }

  const now = new Date().toISOString();
  await db.runAsync(
    `UPDATE suppliers SET is_archived = 1, version = version + 1, updated_at = ? WHERE id = ?`,
    [now, supplierId]
  );

  await enqueueOutbox('SUPPLIER' as any, supplierId, 'UPDATE', {
    id: supplierId,
    isArchived: true,
    updatedAt: now,
  });
}
export const deleteLocalSupplier = deleteSupplier;

export async function reverseLocalSupplierLedgerEntry(
  entryId: string,
  reason: string
): Promise<void> {
  const db = await getLocalDb();
  const now = new Date().toISOString();
  await db.runAsync(
    `UPDATE supplier_ledger_entries SET status = 'REVERSED', reversal_reason = ?, updated_at = ? WHERE id = ?`,
    [reason, now, entryId]
  );

  const rows = await db.getAllAsync<any>(`SELECT * FROM supplier_ledger_entries WHERE id = ?`, [
    entryId,
  ]);
  if (rows[0]) {
    await enqueueOutbox('SUPPLIER_LEDGER_ENTRY' as any, entryId, 'UPDATE', {
      id: entryId,
      status: 'REVERSED',
      reversalReason: reason,
    });
  }
}

export async function getLocalSupplierLedgerEntryById(
  dbOrEntryId: SQLite.SQLiteDatabase | string,
  maybeEntryId?: string
): Promise<(SupplierLedgerEntry & { attachments?: string; attachmentsList?: any[] }) | null> {
  let db: SQLite.SQLiteDatabase;
  let entryId: string;
  if (typeof dbOrEntryId === 'string') {
    db = await getLocalDb();
    entryId = dbOrEntryId;
  } else {
    db = dbOrEntryId;
    entryId = maybeEntryId!;
  }

  const row = await db.getFirstAsync<any>(`SELECT * FROM supplier_ledger_entries WHERE id = ?`, [
    entryId,
  ]);
  if (!row) return null;

  const attRows = await db.getAllAsync<any>(
    `SELECT * FROM attachments WHERE entity_id = ? AND entity_type = 'SUPPLIER_LEDGER_ENTRY'`,
    [entryId]
  );

  return {
    id: row.id,
    businessId: row.business_id,
    supplierId: row.supplier_id,
    entryType: row.entry_type,
    openingBalanceType: row.opening_balance_type ?? null,
    amountMinor: row.amount_minor,
    currency: row.currency || 'INR',
    occurredAt: row.occurred_at || row.transaction_date,
    dueDate: row.due_date ?? null,
    description: row.description ?? '',
    paymentMethod: row.payment_method ?? null,
    reference: row.reference ?? null,
    attachmentUri: row.attachment_uri ?? null,
    attachments: row.attachments ?? '[]',
    status: row.status || 'POSTED',
    reversalOfId: row.reversal_of_id ?? null,
    reversalReason: row.reversal_reason ?? null,
    createdByUserId: row.created_by_user_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    attachmentsList: attRows.map((r) => ({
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
    })),
  };
}

export interface UpdateSupplierLedgerEntryInput {
  id: string;
  amountMinor?: number;
  entryType?: 'YOU_GAVE' | 'YOU_GOT' | 'OPENING_BALANCE';
  occurredAt?: string;
  transactionDate?: string;
  dueDate?: string | null;
  description?: string;
  paymentMethod?: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'OTHER' | null;
  reference?: string | null;
  attachmentUri?: string | null;
  attachments?: string;
  newAttachments?: Array<{
    id: string;
    localFilePath: string;
    fileName: string;
    contentType: string;
    fileSizeBytes: number;
  }>;
  removedAttachmentIds?: string[];
}

export async function updateLocalSupplierLedgerEntry(
  dbOrInput: SQLite.SQLiteDatabase | UpdateSupplierLedgerEntryInput,
  maybeInput?: UpdateSupplierLedgerEntryInput
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let input: UpdateSupplierLedgerEntryInput;
  if ('runAsync' in dbOrInput || 'execAsync' in dbOrInput) {
    db = dbOrInput as SQLite.SQLiteDatabase;
    input = maybeInput!;
  } else {
    db = await getLocalDb();
    input = dbOrInput as UpdateSupplierLedgerEntryInput;
  }

  const existing = await getLocalSupplierLedgerEntryById(db, input.id);
  if (!existing) {
    throw new Error(`Supplier ledger entry not found: ${input.id}`);
  }
  if (existing.status === 'REVERSED') {
    throw new Error(`Cannot edit reversed supplier ledger entry: ${input.id}`);
  }

  const now = new Date().toISOString();
  const dateVal = input.occurredAt || input.transactionDate || existing.occurredAt || now;
  const updatedAmountMinor =
    input.amountMinor !== undefined ? input.amountMinor : existing.amountMinor;
  const updatedEntryType = input.entryType !== undefined ? input.entryType : existing.entryType;
  const updatedDueDate = input.dueDate !== undefined ? input.dueDate : existing.dueDate;
  const updatedDescription =
    input.description !== undefined ? input.description : existing.description;
  const updatedPaymentMethod =
    input.paymentMethod !== undefined ? input.paymentMethod : existing.paymentMethod;
  const updatedReference = input.reference !== undefined ? input.reference : existing.reference;
  const updatedAttachmentUri =
    input.attachmentUri !== undefined ? input.attachmentUri : existing.attachmentUri;
  const updatedAttachments =
    input.attachments !== undefined ? input.attachments : existing.attachments || '[]';
  const nextVersion = ((existing as any).version ?? 1) + 1;

  await db.runAsync(
    `UPDATE supplier_ledger_entries SET
      amount_minor = ?,
      entry_type = ?,
      occurred_at = ?,
      transaction_date = ?,
      due_date = ?,
      description = ?,
      payment_method = ?,
      reference = ?,
      attachment_uri = ?,
      attachments = ?,
      is_synced = 0,
      version = ?,
      updated_at = ?
     WHERE id = ?`,
    [
      updatedAmountMinor,
      updatedEntryType,
      dateVal,
      dateVal,
      updatedDueDate ?? null,
      updatedDescription ?? '',
      updatedPaymentMethod ?? null,
      updatedReference ?? null,
      updatedAttachmentUri ?? null,
      updatedAttachments ?? '[]',
      nextVersion,
      now,
      input.id,
    ]
  );

  // Manage attachments
  if (input.removedAttachmentIds && input.removedAttachmentIds.length > 0) {
    for (const attId of input.removedAttachmentIds) {
      await db.runAsync(`DELETE FROM attachments WHERE id = ? AND entity_id = ?`, [
        attId,
        input.id,
      ]);
    }
  }
  if (input.newAttachments && input.newAttachments.length > 0) {
    for (const att of input.newAttachments) {
      const fileKey = `${existing.businessId}/attachments/${att.id}.${att.contentType === 'application/pdf' ? 'pdf' : 'jpg'}`;
      await db.runAsync(
        `INSERT OR REPLACE INTO attachments (id, business_id, entity_type, entity_id, local_file_path, file_key, file_name, content_type, file_size_bytes, status, created_at, updated_at)
         VALUES (?, ?, 'SUPPLIER_LEDGER_ENTRY', ?, ?, ?, ?, ?, ?, 'pending_upload', ?, ?)`,
        [
          att.id,
          existing.businessId,
          input.id,
          att.localFilePath,
          fileKey,
          att.fileName,
          att.contentType,
          att.fileSizeBytes,
          now,
          now,
        ]
      );
    }
  }

  // Enqueue UPDATE into outbox
  await enqueueOutbox('SUPPLIER_LEDGER_ENTRY' as any, input.id, 'UPDATE', {
    id: input.id,
    supplierId: existing.supplierId,
    businessId: existing.businessId,
    entryType: updatedEntryType,
    amountMinor: updatedAmountMinor,
    occurredAt: dateVal,
    transactionDate: dateVal,
    dueDate: updatedDueDate,
    description: updatedDescription,
    paymentMethod: updatedPaymentMethod,
    reference: updatedReference,
    attachmentUri: updatedAttachmentUri,
    version: nextVersion,
    updatedAt: now,
  });
}

export async function getLocalSupplierLedgerWithRunningBalances(
  dbOrSupplierId: SQLite.SQLiteDatabase | string,
  maybeSupplierId?: string
): Promise<ReturnType<typeof calculateSupplierRunningBalances>> {
  const entries = await getLocalSupplierLedger(dbOrSupplierId as any, maybeSupplierId);
  return calculateSupplierRunningBalances(entries);
}

export const getSupplierLedgerEntries = getLocalSupplierLedger;
export const insertSupplierLedgerEntry = saveLocalSupplierTransaction;

export async function getLocalSupplierById(
  dbOrSupplierId: SQLite.SQLiteDatabase | string,
  maybeSupplierId?: string
): Promise<Supplier | null> {
  let db: SQLite.SQLiteDatabase;
  let supplierId: string;

  if (typeof dbOrSupplierId === 'string') {
    db = await getLocalDb();
    supplierId = dbOrSupplierId;
  } else {
    db = dbOrSupplierId;
    supplierId = maybeSupplierId!;
  }

  const row = await db.getFirstAsync<any>(`SELECT * FROM suppliers WHERE id = ?`, [supplierId]);
  if (!row) return null;

  return {
    id: row.id,
    businessId: row.business_id,
    name: row.name,
    phone: row.phone,
    address: row.address,
    email: row.email,
    gstin: row.gstin,
    notes: row.notes,
    openingBalanceMinor: row.opening_balance_minor ?? 0,
    openingBalanceType: row.opening_balance_type ?? 'YOU_GOT',
    buildingNumber: row.building_number ?? null,
    areaLocality: row.area_locality ?? null,
    pincode: row.pincode ?? null,
    city: row.city ?? null,
    state: row.state ?? null,
    shippingSameAsBilling:
      row.shipping_same_as_billing !== undefined && row.shipping_same_as_billing !== null
        ? row.shipping_same_as_billing !== 0
        : true,
    shippingAddress: row.shipping_address ?? null,
    photoUri: row.photo_uri ?? null,
    smsLanguage: row.sms_language ?? 'English',
    smsEnabled:
      row.sms_enabled !== undefined && row.sms_enabled !== null ? row.sms_enabled !== 0 : true,
    isArchived: row.is_archived === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function saveLocalSupplierTransaction(
  dbOrEntry: SQLite.SQLiteDatabase | SupplierLedgerEntry,
  maybeEntry?: SupplierLedgerEntry
): Promise<void> {
  let db: SQLite.SQLiteDatabase;
  let entry: SupplierLedgerEntry;

  if ('execAsync' in dbOrEntry || 'runAsync' in dbOrEntry) {
    db = dbOrEntry as SQLite.SQLiteDatabase;
    entry = maybeEntry!;
  } else {
    db = await getLocalDb();
    entry = dbOrEntry as SupplierLedgerEntry;
  }

  const dateVal = entry.occurredAt || (entry as any).transactionDate || new Date().toISOString();
  const attachmentsStr =
    (entry as any).attachments != null
      ? typeof (entry as any).attachments === 'string'
        ? (entry as any).attachments
        : JSON.stringify((entry as any).attachments)
      : entry.attachmentUri
        ? JSON.stringify([entry.attachmentUri])
        : '[]';

  await db.runAsync(
    `INSERT OR REPLACE INTO supplier_ledger_entries (
      id, business_id, supplier_id, entry_type, opening_balance_type, amount_minor,
      currency, occurred_at, transaction_date, due_date, description,
      payment_method, reference, attachment_uri, attachments, status,
      reversal_of_id, reversal_reason, created_by_user_id, is_synced, version,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.id,
      entry.businessId,
      entry.supplierId,
      entry.entryType,
      entry.openingBalanceType ?? null,
      entry.amountMinor,
      entry.currency || 'INR',
      dateVal,
      dateVal,
      entry.dueDate ?? null,
      entry.description ?? '',
      entry.paymentMethod ?? null,
      entry.reference ?? null,
      entry.attachmentUri ?? null,
      attachmentsStr,
      entry.status || 'POSTED',
      entry.reversalOfId ?? null,
      entry.reversalReason ?? null,
      entry.createdByUserId ?? null,
      (entry as any).isSynced ? 1 : 0,
      (entry as any).version ?? 1,
      entry.createdAt || dateVal,
      entry.updatedAt || dateVal,
    ]
  );

  await enqueueOutbox('SUPPLIER_LEDGER_ENTRY' as any, entry.id, 'INSERT', entry as any);
}

export async function getLocalSupplierLedger(
  dbOrSupplierId: SQLite.SQLiteDatabase | string,
  maybeSupplierId?: string
): Promise<SupplierLedgerEntry[]> {
  let db: SQLite.SQLiteDatabase;
  let supplierId: string;

  if (typeof dbOrSupplierId === 'string') {
    db = await getLocalDb();
    supplierId = dbOrSupplierId;
  } else {
    db = dbOrSupplierId;
    supplierId = maybeSupplierId!;
  }

  const rows = await db.getAllAsync<any>(
    `SELECT * FROM supplier_ledger_entries
     WHERE supplier_id = ?
     ORDER BY COALESCE(occurred_at, transaction_date) ASC, created_at ASC`,
    [supplierId]
  );

  return rows.map((r) => ({
    id: r.id,
    businessId: r.business_id,
    supplierId: r.supplier_id,
    entryType: r.entry_type,
    openingBalanceType: r.opening_balance_type ?? null,
    amountMinor: r.amount_minor,
    currency: r.currency || 'INR',
    occurredAt: r.occurred_at || r.transaction_date,
    transactionDate: r.transaction_date || r.occurred_at,
    dueDate: r.due_date ?? null,
    description: r.description ?? '',
    paymentMethod: r.payment_method ?? null,
    reference: r.reference ?? null,
    attachmentUri: r.attachment_uri ?? null,
    attachments: r.attachments ?? '[]',
    status: r.status || 'POSTED',
    reversalOfId: r.reversal_of_id ?? null,
    reversalReason: r.reversal_reason ?? null,
    createdByUserId: r.created_by_user_id ?? null,
    isSynced: r.is_synced === 1,
    version: r.version ?? 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function convertCustomerToSupplier(
  dbOrCustomerId: SQLite.SQLiteDatabase | string,
  maybeCustomerId?: string
): Promise<string> {
  let db: SQLite.SQLiteDatabase;
  let customerId: string;

  if (typeof dbOrCustomerId === 'string') {
    db = await getLocalDb();
    customerId = dbOrCustomerId;
  } else {
    db = dbOrCustomerId;
    customerId = maybeCustomerId!;
  }

  let resultingSupplierId = customerId;

  await db.withTransactionAsync(async () => {
    const now = new Date().toISOString();

    // 1. Fetch customer
    const customer = await db.getFirstAsync<any>(`SELECT * FROM customers WHERE id = ?`, [
      customerId,
    ]);
    if (!customer) {
      throw new Error(`Customer with id ${customerId} not found.`);
    }

    // 2. Fetch active sub-customers count
    const subRow = await db.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) as count FROM customers WHERE parent_customer_id = ? AND is_archived = 0`,
      [customerId]
    );
    const activeSubCustomerCount = subRow?.count ?? 0;

    // 3. Domain validation
    const validation = validateCustomerToSupplierConversion({
      customer: {
        id: customer.id,
        businessId: customer.business_id,
        name: customer.name,
        phone: customer.phone,
        address: customer.address,
        email: customer.email,
        notes: customer.notes,
        parentCustomerId: customer.parent_customer_id,
        openingBalanceMinor: 0,
        openingBalanceType: customer.opening_balance_type,
        isArchived: customer.is_archived === 1,
      },
      activeSubCustomerCount,
    });

    if (!validation.valid) {
      throw new Error(validation.error || 'Customer to supplier conversion validation failed.');
    }

    // 4. Count existing ledger entries to verify migration count
    const countRow = await db.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) as count FROM ledger_entries WHERE customer_id = ?`,
      [customerId]
    );
    const sourceCount = countRow?.count ?? 0;

    // 5. Upsert into suppliers table preserving ID
    const existingSupplier = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM suppliers WHERE id = ?`,
      [customerId]
    );

    if (existingSupplier) {
      await db.runAsync(
        `UPDATE suppliers SET
           business_id = ?, name = ?, phone = ?, address = ?, email = ?,
           notes = ?, opening_balance_type = ?,
           building_number = ?, area_locality = ?, pincode = ?, city = ?, state = ?,
           shipping_same_as_billing = ?, shipping_address = ?, gstin = ?, photo_uri = ?,
           sms_language = ?, sms_enabled = ?, is_archived = 0, updated_at = ?
         WHERE id = ?`,
        [
          customer.business_id,
          customer.name,
          customer.phone,
          customer.address,
          customer.email,
          customer.notes,
          customer.opening_balance_type ?? 'YOU_GAVE',
          customer.building_number ?? null,
          customer.area_locality ?? null,
          customer.pincode ?? null,
          customer.city ?? null,
          customer.state ?? null,
          customer.shipping_same_as_billing !== undefined &&
          customer.shipping_same_as_billing !== null
            ? customer.shipping_same_as_billing
            : 1,
          customer.shipping_address ?? null,
          customer.gstin ?? null,
          customer.photo_uri ?? null,
          customer.sms_language ?? 'English',
          customer.sms_enabled !== undefined && customer.sms_enabled !== null
            ? customer.sms_enabled
            : 1,
          now,
          customerId,
        ]
      );
    } else {
      await db.runAsync(
        `INSERT INTO suppliers (
           id, business_id, name, phone, address, email, gstin, notes,
           opening_balance_minor, opening_balance_type,
           building_number, area_locality, pincode, city, state,
           shipping_same_as_billing, shipping_address, photo_uri, sms_language, sms_enabled,
           is_archived, version, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
        [
          customerId,
          customer.business_id,
          customer.name,
          customer.phone,
          customer.address,
          customer.email,
          customer.gstin ?? null,
          customer.notes,
          customer.opening_balance_type ?? 'YOU_GAVE',
          customer.building_number ?? null,
          customer.area_locality ?? null,
          customer.pincode ?? null,
          customer.city ?? null,
          customer.state ?? null,
          customer.shipping_same_as_billing !== undefined &&
          customer.shipping_same_as_billing !== null
            ? customer.shipping_same_as_billing
            : 1,
          customer.shipping_address ?? null,
          customer.photo_uri ?? null,
          customer.sms_language ?? 'English',
          customer.sms_enabled !== undefined && customer.sms_enabled !== null
            ? customer.sms_enabled
            : 1,
          customer.created_at,
          now,
        ]
      );
    }

    // 6. Migrate ledger entries to supplier_ledger_entries
    if (sourceCount > 0) {
      await db.runAsync(
        `INSERT INTO supplier_ledger_entries (
           id, business_id, supplier_id, entry_type, opening_balance_type,
           amount_minor, currency, occurred_at, transaction_date, due_date, description,
           payment_method, reference, attachment_uri, attachments, status, reversal_of_id,
           reversal_reason, created_by_user_id, is_synced, version, created_at, updated_at
         )
         SELECT
           id, business_id, customer_id, entry_type,
           COALESCE(opening_balance_type, CASE WHEN entry_type = 'OPENING_BALANCE' THEN 'YOU_GAVE' ELSE NULL END),
           amount_minor, currency, occurred_at, occurred_at, due_date, description,
           payment_method, reference, attachment_uri, '[]', status, reversal_of_id,
           reversal_reason, created_by_user_id, 0, 1, created_at, updated_at
         FROM ledger_entries
         WHERE customer_id = ?`,
        [customerId]
      );

      // 7. Verify migrated count matches source count
      const destRow = await db.getFirstAsync<{ count: number }>(
        `SELECT COUNT(*) as count FROM supplier_ledger_entries WHERE supplier_id = ?`,
        [customerId]
      );
      const destCount = destRow?.count ?? 0;

      if (destCount !== sourceCount) {
        throw new Error(
          `Conversion invariant failed: expected ${sourceCount} ledger entries, migrated ${destCount}. Rolling back.`
        );
      }

      // 8. Delete entries from customer ledger
      await db.runAsync(`DELETE FROM ledger_entries WHERE customer_id = ?`, [customerId]);

      // 9. Update attachments entity_type for moved entries
      await db.runAsync(
        `UPDATE attachments
         SET entity_type = 'SUPPLIER_LEDGER_ENTRY', updated_at = ?
         WHERE entity_id IN (SELECT id FROM supplier_ledger_entries WHERE supplier_id = ?)`,
        [now, customerId]
      );
    }

    // 10. Soft-delete / archive original customer
    await db.runAsync(`UPDATE customers SET is_archived = 1, updated_at = ? WHERE id = ?`, [
      now,
      customerId,
    ]);

    // 11. Enqueue outbox mutations for offline sync
    await enqueueOutbox('CUSTOMER', customerId, 'UPDATE', {
      id: customerId,
      isArchived: true,
      updatedAt: now,
    });
    await enqueueOutbox('SUPPLIER' as any, customerId, 'CREATE' as any, {
      id: customerId,
      businessId: customer.business_id,
      name: customer.name,
      phone: customer.phone,
      address: customer.address,
      email: customer.email,
      isArchived: false,
      updatedAt: now,
    });

    resultingSupplierId = customerId;
  });

  return resultingSupplierId;
}

export async function convertSupplierToCustomer(
  dbOrSupplierId: SQLite.SQLiteDatabase | string,
  maybeSupplierId?: string
): Promise<string> {
  let db: SQLite.SQLiteDatabase;
  let supplierId: string;

  if (typeof dbOrSupplierId === 'string') {
    db = await getLocalDb();
    supplierId = dbOrSupplierId;
  } else {
    db = dbOrSupplierId;
    supplierId = maybeSupplierId!;
  }

  let resultingCustomerId = supplierId;

  await db.withTransactionAsync(async () => {
    const now = new Date().toISOString();

    // 1. Fetch supplier
    const supplier = await db.getFirstAsync<any>(`SELECT * FROM suppliers WHERE id = ?`, [
      supplierId,
    ]);
    if (!supplier) {
      throw new Error(`Supplier with id ${supplierId} not found.`);
    }

    // 2. Domain validation
    const validation = validateSupplierToCustomerConversion({
      supplier: {
        id: supplier.id,
        businessId: supplier.business_id,
        name: supplier.name,
        phone: supplier.phone,
        address: supplier.address,
        email: supplier.email,
        gstin: supplier.gstin,
        notes: supplier.notes,
        openingBalanceMinor: 0,
        openingBalanceType: supplier.opening_balance_type,
        isArchived: supplier.is_archived === 1,
      },
    });

    if (!validation.valid) {
      throw new Error(validation.error || 'Supplier to customer conversion validation failed.');
    }

    // 3. Count existing supplier entries
    const countRow = await db.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) as count FROM supplier_ledger_entries WHERE supplier_id = ?`,
      [supplierId]
    );
    const sourceCount = countRow?.count ?? 0;

    // 4. Upsert into customers table (always independent: parent_customer_id = NULL)
    const existingCustomer = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM customers WHERE id = ?`,
      [supplierId]
    );

    if (existingCustomer) {
      await db.runAsync(
        `UPDATE customers SET
           business_id = ?, name = ?, phone = ?, address = ?, email = ?,
           notes = ?, parent_customer_id = NULL, opening_balance_type = ?,
           building_number = ?, area_locality = ?, pincode = ?, city = ?, state = ?,
           shipping_same_as_billing = ?, shipping_address = ?, gstin = ?, photo_uri = ?,
           sms_language = ?, sms_enabled = ?, is_archived = 0, updated_at = ?
         WHERE id = ?`,
        [
          supplier.business_id,
          supplier.name,
          supplier.phone,
          supplier.address,
          supplier.email,
          supplier.notes,
          supplier.opening_balance_type ?? 'YOU_GOT',
          supplier.building_number ?? null,
          supplier.area_locality ?? null,
          supplier.pincode ?? null,
          supplier.city ?? null,
          supplier.state ?? null,
          supplier.shipping_same_as_billing !== undefined &&
          supplier.shipping_same_as_billing !== null
            ? supplier.shipping_same_as_billing
            : 1,
          supplier.shipping_address ?? null,
          supplier.gstin ?? null,
          supplier.photo_uri ?? null,
          supplier.sms_language ?? 'English',
          supplier.sms_enabled !== undefined && supplier.sms_enabled !== null
            ? supplier.sms_enabled
            : 1,
          now,
          supplierId,
        ]
      );
    } else {
      await db.runAsync(
        `INSERT INTO customers (
           id, business_id, name, phone, address, email, notes,
           parent_customer_id, opening_balance_type,
           building_number, area_locality, pincode, city, state,
           shipping_same_as_billing, shipping_address, gstin, photo_uri, sms_language, sms_enabled,
           is_archived, version, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`,
        [
          supplierId,
          supplier.business_id,
          supplier.name,
          supplier.phone,
          supplier.address,
          supplier.email,
          supplier.notes,
          supplier.opening_balance_type ?? 'YOU_GOT',
          supplier.building_number ?? null,
          supplier.area_locality ?? null,
          supplier.pincode ?? null,
          supplier.city ?? null,
          supplier.state ?? null,
          supplier.shipping_same_as_billing !== undefined &&
          supplier.shipping_same_as_billing !== null
            ? supplier.shipping_same_as_billing
            : 1,
          supplier.shipping_address ?? null,
          supplier.gstin ?? null,
          supplier.photo_uri ?? null,
          supplier.sms_language ?? 'English',
          supplier.sms_enabled !== undefined && supplier.sms_enabled !== null
            ? supplier.sms_enabled
            : 1,
          supplier.created_at,
          now,
        ]
      );
    }

    // 5. Migrate entries to ledger_entries
    if (sourceCount > 0) {
      await db.runAsync(
        `INSERT INTO ledger_entries (
           id, business_id, customer_id, entry_type, opening_balance_type,
           amount_minor, currency, occurred_at, due_date, description,
           payment_method, reference, attachment_uri, status, reversal_of_id,
           reversal_reason, created_by_user_id, created_at, updated_at
         )
         SELECT
           id, business_id, supplier_id, entry_type,
           COALESCE(opening_balance_type, CASE WHEN entry_type = 'OPENING_BALANCE' THEN 'YOU_GOT' ELSE NULL END),
           amount_minor, currency, COALESCE(occurred_at, transaction_date), due_date, description,
           payment_method, reference, attachment_uri, status, reversal_of_id,
           reversal_reason, created_by_user_id, created_at, updated_at
         FROM supplier_ledger_entries
         WHERE supplier_id = ?`,
        [supplierId]
      );

      // 6. Verify row count
      const destRow = await db.getFirstAsync<{ count: number }>(
        `SELECT COUNT(*) as count FROM ledger_entries WHERE customer_id = ?`,
        [supplierId]
      );
      const destCount = destRow?.count ?? 0;

      if (destCount !== sourceCount) {
        throw new Error(
          `Conversion invariant failed: expected ${sourceCount} ledger entries, migrated ${destCount}. Rolling back.`
        );
      }

      // 7. Delete entries from supplier_ledger_entries
      await db.runAsync(`DELETE FROM supplier_ledger_entries WHERE supplier_id = ?`, [supplierId]);

      // 8. Restore attachments entity_type
      await db.runAsync(
        `UPDATE attachments
         SET entity_type = 'LEDGER_ENTRY', updated_at = ?
         WHERE entity_id IN (SELECT id FROM ledger_entries WHERE customer_id = ?)`,
        [now, supplierId]
      );
    }

    // 9. Soft-delete / archive supplier
    await db.runAsync(`UPDATE suppliers SET is_archived = 1, updated_at = ? WHERE id = ?`, [
      now,
      supplierId,
    ]);

    // 10. Enqueue sync outbox mutations
    await enqueueOutbox('SUPPLIER' as any, supplierId, 'UPDATE', {
      id: supplierId,
      isArchived: true,
      updatedAt: now,
    });
    await enqueueOutbox('CUSTOMER', supplierId, 'CREATE' as any, {
      id: supplierId,
      businessId: supplier.business_id,
      name: supplier.name,
      phone: supplier.phone,
      address: supplier.address,
      email: supplier.email,
      isArchived: false,
      updatedAt: now,
    });

    resultingCustomerId = supplierId;
  });

  return resultingCustomerId;
}

export interface LocalBusinessBook {
  id: string;
  name: string;
  ownerName: string;
  phone: string;
  currency: string;
  defaultLanguage: string;
  customerCount: number;
  createdAt: string;
  updatedAt: string;
}

export async function getLocalBusinessBooks(
  dbOrNull?: SQLite.SQLiteDatabase
): Promise<LocalBusinessBook[]> {
  const db = dbOrNull || (await getLocalDb());
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    owner_name: string;
    phone: string;
    currency: string;
    default_language: string;
    customer_count: number;
    created_at: string;
    updated_at: string;
  }>(`
    SELECT b.id, b.name, b.owner_name, b.phone, b.currency, b.default_language,
      b.created_at, b.updated_at,
      (SELECT COUNT(*) FROM customers c WHERE c.business_id = b.id AND c.is_archived = 0) as customer_count
    FROM businesses b
    ORDER BY b.created_at ASC
  `);

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    ownerName: r.owner_name,
    phone: r.phone,
    currency: r.currency || 'INR',
    defaultLanguage: r.default_language || 'en',
    customerCount: Number(r.customer_count || 0),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function saveLocalBusinessBook(
  biz: {
    id: string;
    name: string;
    ownerName?: string;
    phone?: string;
    currency?: string;
    defaultLanguage?: string;
    createdAt?: string;
    updatedAt?: string;
  },
  dbOrNull?: SQLite.SQLiteDatabase
): Promise<void> {
  const db = dbOrNull || (await getLocalDb());
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO businesses (id, name, owner_name, phone, currency, default_language, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       owner_name = excluded.owner_name,
       phone = excluded.phone,
       currency = excluded.currency,
       default_language = excluded.default_language,
       updated_at = excluded.updated_at
     WHERE businesses.profile_dirty IS NULL OR businesses.profile_dirty = 0`,
    [
      biz.id,
      biz.name,
      biz.ownerName || 'Business Owner',
      biz.phone || '',
      biz.currency || 'INR',
      biz.defaultLanguage || 'en',
      biz.createdAt || now,
      biz.updatedAt || now,
    ]
  );
  // Copy any cloud profile fields present on the payload (skipped while local edits are pending)
  await applyRemoteBusinessProfile(biz as Record<string, unknown>, db);
}

export async function createLocalBusinessBook(
  params: {
    name: string;
    ownerName?: string;
    phone?: string;
    currency?: string;
    defaultLanguage?: string;
    id?: string;
  },
  dbOrNull?: SQLite.SQLiteDatabase
): Promise<LocalBusinessBook> {
  const db = dbOrNull || (await getLocalDb());
  const id = params.id || generateUUID();
  const now = new Date().toISOString();
  const biz = {
    id,
    name: params.name.trim(),
    ownerName: params.ownerName || 'Business Owner',
    phone: params.phone || '',
    currency: params.currency || 'INR',
    defaultLanguage: params.defaultLanguage || 'en',
    customerCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  await saveLocalBusinessBook(biz, db);
  return biz;
}
