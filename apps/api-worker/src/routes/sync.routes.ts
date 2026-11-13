import { Hono } from 'hono';
import { SyncPushRequestSchema, SyncPullRequestSchema } from '@tally-lake/contracts';
import { Env, HonoVariables } from '../types';
import { authMiddleware } from '../middleware/auth';

export const syncRoutes = new Hono<{ Bindings: Env; Variables: HonoVariables }>();

syncRoutes.use('*', authMiddleware);

// Push local offline mutations to server
syncRoutes.post('/push', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = SyncPushRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const { deviceId, mutations } = parsed.data;
  const processedMutationIds: string[] = [];
  const failedMutations: Array<{ id: string; error: string }> = [];

  for (const m of mutations) {
    try {
      const payload = m.payload as any;

      switch (m.entityType) {
        case 'CUSTOMER': {
          const existing = await repos.customers.findById(m.entityId, auth.businessId);
          if (!existing) {
            await repos.customers.create({
              id: m.entityId,
              businessId: auth.businessId,
              name: payload.name,
              phone: payload.phone,
              address: payload.address,
              email: payload.email,
              notes: payload.notes,
              parentCustomerId: payload.parentCustomerId,
              isArchived: payload.isArchived ?? false,
            });
          } else {
            await repos.customers.update(m.entityId, auth.businessId, payload);
          }
          break;
        }

        case 'LEDGER_ENTRY': {
          const existing = await repos.ledger.findById(m.entityId, auth.businessId);
          if (!existing) {
            await repos.ledger.create({
              id: m.entityId,
              businessId: auth.businessId,
              customerId: payload.customerId,
              entryType: payload.entryType,
              amountMinor: payload.amountMinor,
              currency: payload.currency || 'INR',
              occurredAt: new Date(payload.occurredAt),
              dueDate: payload.dueDate,
              description: payload.description || '',
              paymentMethod: payload.paymentMethod,
              reference: payload.reference,
              attachmentUri: payload.attachmentUri,
              status: payload.status || 'POSTED',
              createdByUserId: auth.userId,
            });
          }
          break;
        }

        case 'PAYMENT': {
          const existing = await repos.payments.findById(m.entityId, auth.businessId);
          if (!existing) {
            await repos.payments.create({
              id: m.entityId,
              businessId: auth.businessId,
              customerId: payload.customerId,
              amountMinor: payload.amountMinor,
              unallocatedAmountMinor: payload.unallocatedAmountMinor ?? payload.amountMinor,
              paymentDate: new Date(payload.paymentDate),
              paymentMethod: payload.paymentMethod || 'CASH',
              reference: payload.reference,
              notes: payload.notes,
              createdByUserId: auth.userId,
            });
          }
          break;
        }

        case 'PAYMENT_ALLOCATION': {
          await repos.payments.createAllocations(payload.paymentId, auth.businessId, [
            {
              id: m.entityId,
              subCustomerId: payload.subCustomerId,
              amountMinor: payload.amountMinor,
              allocatedByUserId: auth.userId,
            },
          ]);
          break;
        }

        case 'INVOICE': {
          const existing = await repos.invoices.findById(m.entityId, auth.businessId);
          if (!existing) {
            await repos.invoices.create(
              {
                id: m.entityId,
                businessId: auth.businessId,
                invoiceNumber: payload.invoiceNumber,
                customerId: payload.customerId,
                customerName: payload.customerName,
                customerPhone: payload.customerPhone,
                customerAddress: payload.customerAddress,
                customerGstin: payload.customerGstin,
                invoiceDate: payload.invoiceDate,
                dueDate: payload.dueDate,
                isGst: payload.isGst ?? false,
                subtotalMinor: payload.subtotalMinor,
                taxTotalMinor: payload.taxTotalMinor ?? 0,
                discountTotalMinor: payload.discountTotalMinor ?? 0,
                grandTotalMinor: payload.grandTotalMinor,
                amountPaidMinor: payload.amountPaidMinor ?? 0,
                status: payload.status || 'ISSUED',
                notes: payload.notes,
                terms: payload.terms,
                createdByUserId: auth.userId,
              },
              payload.items || []
            );
          }
          break;
        }

        case 'INVENTORY_ITEM': {
          const existing = await repos.inventory.findById(m.entityId, auth.businessId);
          if (!existing) {
            await repos.inventory.createItem({
              id: m.entityId,
              businessId: auth.businessId,
              name: payload.name,
              sku: payload.sku,
              category: payload.category,
              unit: payload.unit || 'piece',
              purchasePriceMinor: payload.purchasePriceMinor ?? 0,
              sellingPriceMinor: payload.sellingPriceMinor ?? 0,
              openingStock: payload.openingStock ?? 0,
              currentStock: payload.currentStock ?? payload.openingStock ?? 0,
              lowStockThreshold: payload.lowStockThreshold ?? 5,
              isArchived: payload.isArchived ?? false,
            });
          }
          break;
        }

        case 'STOCK_MOVEMENT': {
          await repos.inventory.recordMovement({
            id: m.entityId,
            businessId: auth.businessId,
            itemId: payload.itemId,
            movementType: payload.movementType,
            quantityChange: payload.quantityChange,
            reason: payload.reason || '',
            referenceId: payload.referenceId,
            occurredAt: new Date(payload.occurredAt),
            createdByUserId: auth.userId,
          });
          break;
        }
      }

      // Record to sync change log so other devices pick it up
      await repos.sync.appendChange({
        id: crypto.randomUUID(),
        businessId: auth.businessId,
        deviceId,
        entityType: m.entityType,
        entityId: m.entityId,
        operation: m.operation,
        payload: m.payload,
      });

      processedMutationIds.push(m.id);
    } catch (err: unknown) {
      failedMutations.push({
        id: m.id,
        error: err instanceof Error ? err.message : 'Unknown sync failure',
      });
    }
  }

  // Update device touch
  await repos.users.touchDevice(deviceId);

  return c.json({
    success: failedMutations.length === 0,
    processedMutationIds,
    failedMutations,
    serverTimestamp: new Date().toISOString(),
  });
});

// Pull remote changes from server
syncRoutes.post('/pull', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = SyncPullRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const { deviceId, sinceCursor, limit } = parsed.data;

  const rawChanges = await repos.sync.pullChanges(auth.businessId, sinceCursor, limit);

  // Filter out changes originated by this device
  const changes = rawChanges
    .filter((c) => c.deviceId !== deviceId)
    .map((c) => ({
      id: c.id,
      cursor: c.cursor,
      entityType: c.entityType as any,
      entityId: c.entityId,
      operation: c.operation as any,
      payload: c.payload as any,
      updatedAt: c.createdAt.toISOString(),
    }));

  const nextCursor =
    rawChanges.length > 0 ? rawChanges[rawChanges.length - 1]!.cursor : sinceCursor;
  const hasMore = rawChanges.length === limit;

  await repos.sync.updateDeviceCursor(deviceId, auth.businessId, nextCursor);

  return c.json({
    changes,
    nextCursor,
    hasMore,
    serverTimestamp: new Date().toISOString(),
  });
});
