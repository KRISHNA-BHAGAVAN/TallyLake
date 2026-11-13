import { Hono } from 'hono';
import {
  CreateCustomerSchema,
  UpdateCustomerSchema,
  ConvertCustomerHierarchySchema,
  Customer,
} from '@tally-lake/contracts';
import {
  calculateCustomerBalance,
  calculateParentConsolidatedSummary,
  validateHierarchyAssignment,
} from '@tally-lake/core';
import { Env, HonoVariables } from '../types';
import { authMiddleware } from '../middleware/auth';

export const customerRoutes = new Hono<{ Bindings: Env; Variables: HonoVariables }>();

customerRoutes.use('*', authMiddleware);

// List all customers for business
customerRoutes.get('/', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const customerList = await repos.customers.listByBusiness(auth.businessId);

  // Compute balance for each customer
  const customersWithBalances = await Promise.all(
    customerList.map(async (cust) => {
      const entries = await repos.ledger.listByCustomer(cust.id, auth.businessId);
      const balance = calculateCustomerBalance(entries as any);
      return {
        ...cust,
        balance,
      };
    })
  );

  return c.json({ customers: customersWithBalances });
});

// Create customer (independent or sub-customer, with optional opening balance)
customerRoutes.post('/', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = CreateCustomerSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const data = parsed.data;

  // Validate parent if specified
  if (data.parentCustomerId) {
    const parent = await repos.customers.findById(data.parentCustomerId, auth.businessId);
    if (!parent) {
      return c.json({ error: 'Parent customer not found' }, 404);
    }
    if (parent.parentCustomerId) {
      return c.json(
        { error: 'Selected parent is already a sub-customer. Only 1-level hierarchy allowed.' },
        400
      );
    }
  }

  const createdCustomer = await repos.customers.create({
    id: data.id,
    businessId: auth.businessId,
    name: data.name,
    phone: data.phone,
    address: data.address,
    email: data.email,
    notes: data.notes,
    parentCustomerId: data.parentCustomerId,
    isArchived: false,
  });

  // If opening balance > 0, post opening balance ledger entry
  if (data.openingBalanceMinor > 0) {
    await repos.ledger.create({
      id: crypto.randomUUID(),
      businessId: auth.businessId,
      customerId: createdCustomer.id,
      entryType: 'OPENING_BALANCE',
      amountMinor: data.openingBalanceMinor,
      currency: 'INR',
      occurredAt: new Date(),
      description: 'Opening Balance',
      createdByUserId: auth.userId,
      status: 'POSTED',
    });
  }

  return c.json({ success: true, customer: createdCustomer }, 201);
});

// Get consolidated parent view
customerRoutes.get('/:id/consolidated', async (c) => {
  const customerId = c.req.param('id');
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const customer = await repos.customers.findById(customerId, auth.businessId);
  if (!customer) {
    return c.json({ error: 'Customer not found' }, 404);
  }

  // Parent's own ledger entries
  const parentEntries = await repos.ledger.listByCustomer(customer.id, auth.businessId);
  const parentBalance = calculateCustomerBalance(parentEntries as any);

  // Sub-customers
  const subCustomers = await repos.customers.listSubCustomers(customer.id, auth.businessId);
  const subCustomerBalances = await Promise.all(
    subCustomers.map(async (sc) => {
      const entries = await repos.ledger.listByCustomer(sc.id, auth.businessId);
      const bal = calculateCustomerBalance(entries as any);
      return {
        customerId: sc.id,
        name: sc.name,
        outstandingBalanceMinor: Math.max(0, bal.netBalanceMinor),
      };
    })
  );

  // Unallocated payments made at parent level
  const parentPayments = await repos.payments.listByCustomer(customer.id, auth.businessId);
  const totalUnallocatedMinor = parentPayments.reduce(
    (sum, p) => sum + p.unallocatedAmountMinor,
    0
  );

  const summary = calculateParentConsolidatedSummary({
    parentOwnBalanceMinor: Math.max(0, parentBalance.netBalanceMinor),
    subCustomers: subCustomerBalances,
    unallocatedCreditsMinor: totalUnallocatedMinor,
  });

  return c.json({
    parent: customer,
    summary,
    payments: parentPayments,
  });
});

// Convert customer hierarchy
customerRoutes.post('/:id/convert', async (c) => {
  const customerId = c.req.param('id');
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = ConvertCustomerHierarchySchema.safeParse({
    ...body,
    customerId,
  });
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const { newParentCustomerId } = parsed.data;

  const customer = await repos.customers.findById(customerId, auth.businessId);
  if (!customer) {
    return c.json({ error: 'Customer not found' }, 404);
  }

  let targetParent: Customer | null = null;
  if (newParentCustomerId) {
    targetParent = (await repos.customers.findById(
      newParentCustomerId,
      auth.businessId
    )) as Customer | null;
    if (!targetParent) {
      return c.json({ error: 'Target parent customer not found' }, 404);
    }
  }

  const existingSubCustomers = await repos.customers.listSubCustomers(customerId, auth.businessId);

  const validation = validateHierarchyAssignment({
    customer: {
      id: customer.id,
      businessId: customer.businessId,
      parentCustomerId: customer.parentCustomerId,
    },
    targetParent: targetParent
      ? {
          id: targetParent.id,
          businessId: targetParent.businessId,
          parentCustomerId: targetParent.parentCustomerId,
        }
      : null,
    existingSubCustomersOfCustomer: existingSubCustomers.map((sc) => ({
      id: sc.id,
      businessId: sc.businessId,
      parentCustomerId: sc.parentCustomerId,
    })),
  });

  if (!validation.valid) {
    return c.json({ error: validation.error }, 400);
  }

  // Update parent relationship preserving all historical ledger entries intact
  const updated = await repos.customers.setParent(customerId, auth.businessId, newParentCustomerId);

  return c.json({
    success: true,
    message: 'Customer hierarchy updated successfully',
    customer: updated,
  });
});

// Update customer details
customerRoutes.patch('/:id', async (c) => {
  const customerId = c.req.param('id');
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = UpdateCustomerSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const updated = await repos.customers.update(customerId, auth.businessId, parsed.data);
  return c.json({ success: true, customer: updated });
});
