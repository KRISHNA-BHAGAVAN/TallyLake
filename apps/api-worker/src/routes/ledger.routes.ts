import { Hono } from 'hono';
import { CreateLedgerEntrySchema, ReverseLedgerEntrySchema } from '@tally-lake/contracts';
import { calculateCustomerBalance, calculateRunningBalances } from '@tally-lake/core';
import { Env, HonoVariables } from '../types';
import { authMiddleware } from '../middleware/auth';

export const ledgerRoutes = new Hono<{ Bindings: Env; Variables: HonoVariables }>();

ledgerRoutes.use('*', authMiddleware);

// Get customer ledger entries and balance
ledgerRoutes.get('/customer/:customerId', async (c) => {
  const customerId = c.req.param('customerId');
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const entries = await repos.ledger.listByCustomer(customerId, auth.businessId);
  const summary = calculateCustomerBalance(entries as any);
  const runningEntries = calculateRunningBalances(entries as any);

  return c.json({
    summary,
    entries: runningEntries,
  });
});

// Record new ledger entry (You Gave / You Got)
ledgerRoutes.post('/entries', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = CreateLedgerEntrySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const data = parsed.data;

  // Validate customer belongs to business
  const customer = await repos.customers.findById(data.customerId, auth.businessId);
  if (!customer) {
    return c.json({ error: 'Customer not found' }, 404);
  }

  const createdEntry = await repos.ledger.create({
    id: data.id,
    businessId: auth.businessId,
    customerId: data.customerId,
    entryType: data.entryType,
    amountMinor: data.amountMinor,
    currency: data.currency || 'INR',
    occurredAt: new Date(data.occurredAt),
    dueDate: data.dueDate,
    description: data.description,
    paymentMethod: data.paymentMethod,
    reference: data.reference,
    attachmentUri: data.attachmentUri,
    status: 'POSTED',
    createdByUserId: auth.userId,
  });

  return c.json({ success: true, entry: createdEntry }, 201);
});

// Reverse an entry (auditable correction, does NOT hard-delete)
ledgerRoutes.post('/entries/:id/reverse', async (c) => {
  const entryId = c.req.param('id');
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = ReverseLedgerEntrySchema.safeParse({
    ...body,
    entryId,
  });
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const reversed = await repos.ledger.reverse(entryId, auth.businessId, parsed.data.reason);

  return c.json({
    success: true,
    message: 'Entry reversed successfully',
    entry: reversed,
  });
});
