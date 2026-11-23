import { Hono, type Context } from 'hono';
import type { SyncEntityType, SyncOperation } from '@tally-lake/contracts';
import { Env, HonoVariables } from '../types';
import { authMiddleware, requireOwner } from '../middleware/auth';
import {
  InventoryError,
  archiveItem,
  createItem,
  recordMovement,
  toItemDto,
  toMovementDto,
  updateItem,
} from '../services/inventory.service';
import { deleteStoredImage, readImageUpload, serveImage } from '../services/image-upload';

type AppEnv = { Bindings: Env; Variables: HonoVariables };
type Ctx = Context<AppEnv>;

export const inventoryRoutes = new Hono<AppEnv>();

inventoryRoutes.use('*', authMiddleware);

/** Records the change so the user's other devices pull it. */
async function logChange(
  c: Ctx,
  entityType: SyncEntityType,
  entityId: string,
  operation: SyncOperation,
  payload: Record<string, unknown>
) {
  const auth = c.get('auth')!;
  await c.get('repos').sync.appendChange({
    id: crypto.randomUUID(),
    businessId: auth.businessId,
    deviceId: auth.deviceId,
    entityType,
    entityId,
    operation,
    payload,
  });
}

function fail(c: Ctx, err: unknown) {
  if (err instanceof InventoryError) {
    return c.json({ error: err.message, details: err.details }, err.status);
  }
  throw err;
}

inventoryRoutes.get('/', async (c) => {
  const auth = c.get('auth')!;
  const rows = await c.get('repos').inventory.listByBusiness(auth.businessId);
  return c.json({ items: rows.map(toItemDto) });
});

inventoryRoutes.post('/', async (c) => {
  const auth = c.get('auth')!;
  try {
    const body = await c.req.json().catch(() => ({}));
    const { row, created } = await createItem(c.get('repos'), auth.businessId, body);
    const item = toItemDto(row);
    if (created) await logChange(c, 'INVENTORY_ITEM', item.id, 'INSERT', item);
    return c.json({ success: true, item }, created ? 201 : 200);
  } catch (err) {
    return fail(c, err);
  }
});

inventoryRoutes.post('/movements', async (c) => {
  const auth = c.get('auth')!;
  try {
    const body = await c.req.json().catch(() => ({}));
    const row = await recordMovement(c.get('repos'), auth.businessId, auth.userId, body);
    const movement = toMovementDto(row);
    await logChange(c, 'STOCK_MOVEMENT', movement.id, 'INSERT', movement);
    return c.json({ success: true, movement }, 201);
  } catch (err) {
    return fail(c, err);
  }
});

inventoryRoutes.get('/:id', async (c) => {
  const auth = c.get('auth')!;
  const row = await c.get('repos').inventory.findById(c.req.param('id'), auth.businessId);
  if (!row) return c.json({ error: 'Item not found' }, 404);
  return c.json({ item: toItemDto(row) });
});

inventoryRoutes.patch('/:id', async (c) => {
  const auth = c.get('auth')!;
  try {
    const body = await c.req.json().catch(() => ({}));
    const row = await updateItem(c.get('repos'), auth.businessId, c.req.param('id'), body);
    const item = toItemDto(row);
    await logChange(c, 'INVENTORY_ITEM', item.id, 'UPDATE', item);
    return c.json({ success: true, item });
  } catch (err) {
    return fail(c, err);
  }
});

inventoryRoutes.delete('/:id', requireOwner, async (c) => {
  const auth = c.get('auth')!;
  try {
    const row = await archiveItem(c.get('repos'), auth.businessId, c.req.param('id'));
    await logChange(c, 'INVENTORY_ITEM', row.id, 'DELETE', toItemDto(row));
    return c.json({ success: true });
  } catch (err) {
    return fail(c, err);
  }
});

inventoryRoutes.get('/:id/movements', async (c) => {
  const auth = c.get('auth')!;
  const rows = await c
    .get('repos')
    .inventory.listMovementsByItem(c.req.param('id'), auth.businessId);
  return c.json({ movements: rows.map(toMovementDto) });
});

/* ---------------------------------------------------------------- photos */

inventoryRoutes.post('/:id/photo', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');
  const item = await repos.inventory.findById(c.req.param('id'), auth.businessId);
  if (!item || item.isArchived) return c.json({ error: 'Item not found' }, 404);

  const image = await readImageUpload(c);
  if (image instanceof Response) return image;

  const key = `businesses/${auth.businessId}/items/${item.id}/${crypto.randomUUID()}.${image.ext}`;
  await c.get('storage').put(key, image.bytes, {
    contentType: image.contentType,
    metadata: { businessId: auth.businessId, itemId: item.id },
  });
  const previousKey = item.photoKey;
  const updated = (await repos.inventory.updateItem(item.id, auth.businessId, { photoKey: key }))!;
  if (previousKey !== key) await deleteStoredImage(c, previousKey);
  const dto = toItemDto(updated);
  await logChange(c, 'INVENTORY_ITEM', dto.id, 'UPDATE', dto);
  return c.json({ success: true, photoKey: key, item: dto }, 201);
});

inventoryRoutes.get('/:id/photo', async (c) => {
  const auth = c.get('auth')!;
  const item = await c.get('repos').inventory.findById(c.req.param('id'), auth.businessId);
  if (!item) return c.json({ error: 'Item not found' }, 404);
  return serveImage(c, item.photoKey);
});

inventoryRoutes.delete('/:id/photo', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');
  const item = await repos.inventory.findById(c.req.param('id'), auth.businessId);
  if (!item) return c.json({ error: 'Item not found' }, 404);
  if (!item.photoKey) return c.json({ success: true });
  const previousKey = item.photoKey;
  const updated = (await repos.inventory.updateItem(item.id, auth.businessId, { photoKey: null }))!;
  await deleteStoredImage(c, previousKey);
  const dto = toItemDto(updated);
  await logChange(c, 'INVENTORY_ITEM', dto.id, 'UPDATE', dto);
  return c.json({ success: true });
});
