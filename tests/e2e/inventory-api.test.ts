import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { inventoryRoutes } from '../../apps/api-worker/src/routes/inventory.routes';
import { businessRoutes } from '../../apps/api-worker/src/routes/business.routes';
import { syncRoutes } from '../../apps/api-worker/src/routes/sync.routes';
import { detectImage } from '../../apps/api-worker/src/services/image-upload';
import { MemoryFileStorage } from '../../apps/api-worker/src/services/storage/file-storage';
import { signSessionToken } from '../../apps/api-worker/src/middleware/auth';
import {
  createSession,
  ensureInitialBusiness,
} from '../../apps/api-worker/src/services/session.service';
import { createMemoryRepos } from '../adapters/auth-memory-repos';

const DEVICE = '33333333-3333-4333-8333-333333333333';
const OTHER_DEVICE = '44444444-4444-4444-8444-444444444444';
const env = { JWT_SECRET: 'integration-secret-0123456789abcdef' };
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const uuid = () => crypto.randomUUID();

describe('Image type detection', () => {
  it('accepts JPEG, PNG and WebP by magic bytes only', () => {
    assert.equal(detectImage(JPEG)?.ext, 'jpg');
    assert.equal(
      detectImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.ext,
      'png'
    );
    const webp = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ');
    assert.equal(detectImage(webp)?.ext, 'webp');
    assert.equal(detectImage(new TextEncoder().encode('%PDF-1.4')), null);
  });
});

describe('Inventory API & sync integration', () => {
  let repos: ReturnType<typeof createMemoryRepos>;
  let app: Hono<any>;
  let token: string;
  let businessId: string;
  let userId: string;
  let storageAvailable: boolean;

  const call = async (method: string, path: string, body?: unknown, auth = token) => {
    const res = await app.request(
      path,
      {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
        body: body ? JSON.stringify(body) : undefined,
      },
      env
    );
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null } as {
      status: number;
      body: any;
    };
  };

  const upload = async (path: string, bytes: Uint8Array, auth = token) => {
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: 'image/jpeg' }), 'photo.jpg');
    const res = await app.request(
      path,
      { method: 'POST', headers: { Authorization: `Bearer ${auth}` }, body: form },
      env
    );
    return { status: res.status, body: (await res.json()) as any };
  };

  const item = (over: Record<string, unknown> = {}) => ({
    id: uuid(),
    name: 'Steel rods',
    unit: 'NOS',
    secondaryUnit: 'KGS',
    conversionRate: 1000,
    sellingPriceMinor: 150000,
    purchasePriceMinor: 130000,
    openingStock: 100,
    openingStockDate: '2026-11-21',
    lowStockThreshold: 20,
    hsnCode: '7214',
    gstOption: 'RATE',
    gstRate: 18,
    ...over,
  });

  const staffToken = () =>
    signSessionToken(
      {
        userId,
        businessId,
        phone: '9999999999',
        role: 'STAFF',
        deviceId: DEVICE,
        issuedAt: 0,
        expiresAt: 4102444800,
      },
      env.JWT_SECRET
    );

  beforeEach(async () => {
    repos = createMemoryRepos();
    storageAvailable = true;
    const storage = new MemoryFileStorage();
    app = new Hono<any>();
    app.use('*', async (c, next) => {
      c.set('repos', repos as any);
      c.set('storage', storage);
      c.set('storageAvailable', storageAvailable);
      await next();
    });
    app.route('/api/inventory', inventoryRoutes);
    app.route('/api/business', businessRoutes);
    app.route('/api/sync', syncRoutes);
    const user = await repos.users.createUser({ id: uuid(), phone: '7569048553', name: 'Shankar' });
    userId = user.id;
    await ensureInitialBusiness(repos as any, user as any, 'HTML Constructions');
    const session = await createSession({
      repos: repos as any,
      user: user as any,
      deviceId: DEVICE,
      deviceName: 'Test',
      secret: env.JWT_SECRET,
    });
    token = session.token;
    businessId = session.business.id;
  });

  it('creates items idempotently and validates input', async () => {
    const body = item();
    const first = await call('POST', '/api/inventory', body);
    assert.equal(first.status, 201, JSON.stringify(first.body));
    assert.equal(first.body.item.currentStock, 100);
    assert.equal(first.body.item.businessId, businessId);
    assert.equal((await call('POST', '/api/inventory', body)).status, 200, 'same id is a no-op');
    assert.equal(
      (await call('POST', '/api/inventory', item({ secondaryUnit: 'NOS' }))).status,
      400
    );
    assert.equal((await call('POST', '/api/inventory', item({ gstRate: 17 }))).status, 400);
    assert.equal(repos.sync.changes.filter((c) => c.entityType === 'INVENTORY_ITEM').length, 1);
  });

  it('services never carry stock and reject stock movements', async () => {
    const svc = item({
      kind: 'SERVICE',
      secondaryUnit: null,
      conversionRate: null,
      hsnCode: '998313',
      openingStock: 50,
    });
    const res = await call('POST', '/api/inventory', svc);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.item.openingStock, 0);
    const mv = await call('POST', '/api/inventory/movements', {
      id: uuid(),
      itemId: svc.id,
      movementType: 'STOCK_IN',
      quantityChange: 1,
      occurredAt: new Date().toISOString(),
    });
    assert.equal(mv.status, 400);
  });

  it('records movements once and keeps stock exact', async () => {
    const it1 = item();
    await call('POST', '/api/inventory', it1);
    const out = {
      id: uuid(),
      itemId: it1.id,
      movementType: 'STOCK_OUT',
      quantityChange: -0.1,
      quantity: 100,
      unit: 'KGS',
      rateMinor: 150,
      occurredAt: new Date().toISOString(),
    };
    assert.equal((await call('POST', '/api/inventory/movements', out)).status, 201);
    assert.equal((await call('POST', '/api/inventory/movements', out)).status, 201);
    const got = await call('GET', `/api/inventory/${it1.id}`);
    assert.equal(got.body.item.currentStock, 99.9);
    const list = await call('GET', `/api/inventory/${it1.id}/movements`);
    assert.equal(list.body.movements.length, 1);
    const bad = await call('POST', '/api/inventory/movements', {
      ...out,
      id: uuid(),
      quantityChange: 0.1,
    });
    assert.equal(bad.status, 400, 'sign must match type');
  });

  it('edits validate against the merged item and never touch opening stock', async () => {
    const it1 = item();
    await call('POST', '/api/inventory', it1);
    const res = await call('PATCH', `/api/inventory/${it1.id}`, {
      sellingPriceMinor: 160000,
      openingStock: 5,
      currentStock: 1,
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.item.sellingPriceMinor, 160000);
    assert.equal(res.body.item.openingStock, 100);
    assert.equal(res.body.item.currentStock, 100);
    assert.equal(
      (await call('PATCH', `/api/inventory/${it1.id}`, { secondaryUnit: 'NOS' })).status,
      400
    );
    const cleared = await call('PATCH', `/api/inventory/${it1.id}`, {
      secondaryUnit: null,
      gstOption: 'EXEMPT',
    });
    assert.equal(cleared.body.item.conversionRate, null);
    assert.equal(cleared.body.item.gstRate, null);
  });

  it('only owners delete; deleted items leave the list', async () => {
    const it1 = item();
    await call('POST', '/api/inventory', it1);
    assert.equal(
      (await call('DELETE', `/api/inventory/${it1.id}`, undefined, await staffToken())).status,
      403
    );
    assert.equal((await call('DELETE', `/api/inventory/${it1.id}`)).status, 200);
    assert.equal((await call('GET', '/api/inventory')).body.items.length, 0);
  });

  it('stores item photos in R2 and serves them back', async () => {
    const it1 = item();
    await call('POST', '/api/inventory', it1);
    const up = await upload(`/api/inventory/${it1.id}/photo`, JPEG);
    assert.equal(up.status, 201, JSON.stringify(up.body));
    assert.match(
      up.body.photoKey,
      new RegExp(`^businesses/${businessId}/items/${it1.id}/.+\\.jpg$`)
    );
    const res = await app.request(
      `/api/inventory/${it1.id}/photo`,
      { headers: { Authorization: `Bearer ${token}` } },
      env
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Content-Type'), 'image/jpeg');
    assert.deepEqual(new Uint8Array(await res.arrayBuffer()), JPEG);
    assert.equal(
      (await upload(`/api/inventory/${it1.id}/photo`, new TextEncoder().encode('%PDF'))).status,
      415
    );
    assert.equal((await upload(`/api/inventory/${uuid()}/photo`, JPEG)).status, 404);
    assert.equal((await call('DELETE', `/api/inventory/${it1.id}/photo`)).status, 200);
    assert.equal((await call('GET', `/api/inventory/${it1.id}`)).body.item.photoKey, null);
    storageAvailable = false;
    assert.equal((await upload(`/api/inventory/${it1.id}/photo`, JPEG)).status, 503);
  });

  it('book logo: owner uploads, members download, staff cannot change', async () => {
    const up = await upload('/api/business/logo', JPEG);
    assert.equal(up.status, 201);
    assert.equal((await repos.businesses.findById(businessId))!.logoKey, up.body.logoKey);
    const res = await app.request(
      '/api/business/logo',
      { headers: { Authorization: `Bearer ${token}` } },
      env
    );
    assert.equal(res.status, 200, await res.clone().text());
    assert.equal((await upload('/api/business/logo', JPEG, await staffToken())).status, 403);
    const foreign = await app.request(
      `/api/business/logo?businessId=${uuid()}`,
      { headers: { Authorization: `Bearer ${token}` } },
      env
    );
    assert.equal(foreign.status, 403);
    assert.equal((await call('DELETE', '/api/business/logo')).status, 200);
    assert.equal((await repos.businesses.findById(businessId))!.logoKey, null);
  });

  it('sync push applies offline item + movements and broadcasts server snapshots', async () => {
    const it1 = item({ businessId });
    const mv = {
      itemId: it1.id,
      businessId,
      movementType: 'STOCK_IN',
      quantityChange: 10,
      quantity: 10,
      unit: 'NOS',
      rateMinor: 130000,
      reason: '',
      occurredAt: new Date().toISOString(),
    };
    const mutation = (
      entityType: string,
      entityId: string,
      operation: string,
      payload: object
    ) => ({
      id: uuid(),
      entityType,
      entityId,
      operation,
      payload,
      clientTimestamp: new Date().toISOString(),
      version: 1,
    });
    const mvId = uuid();
    const push = await call('POST', '/api/sync/push', {
      deviceId: DEVICE,
      mutations: [
        mutation('INVENTORY_ITEM', it1.id, 'INSERT', it1),
        mutation('STOCK_MOVEMENT', mvId, 'INSERT', mv),
        mutation('INVENTORY_ITEM', it1.id, 'UPDATE', { businessId, sellingPriceMinor: 155000 }),
        mutation('INVENTORY_ITEM', uuid(), 'INSERT', item({ businessId: uuid() })),
      ],
    });
    assert.equal(push.body.processedMutationIds.length, 3);
    assert.equal(push.body.failedMutations.length, 1);
    assert.match(push.body.failedMutations[0].error, /BUSINESS_MISMATCH/);
    const stored = (await repos.inventory.findById(it1.id, businessId))!;
    assert.equal(stored.currentStock, 110);
    assert.equal(stored.sellingPriceMinor, 155000);
    const pull = await call('POST', '/api/sync/pull', {
      deviceId: OTHER_DEVICE,
      sinceCursor: 0,
      limit: 100,
    });
    const update = pull.body.changes.find((c: any) => c.operation === 'UPDATE');
    assert.equal(update.payload.currentStock, 110, 'full server snapshot, not the client patch');
    assert.equal(update.payload.name, 'Steel rods');
    const mine = await call('POST', '/api/sync/pull', {
      deviceId: DEVICE,
      sinceCursor: 0,
      limit: 100,
    });
    assert.equal(mine.body.changes.length, 0, 'own changes are not echoed back');
  });
});
