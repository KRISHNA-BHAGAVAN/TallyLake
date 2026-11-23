import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { CreateInventoryItemSchema, RecordStockMovementSchema } from '../../packages/contracts/src';
import { getLocalDb, resetDbInstance, getPendingOutbox } from '../../apps/mobile/src/db/sqlite';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import { createLocalBusinessBook } from '../../apps/mobile/src/db/local-queries';
import {
  createItemLocal,
  updateItemLocal,
  archiveItemLocal,
  recordMovementLocal,
  listItems,
  listMovements,
  listMovementsByBusiness,
  getItem,
  findDuplicateName,
  setItemPhotoLocal,
  type LocalItem,
} from '../../apps/mobile/src/db/inventory-queries';
import {
  applyRemoteItem,
  applyRemoteMovement,
  getItemsNeedingPhotoDownload,
  getItemsWithPendingPhoto,
} from '../../apps/mobile/src/db/inventory-remote';
import {
  emptyItemForm,
  itemToForm,
  validateItemForm,
  formToCreateInput,
  formToUpdatePatch,
  priceWarning,
} from '../../apps/mobile/src/inventory/item-form';
import {
  initialMovementForm,
  validateMovementForm,
  parseMovementForm,
  defaultPriceFor,
} from '../../apps/mobile/src/inventory/movement-form';
import {
  buildItemViews,
  filterAndSortItems,
  inventoryTotals,
} from '../../apps/mobile/src/inventory/inventory-metrics';
import {
  buildStockSummary,
  buildLowStockReport,
  buildProfitLossReport,
  buildReportHtml,
} from '../../apps/mobile/src/inventory/inventory-reports';
import {
  syncItemPhotos,
  syncBookLogo,
  type ImageSyncDeps,
} from '../../apps/mobile/src/sync/image-sync';
import {
  applyRemoteLogoKey,
  getLogoState,
  needsLogoDownload,
} from '../../apps/mobile/src/db/logo-queries';
import { setBusinessLogo } from '../../apps/mobile/src/db/business-profile-queries';

const TODAY = '2026-11-22';

async function addSteel(businessId: string, overrides: Record<string, unknown> = {}) {
  const form = {
    ...emptyItemForm('PRODUCT', '2026-11-21'),
    name: 'Steel rods',
    hasSecondary: true,
    secondaryUnit: 'KGS',
    conversion: '1000',
    salePrice: '1500',
    purchasePrice: '1300',
    openingStock: '100',
    lowStock: '20',
    hsn: '7214',
    gstOption: 'RATE' as const,
    gstRate: 18,
    taxIncluded: false,
    ...overrides,
  };
  return createItemLocal(formToCreateInput(form, businessId));
}

describe('Inventory form logic (mobile)', () => {
  it('validates the add item form with clear field errors', () => {
    const v = {
      ...emptyItemForm('PRODUCT', TODAY),
      hasSecondary: true,
      secondaryUnit: 'NOS',
      salePrice: '1.234',
      asOfDate: '2026-12-01',
      hsn: '123',
    };
    const e = validateItemForm(v, { today: TODAY, isEdit: false });
    assert.match(e.name!, /Enter item name/);
    assert.match(e.secondaryUnit!, /differ/);
    assert.match(e.conversion!, /Enter conversion/);
    assert.match(e.salePrice!, /valid sale price/);
    assert.match(e.asOfDate!, /future/);
    assert.match(e.hsn!, /HSN/);
    const dup = validateItemForm(
      { ...emptyItemForm('SERVICE', TODAY), name: 'Site visit' },
      { today: TODAY, isEdit: false, duplicateName: true }
    );
    assert.match(dup.name!, /service with this name already exists/);
  });

  it('skips opening stock rules when editing and warns on loss-making prices', () => {
    const v = {
      ...emptyItemForm('PRODUCT', TODAY),
      name: 'Cement',
      openingStock: 'abc',
      asOfDate: 'bad',
    };
    assert.deepEqual(validateItemForm(v, { today: TODAY, isEdit: true }), {});
    assert.match(priceWarning({ ...v, salePrice: '90', purchasePrice: '100' })!, /loss/);
    assert.equal(priceWarning({ ...v, salePrice: '110', purchasePrice: '100' }), null);
  });

  it('builds create input in paise and primary units', () => {
    const v = {
      ...emptyItemForm('PRODUCT', TODAY),
      name: ' Cement bags ',
      salePrice: '400',
      purchasePrice: '350.5',
      openingStock: '340',
      lowStock: '',
    };
    const input = formToCreateInput(v, 'biz');
    assert.equal(input.name, 'Cement bags');
    assert.equal(input.sellingPriceMinor, 40000);
    assert.equal(input.purchasePriceMinor, 35050);
    assert.equal(input.openingStock, 340);
    assert.equal(input.lowStockThreshold, null);
    assert.equal(input.secondaryUnit, null);
    const svc = formToCreateInput(
      {
        ...emptyItemForm('SERVICE', TODAY),
        name: 'Inspection',
        salePrice: '500',
        purchasePrice: '99',
        openingStock: '9',
      },
      'biz'
    );
    assert.equal(svc.openingStock, 0, 'services never carry stock');
    assert.equal(svc.purchasePriceMinor, 0);
  });

  it('validates direct GST% entry and custom tax mode with required GST% and optional Cess%', () => {
    // 1. Valid standard GST entered directly as text
    const standard = {
      ...emptyItemForm('PRODUCT', TODAY),
      name: 'Steel Bar',
      salePrice: '100',
      gstOption: 'RATE' as const,
      gstRate: 18,
      gstRateText: '18',
    };
    assert.deepEqual(validateItemForm(standard, { today: TODAY, isEdit: false }), {});
    const stdInput = formToCreateInput(standard, 'biz');
    assert.equal(stdInput.gstOption, 'RATE');
    assert.equal(stdInput.gstRate, 18);
    assert.equal(stdInput.cessRate, null);

    // 2. Custom tax mode requires GST%
    const customEmpty = {
      ...emptyItemForm('PRODUCT', TODAY),
      name: 'Custom Good',
      salePrice: '100',
      gstOption: 'CUSTOM' as const,
      gstRate: null,
      gstRateText: '',
      cessRateText: '',
    };
    const customErr1 = validateItemForm(customEmpty, { today: TODAY, isEdit: false });
    assert.match(customErr1.gstRate!, /Enter GST %/);

    // 3. Custom tax with valid required GST% and empty optional Cess%
    const customNoCess = {
      ...emptyItemForm('PRODUCT', TODAY),
      name: 'Custom Good',
      salePrice: '100',
      gstOption: 'CUSTOM' as const,
      gstRate: 14.5,
      gstRateText: '14.5',
      cessRate: null,
      cessRateText: '',
    };
    assert.deepEqual(validateItemForm(customNoCess, { today: TODAY, isEdit: false }), {});
    const customInput1 = formToCreateInput(customNoCess, 'biz');
    assert.equal(customInput1.gstOption, 'CUSTOM');
    assert.equal(customInput1.gstRate, 14.5);
    assert.equal(customInput1.cessRate, 0);

    // 4. Custom tax with valid required GST% and valid optional Cess%
    const customWithCess = {
      ...emptyItemForm('PRODUCT', TODAY),
      name: 'Luxury Car Part',
      salePrice: '5000',
      gstOption: 'CUSTOM' as const,
      gstRate: 28,
      gstRateText: '28',
      cessRate: 12,
      cessRateText: '12',
    };
    assert.deepEqual(validateItemForm(customWithCess, { today: TODAY, isEdit: false }), {});
    const customInput2 = formToCreateInput(customWithCess, 'biz');
    assert.equal(customInput2.gstOption, 'CUSTOM');
    assert.equal(customInput2.gstRate, 28);
    assert.equal(customInput2.cessRate, 12);

    // 5. Custom tax rejects out-of-range GST and Cess
    const customInvalid = {
      ...emptyItemForm('PRODUCT', TODAY),
      name: 'Bad Tax Good',
      salePrice: '100',
      gstOption: 'CUSTOM' as const,
      gstRateText: '150',
      cessRateText: '600',
    };
    const customErr2 = validateItemForm(customInvalid, { today: TODAY, isEdit: false });
    assert.match(customErr2.gstRate!, /cannot exceed 100/);
    assert.match(customErr2.cessRate!, /cannot exceed 500/);
  });
});

describe('Inventory local storage, metrics & reports (mobile SQLite)', () => {
  let bizId: string;

  beforeEach(async () => {
    resetDbInstance();
    resetTestDb();
    await getLocalDb();
    bizId = (
      await createLocalBusinessBook({
        name: 'HTML Constructions',
        ownerName: 'Shankar',
        phone: '7569048553',
      })
    ).id;
  });

  it('creates an item and queues a server-valid INSERT', async () => {
    const item = await addSteel(bizId);
    assert.equal(item.currentStock, 100);
    assert.equal(item.openingStockDate, '2026-11-21');
    assert.equal(item.lowStockThreshold, 20);
    const outbox = await getPendingOutbox(10);
    const insert = outbox.find((o) => o.entity_type === 'INVENTORY_ITEM')!;
    const parsed = CreateInventoryItemSchema.safeParse(JSON.parse(insert.payload));
    assert.ok(parsed.success, JSON.stringify(parsed.error?.format()));
    assert.equal(await findDuplicateName(bizId, 'PRODUCT', ' steel RODS '), true);
    assert.equal(await findDuplicateName(bizId, 'PRODUCT', 'steel rods', item.id), false);
    assert.equal(await findDuplicateName(bizId, 'SERVICE', 'steel rods'), false);
  });

  it('records stock in/out in either unit and keeps stock exact', async () => {
    const item = await addSteel(bizId);
    const moves = await listMovements(item.id);
    const outForm = {
      ...initialMovementForm(item, 'STOCK_OUT', TODAY),
      quantity: '500',
      unit: 'KGS',
    };
    assert.equal(defaultPriceFor(item, 'STOCK_OUT', 'KGS'), '1.5');
    assert.deepEqual(
      validateMovementForm(
        { ...outForm, price: '1.5' },
        { type: 'STOCK_OUT', item, movements: moves, today: TODAY }
      ),
      {}
    );
    await recordMovementLocal({
      item,
      movementType: 'STOCK_OUT',
      ...parseMovementForm({ ...outForm, price: '1.5' }, item),
    });
    await recordMovementLocal({
      item,
      movementType: 'STOCK_IN',
      quantity: 10,
      unit: 'NOS',
      quantityPrimary: 10,
      rateMinor: 130000,
      occurredAt: new Date().toISOString(),
    });
    const after = (await getItem(item.id))!;
    assert.equal(after.currentStock, 109.5);
    const pushed = (await getPendingOutbox(20)).filter((o) => o.entity_type === 'STOCK_MOVEMENT');
    assert.equal(pushed.length, 2);
    for (const p of pushed)
      assert.ok(RecordStockMovementSchema.safeParse(JSON.parse(p.payload)).success);
  });

  it('blocks stock out beyond available stock and dates before opening stock', async () => {
    const item = await addSteel(bizId);
    const ctx = { type: 'STOCK_OUT' as const, item, movements: [], today: TODAY };
    const base = initialMovementForm(item, 'STOCK_OUT', TODAY);
    assert.match(
      validateMovementForm({ ...base, quantity: '101' }, ctx).quantity!,
      /Only 100 NOS in stock/
    );
    assert.match(
      validateMovementForm({ ...base, quantity: '1', date: '2026-11-20' }, ctx).date!,
      /opening stock date/
    );
    assert.match(
      validateMovementForm({ ...base, quantity: '1', price: '' }, ctx).price!,
      /Enter sale price/
    );
    assert.deepEqual(validateMovementForm({ ...base, quantity: '100000', unit: 'KGS' }, ctx), {});
  });

  it('edits only changed fields, keeps opening stock, and archives', async () => {
    const item = await addSteel(bizId);
    const form = { ...itemToForm(item, TODAY), salePrice: '1600', openingStock: '999' };
    const patch = formToUpdatePatch(form, item);
    assert.deepEqual(patch, { sellingPriceMinor: 160000 });
    const updated = await updateItemLocal(item, patch);
    assert.equal(updated.sellingPriceMinor, 160000);
    assert.equal(updated.openingStock, 100);
    await archiveItemLocal(updated);
    assert.equal((await listItems(bizId)).length, 0);
    const ops = (await getPendingOutbox(20)).map((o) => o.operation);
    assert.deepEqual(ops, ['INSERT', 'UPDATE', 'DELETE']);
  });

  it('computes list totals, filters, sorting and reports', async () => {
    const steel = await addSteel(bizId);
    await addSteel(bizId, {
      name: 'Cement bags',
      hasSecondary: false,
      secondaryUnit: null,
      conversion: '',
      salePrice: '400',
      purchasePrice: '350',
      openingStock: '340',
      lowStock: '',
    });
    await recordMovementLocal({
      item: steel,
      movementType: 'STOCK_OUT',
      quantity: 95.6,
      unit: 'NOS',
      quantityPrimary: 95.6,
      rateMinor: 150000,
      occurredAt: new Date().toISOString(),
    });
    const views = buildItemViews(await listItems(bizId), await listMovementsByBusiness(bizId));
    const totals = inventoryTotals(views);
    assert.equal(totals.lowStockCount, 1);
    assert.equal(totals.totalStockValueMinor, Math.round(4.4 * 130000) + 340 * 35000);
    assert.deepEqual(
      filterAndSortItems(views, { lowStockOnly: true }).map((v) => v.item.name),
      ['Steel rods']
    );
    assert.deepEqual(
      filterAndSortItems(views, { query: 'CEM' }).map((v) => v.item.name),
      ['Cement bags']
    );
    assert.deepEqual(
      filterAndSortItems(views, { sort: 'STOCK_LOW' }).map((v) => v.item.name),
      ['Steel rods', 'Cement bags']
    );
    assert.equal(buildStockSummary(views).rows.length, 2);
    assert.deepEqual(
      buildLowStockReport(views).rows.map((r) => r.name),
      ['Steel rods']
    );
    const pl = buildProfitLossReport(views, null, null);
    assert.equal(pl.profitMinor, Math.round(95.6 * 20000));
    const html = buildReportHtml('PROFIT_LOSS', views, {
      bookName: 'A <b>Book</b>',
      period: 'This month',
    });
    assert.ok(html.includes('A &lt;b&gt;Book&lt;/b&gt;'), 'escapes HTML');
    assert.ok(html.includes('Steel rods'));
  });

  it('applies pulled items and movements without clobbering local edits', async () => {
    const item = await addSteel(bizId);
    const db = await getLocalDb();
    // Pending local insert: remote snapshot is ignored.
    await applyRemoteItem(db as any, { ...item, name: 'Remote name' }, 'UPDATE');
    assert.equal((await getItem(item.id))!.name, 'Steel rods');
    await db.runAsync(`DELETE FROM sync_outbox`);
    await applyRemoteItem(db as any, { ...item, name: 'Remote name', photoKey: 'k1' }, 'UPDATE');
    assert.equal((await getItem(item.id))!.name, 'Remote name');
    const m = {
      id: '22222222-2222-4222-8222-222222222222',
      businessId: bizId,
      itemId: item.id,
      movementType: 'STOCK_IN' as const,
      quantityChange: 5,
      quantity: 5,
      unit: 'NOS',
      rateMinor: 100,
      reason: '',
      occurredAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    await applyRemoteMovement(db as any, m);
    await applyRemoteMovement(db as any, m);
    assert.equal((await getItem(item.id))!.currentStock, 105, 'idempotent');
    assert.equal((await getItemsNeedingPhotoDownload(bizId)).length, 1);
    await applyRemoteItem(db as any, { ...item, isArchived: true }, 'DELETE');
    assert.equal((await listItems(bizId)).length, 0);
  });
});

describe('Photo & logo cloud sync (mobile)', () => {
  let bizId: string;
  let item: LocalItem;
  const calls: string[] = [];

  const deps = (opts: { upload?: number; download?: boolean } = {}): ImageSyncDeps => ({
    makeForm: () => new FormData(),
    fetchImpl: (async (url: string, init: RequestInit) => {
      calls.push(`${init.method} ${url}`);
      const status = opts.upload ?? 201;
      const key = url.includes('/logo')
        ? { logoKey: 'businesses/b/logo/new.jpg' }
        : { photoKey: 'businesses/b/items/i/new.jpg' };
      return new Response(JSON.stringify(status < 300 ? key : { error: 'x' }), { status });
    }) as unknown as typeof fetch,
    download: async (url, name) => (opts.download === false ? null : `file:///synced/${name}`),
  });

  beforeEach(async () => {
    calls.length = 0;
    resetDbInstance();
    resetTestDb();
    await getLocalDb();
    bizId = (
      await createLocalBusinessBook({ name: 'Book', ownerName: 'Owner', phone: '7569048553' })
    ).id;
    item = await addSteel(bizId);
  });

  it('uploads a pending item photo and settles its state', async () => {
    await setItemPhotoLocal(item.id, 'file:///photos/a.jpg');
    assert.equal((await getItemsWithPendingPhoto(bizId)).length, 1);
    const s = await syncItemPhotos('https://api', 'tok', bizId, deps());
    assert.equal(s.uploaded, 1);
    const after = (await getItem(item.id))!;
    assert.equal(after.photoKey, 'businesses/b/items/i/new.jpg');
    assert.equal(after.photoStatus, 'SYNCED');
    assert.equal(after.photoLocalKey, after.photoKey, 'no re-download of our own upload');
    assert.equal((await getItemsNeedingPhotoDownload(bizId)).length, 0);
  });

  it('keeps the photo pending when the item is not on the server yet', async () => {
    await setItemPhotoLocal(item.id, 'file:///photos/a.jpg');
    const s = await syncItemPhotos('https://api', 'tok', bizId, deps({ upload: 404 }));
    assert.equal(s.failed, 1);
    assert.equal((await getItem(item.id))!.photoStatus, 'PENDING_UPLOAD');
  });

  it('deletes a removed photo in the cloud and downloads photos from other devices', async () => {
    const db = await getLocalDb();
    await db.runAsync(
      `UPDATE inventory_items SET photo_key = 'k-old', photo_uri = 'file:///x.jpg', photo_local_key = 'k-old', photo_status = 'SYNCED' WHERE id = ?`,
      [item.id]
    );
    await setItemPhotoLocal(item.id, null);
    await syncItemPhotos('https://api', 'tok', bizId, deps());
    assert.ok(calls.some((c) => c.startsWith('DELETE')));
    assert.equal((await getItem(item.id))!.photoKey, null);
    await db.runAsync(
      `UPDATE inventory_items SET photo_key = 'businesses/b/items/i/remote.jpg' WHERE id = ?`,
      [item.id]
    );
    const s = await syncItemPhotos('https://api', 'tok', bizId, deps());
    assert.equal(s.downloaded, 1);
    assert.match((await getItem(item.id))!.photoUri!, /remote\.jpg$/);
  });

  it('uploads the active book logo and downloads logos of other books', async () => {
    await setBusinessLogo(bizId, 'file:///logos/l.jpg');
    assert.equal(
      await syncBookLogo('https://api', 'tok', bizId, false, deps()),
      'NOTHING',
      'only the active book uploads'
    );
    assert.equal(await syncBookLogo('https://api', 'tok', bizId, true, deps()), 'UPLOADED');
    const state = (await getLogoState(bizId))!;
    assert.equal(state.logoKey, 'businesses/b/logo/new.jpg');
    assert.equal(needsLogoDownload(state), false);
    await applyRemoteLogoKey(bizId, 'businesses/b/logo/other.jpg');
    assert.equal(await syncBookLogo('https://api', 'tok', bizId, false, deps()), 'DOWNLOADED');
    await applyRemoteLogoKey(bizId, null);
    assert.equal((await getLogoState(bizId))!.logoUri, null, 'removed on another device');
  });
});
