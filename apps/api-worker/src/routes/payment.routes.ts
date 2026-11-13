import { Hono } from 'hono';
import { CreatePaymentSchema, AllocatePaymentSchema } from '@tally-lake/contracts';
import {
  allocatePaymentOldestFirst,
  calculateCustomerBalance,
  validateManualAllocations,
} from '@tally-lake/core';
import { Env, HonoVariables } from '../types';
import { authMiddleware } from '../middleware/auth';

export const paymentRoutes = new Hono<{ Bindings: Env; Variables: HonoVariables }>();

paymentRoutes.use('*', authMiddleware);

// Record payment (unallocated by default; optional automatic oldest-first allocation)
paymentRoutes.post('/', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = CreatePaymentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const data = parsed.data;

  // Check customer
  const customer = await repos.customers.findById(data.customerId, auth.businessId);
  if (!customer) {
    return c.json({ error: 'Customer not found' }, 404);
  }

  const business = await repos.businesses.findById(auth.businessId);
  const shouldAutoAllocate =
    data.autoAllocate !== undefined ? data.autoAllocate : (business?.autoAllocatePayments ?? false);

  let initialUnallocated = data.amountMinor;
  let autoAllocations: Array<{ subCustomerId: string; amountMinor: number }> = [];

  // If auto-allocation is requested and this is a parent customer
  if (shouldAutoAllocate) {
    const subCustomers = await repos.customers.listSubCustomers(data.customerId, auth.businessId);
    if (subCustomers.length > 0) {
      // Gather outstanding debt items for each sub-customer
      const outstandingItems: Array<{
        id: string;
        subCustomerId: string;
        subCustomerName: string;
        dueOrOccurredDate: string;
        outstandingMinor: number;
      }> = [];

      for (const sc of subCustomers) {
        const scEntries = await repos.ledger.listByCustomer(sc.id, auth.businessId);
        const bal = calculateCustomerBalance(scEntries as any);
        if (bal.netBalanceMinor > 0) {
          outstandingItems.push({
            id: sc.id,
            subCustomerId: sc.id,
            subCustomerName: sc.name,
            dueOrOccurredDate: sc.createdAt.toISOString(),
            outstandingMinor: bal.netBalanceMinor,
          });
        }
      }

      const allocResult = allocatePaymentOldestFirst({
        paymentAmountMinor: data.amountMinor,
        outstandingItems,
      });

      autoAllocations = allocResult.allocations;
      initialUnallocated = allocResult.remainingUnallocatedMinor;
    }
  }

  const createdPayment = await repos.payments.create({
    id: data.id,
    businessId: auth.businessId,
    customerId: data.customerId,
    amountMinor: data.amountMinor,
    unallocatedAmountMinor: initialUnallocated,
    paymentDate: new Date(data.paymentDate),
    paymentMethod: data.paymentMethod,
    reference: data.reference,
    notes: data.notes,
    createdByUserId: auth.userId,
  });

  // If auto-allocations were calculated, record allocations and child ledger entries
  if (autoAllocations.length > 0) {
    await repos.payments.createAllocations(
      createdPayment.id,
      auth.businessId,
      autoAllocations.map((a) => ({
        subCustomerId: a.subCustomerId,
        amountMinor: a.amountMinor,
        allocatedByUserId: auth.userId,
      }))
    );

    // Also record YOU_GOT entry in each allocated sub-customer's ledger
    for (const alloc of autoAllocations) {
      await repos.ledger.create({
        id: crypto.randomUUID(),
        businessId: auth.businessId,
        customerId: alloc.subCustomerId,
        entryType: 'YOU_GOT',
        amountMinor: alloc.amountMinor,
        currency: 'INR',
        occurredAt: new Date(data.paymentDate),
        description: `Payment allocated from parent customer (${createdPayment.reference || 'Auto'})`,
        paymentMethod: data.paymentMethod,
        createdByUserId: auth.userId,
      });
    }
  }

  return c.json(
    {
      success: true,
      payment: createdPayment,
      allocatedCount: autoAllocations.length,
      autoAllocations,
    },
    201
  );
});

// Manually allocate an unallocated payment to sub-customers
paymentRoutes.post('/:id/allocate', async (c) => {
  const paymentId = c.req.param('id');
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = AllocatePaymentSchema.safeParse({
    ...body,
    paymentId,
    businessId: auth.businessId,
  });
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const payment = await repos.payments.findById(paymentId, auth.businessId);
  if (!payment) {
    return c.json({ error: 'Payment not found' }, 404);
  }

  // Get sub-customers of the parent customer
  const subCustomers = await repos.customers.listSubCustomers(payment.customerId, auth.businessId);
  const subCustomerMap = new Map<string, number>();

  for (const sc of subCustomers) {
    const scEntries = await repos.ledger.listByCustomer(sc.id, auth.businessId);
    const bal = calculateCustomerBalance(scEntries as any);
    subCustomerMap.set(sc.id, Math.max(0, bal.netBalanceMinor));
  }

  const existingAllocations = await repos.payments.listAllocationsByPayment(
    paymentId,
    auth.businessId
  );
  const alreadyAllocatedMinor = existingAllocations.reduce((sum, a) => sum + a.amountMinor, 0);

  const validation = validateManualAllocations({
    paymentAmountMinor: payment.amountMinor,
    alreadyAllocatedMinor,
    newAllocations: parsed.data.allocations,
    subCustomerOutstandings: subCustomerMap,
  });

  if (!validation.valid) {
    return c.json({ error: validation.error }, 400);
  }

  const createdAllocations = await repos.payments.createAllocations(
    paymentId,
    auth.businessId,
    parsed.data.allocations.map((a) => ({
      id: a.id,
      subCustomerId: a.subCustomerId,
      amountMinor: a.amountMinor,
      allocatedByUserId: auth.userId,
    }))
  );

  // Post corresponding YOU_GOT to each sub-customer ledger
  for (const alloc of parsed.data.allocations) {
    await repos.ledger.create({
      id: crypto.randomUUID(),
      businessId: auth.businessId,
      customerId: alloc.subCustomerId,
      entryType: 'YOU_GOT',
      amountMinor: alloc.amountMinor,
      currency: 'INR',
      occurredAt: new Date(),
      description: `Payment allocation from parent (Ref: ${payment.reference || payment.id.slice(0, 8)})`,
      paymentMethod: payment.paymentMethod as any,
      createdByUserId: auth.userId,
    });
  }

  return c.json({
    success: true,
    message: 'Payment allocated successfully',
    allocations: createdAllocations,
  });
});

// List payments for customer
paymentRoutes.get('/customer/:customerId', async (c) => {
  const customerId = c.req.param('customerId');
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const paymentList = await repos.payments.listByCustomer(customerId, auth.businessId);
  const paymentsWithAllocations = await Promise.all(
    paymentList.map(async (p) => {
      const allocations = await repos.payments.listAllocationsByPayment(p.id, auth.businessId);
      return {
        ...p,
        allocations,
      };
    })
  );

  return c.json({ payments: paymentsWithAllocations });
});
