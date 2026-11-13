import { Hono } from 'hono';
import { CreateInvoiceSchema } from '@tally-lake/contracts';
import { computeInvoiceTotals } from '@tally-lake/core';
import { Env, HonoVariables } from '../types';
import { authMiddleware } from '../middleware/auth';

export const invoiceRoutes = new Hono<{ Bindings: Env; Variables: HonoVariables }>();

invoiceRoutes.use('*', authMiddleware);

// List invoices for business
invoiceRoutes.get('/', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const invoiceList = await repos.invoices.listByBusiness(auth.businessId);
  return c.json({ invoices: invoiceList });
});

// Create invoice (GST or non-GST)
invoiceRoutes.post('/', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = CreateInvoiceSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const data = parsed.data;

  // Auto-generate invoice number if not provided
  let invoiceNumber = data.invoiceNumber;
  if (!invoiceNumber) {
    const business = await repos.businesses.findById(auth.businessId);
    const prefix = business?.invoicePrefix || 'INV-';
    const nextSeq = await repos.businesses.incrementNextInvoiceNumber(auth.businessId);
    invoiceNumber = `${prefix}${String(nextSeq).padStart(4, '0')}`;
  }

  // Calculate totals
  const totals = computeInvoiceTotals(data.items);

  const createdInvoice = await repos.invoices.create(
    {
      id: data.id,
      businessId: auth.businessId,
      invoiceNumber,
      customerId: data.customerId,
      customerName: data.customerName,
      customerPhone: data.customerPhone,
      customerAddress: data.customerAddress,
      customerGstin: data.customerGstin,
      invoiceDate: data.invoiceDate,
      dueDate: data.dueDate,
      isGst: data.isGst,
      subtotalMinor: totals.subtotalMinor,
      taxTotalMinor: totals.taxTotalMinor,
      discountTotalMinor: totals.discountTotalMinor,
      grandTotalMinor: totals.grandTotalMinor,
      amountPaidMinor: 0,
      status: 'ISSUED',
      notes: data.notes,
      terms: data.terms,
      createdByUserId: auth.userId,
    },
    totals.items.map((item, idx) => {
      const orig = data.items[idx]!;
      return {
        id: orig.id || crypto.randomUUID(),
        itemId: orig.itemId,
        description: orig.description,
        quantity: item.quantity,
        unit: orig.unit || 'piece',
        unitPriceMinor: item.unitPriceMinor,
        discountMinor: item.discountMinor,
        taxRatePercent: item.taxRatePercent,
        taxAmountMinor: item.taxAmountMinor,
        lineTotalMinor: item.lineTotalMinor,
      };
    })
  );

  // If customer is selected and postToLedger is enabled, post a YOU_GAVE entry to the customer's ledger!
  if (data.customerId && data.postToLedger) {
    await repos.ledger.create({
      id: crypto.randomUUID(),
      businessId: auth.businessId,
      customerId: data.customerId,
      entryType: 'YOU_GAVE',
      amountMinor: totals.grandTotalMinor,
      currency: 'INR',
      occurredAt: new Date(data.invoiceDate),
      dueDate: data.dueDate,
      description: `Invoice ${invoiceNumber}`,
      reference: invoiceNumber,
      createdByUserId: auth.userId,
    });
  }

  // If invoice line items reference tracked inventory items, record INVOICE_SALE stock movements
  for (const item of data.items) {
    if (item.itemId) {
      await repos.inventory.recordMovement({
        id: crypto.randomUUID(),
        businessId: auth.businessId,
        itemId: item.itemId,
        movementType: 'INVOICE_SALE',
        quantityChange: -Math.abs(item.quantity),
        reason: `Sold via Invoice ${invoiceNumber}`,
        referenceId: createdInvoice.id,
        occurredAt: new Date(data.invoiceDate),
        createdByUserId: auth.userId,
      });
    }
  }

  return c.json({ success: true, invoice: createdInvoice }, 201);
});

// Get invoice with line items
invoiceRoutes.get('/:id', async (c) => {
  const invoiceId = c.req.param('id');
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const invoice = await repos.invoices.findById(invoiceId, auth.businessId);
  if (!invoice) {
    return c.json({ error: 'Invoice not found' }, 404);
  }

  const items = await repos.invoices.listItems(invoiceId);

  return c.json({
    invoice,
    items,
  });
});
