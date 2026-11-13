import { Hono } from 'hono';
import { CreateInventoryItemSchema, RecordStockMovementSchema } from '@tally-lake/contracts';
import { Env, HonoVariables } from '../types';
import { authMiddleware } from '../middleware/auth';

export const inventoryRoutes = new Hono<{ Bindings: Env; Variables: HonoVariables }>();

inventoryRoutes.use('*', authMiddleware);

// List inventory items
inventoryRoutes.get('/', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const items = await repos.inventory.listByBusiness(auth.businessId);
  return c.json({ items });
});

// Create inventory item
inventoryRoutes.post('/', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = CreateInventoryItemSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const data = parsed.data;

  const item = await repos.inventory.createItem({
    id: data.id,
    businessId: auth.businessId,
    name: data.name,
    sku: data.sku,
    category: data.category,
    unit: data.unit,
    purchasePriceMinor: data.purchasePriceMinor,
    sellingPriceMinor: data.sellingPriceMinor,
    openingStock: data.openingStock,
    currentStock: data.openingStock,
    lowStockThreshold: data.lowStockThreshold,
    isArchived: false,
  });

  return c.json({ success: true, item }, 201);
});

// Record stock movement
inventoryRoutes.post('/movements', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = RecordStockMovementSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const movement = await repos.inventory.recordMovement({
    ...parsed.data,
    occurredAt: new Date(parsed.data.occurredAt),
    createdByUserId: auth.userId,
  });

  return c.json({ success: true, movement }, 201);
});
