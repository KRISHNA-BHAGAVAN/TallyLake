import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import {
  getGstinIssue,
  gstinCheckChar,
  normalizeGstin,
  getPincodeIssue,
  getIfscIssue,
  getAccountNumberIssue,
  maskAccountNumber,
  formatBusinessAddress,
  businessCategoryLabel,
  businessTypeLabel,
  BUSINESS_TYPES,
  BUSINESS_CATEGORIES,
  UpdateBusinessSettingsSchema,
  BankAccountSchema,
  BusinessAddressSchema,
  UpdateMeSchema,
} from '../../packages/contracts/src';
import { initDatabase, resetDbInstance, getLocalDb } from '../../apps/mobile/src/db/sqlite';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import {
  saveLocalBusinessBook,
  createLocalBusinessBook,
} from '../../apps/mobile/src/db/local-queries';
import {
  getBusinessProfile,
  updateBusinessProfileLocal,
  applyRemoteBusinessProfile,
  markBusinessProfileSynced,
  setBusinessLogo,
  toCloudPatch,
  pickProfilePatch,
} from '../../apps/mobile/src/db/business-profile-queries';
import {
  pushBusinessProfile,
  pushUserName,
  getTokenBusinessId,
} from '../../apps/mobile/src/business/business-profile-sync';
import {
  displayOwnerName,
  registeredNumber,
  categoryText,
  typeText,
  bankSummary,
  validateRequiredName,
  validateBusinessName,
  validateOptionalGstin,
  filterCategories,
  validateAddressForm,
  validateBankForm,
} from '../../apps/mobile/src/business/book-profile-display';
import { authRoutes } from '../../apps/api-worker/src/routes/auth.routes';
import { businessRoutes } from '../../apps/api-worker/src/routes/business.routes';
import {
  createSession,
  ensureInitialBusiness,
} from '../../apps/api-worker/src/services/session.service';
import { createMemoryRepos } from '../adapters/auth-memory-repos';

const VALID_GSTIN = '29AAGCB7383J1Z4';
const BANK = {
  bankAccountHolder: 'Ravi Kumar',
  bankAccountNumber: '123456789012',
  bankIfsc: 'SBIN0001234',
};

describe('Book profile contracts', () => {
  it('validates GSTIN format, state code and checksum', () => {
    assert.equal(getGstinIssue(VALID_GSTIN), null);
    assert.equal(getGstinIssue('27AAPFU0939F1ZV'), null);
    assert.equal(getGstinIssue(' 29aagcb7383j1z4 '), null, 'normalizes case and spaces');
    assert.match(getGstinIssue('29AAGCB7383J1Z')!, /15 characters/);
    assert.match(getGstinIssue('29AAGCB7383J1Z5')!, /check digit/);
    assert.match(getGstinIssue('99AAGCB7383J1Z4')!, /state code|valid GSTIN/);
    assert.match(getGstinIssue('29AAGCB7383J1X4')!, /valid GSTIN/);
    assert.equal(gstinCheckChar(VALID_GSTIN.slice(0, 14)), '4');
    assert.equal(normalizeGstin(' 29aa gcb '), '29AAGCB');
  });

  it('validates pincode, IFSC and account number', () => {
    assert.equal(getPincodeIssue('533401'), null);
    assert.ok(getPincodeIssue('033401'));
    assert.ok(getPincodeIssue('53340'));
    assert.equal(getIfscIssue('sbin0001234'), null);
    assert.ok(getIfscIssue('SBIN1001234'), '5th char must be 0');
    assert.ok(getIfscIssue('SBIN000123'));
    assert.equal(getAccountNumberIssue('123456789'), null);
    assert.equal(getAccountNumberIssue('1234 5678 9012'), null);
    assert.ok(getAccountNumberIssue('12345678'));
    assert.ok(getAccountNumberIssue('12345abc9'));
  });

  it('masks account numbers and formats addresses', () => {
    assert.equal(maskAccountNumber('123456789012'), 'XXXXXXXX9012');
    assert.equal(maskAccountNumber('123'), '123');
    assert.equal(
      formatBusinessAddress({
        addressBuilding: '5-2-10/1',
        addressArea: 'Bank Colony, Tuni',
        pincode: '533401',
      }),
      '5-2-10/1, Bank Colony, Tuni - 533401'
    );
    assert.equal(
      formatBusinessAddress({ addressArea: 'Tuni', pincode: '533401' }),
      'Tuni - 533401'
    );
    assert.equal(formatBusinessAddress({ pincode: '533401' }), '533401');
    assert.equal(formatBusinessAddress({}), '');
  });

  it('exposes the six business types and labelled categories', () => {
    assert.deepEqual(
      BUSINESS_TYPES.map((t) => t.code),
      ['RETAILER', 'WHOLESALER', 'DISTRIBUTOR', 'SERVICES', 'MANUFACTURER', 'OTHER']
    );
    assert.equal(businessTypeLabel('RETAILER'), 'Retailer / Shop');
    assert.equal(businessTypeLabel('NOPE'), null);
    assert.equal(businessCategoryLabel('TRANSPORT_SERVICES'), 'Transport Services');
    assert.equal(businessCategoryLabel('SOME_NEW_THING'), 'Some New Thing');
    assert.equal(new Set(BUSINESS_CATEGORIES.map((c) => c.code)).size, BUSINESS_CATEGORIES.length);
  });

  it('UpdateBusinessSettingsSchema validates and clears profile fields', () => {
    const ok = UpdateBusinessSettingsSchema.safeParse({
      gstin: ' 29aagcb7383j1z4 ',
      businessType: 'DISTRIBUTOR',
      businessCategory: 'TRANSPORT_SERVICES',
      pincode: '533401',
      ...BANK,
      bankIfsc: 'sbin0001234',
    });
    assert.equal(ok.success, true);
    assert.equal(ok.data?.gstin, VALID_GSTIN);
    assert.equal(ok.data?.bankIfsc, 'SBIN0001234');

    const cleared = UpdateBusinessSettingsSchema.safeParse({
      gstin: '',
      bankAccountHolder: null,
      bankAccountNumber: null,
      bankIfsc: null,
    });
    assert.equal(cleared.success, true);
    assert.equal(cleared.data?.gstin, null);

    assert.equal(
      UpdateBusinessSettingsSchema.safeParse({ gstin: '29AAGCB7383J1Z5' }).success,
      false
    );
    assert.equal(UpdateBusinessSettingsSchema.safeParse({ businessType: 'FARMER' }).success, false);
    assert.equal(UpdateBusinessSettingsSchema.safeParse({ pincode: '12' }).success, false);
    const partialBank = UpdateBusinessSettingsSchema.safeParse({
      bankAccountNumber: '123456789012',
    });
    assert.equal(partialBank.success, false);
  });

  it('standalone address, bank and name schemas', () => {
    assert.equal(
      BusinessAddressSchema.safeParse({ addressArea: 'Tuni', pincode: '533401' }).success,
      true
    );
    assert.equal(
      BusinessAddressSchema.safeParse({ addressArea: '', pincode: '533401' }).success,
      false
    );
    assert.equal(BankAccountSchema.safeParse(BANK).success, true);
    assert.equal(BankAccountSchema.safeParse({ ...BANK, bankIfsc: 'X' }).success, false);
    assert.equal(UpdateMeSchema.safeParse({ name: 'Ravi' }).success, true);
    assert.equal(UpdateMeSchema.safeParse({ name: 'R' }).success, false);
  });
});

describe('Book profile display helpers (mobile)', () => {
  it('owner name and registered number fallbacks', () => {
    assert.equal(displayOwnerName({ ownerName: 'Shankar' }, 'Other'), 'Shankar');
    assert.equal(displayOwnerName({ ownerName: 'Business Owner' }, 'Ravi'), 'Ravi');
    assert.equal(displayOwnerName(null, null), '');
    assert.equal(registeredNumber('7569048553', 'x'), '7569048553');
    assert.equal(registeredNumber('legacy@shop.com', '+91 98765 43210'), '9876543210');
    assert.equal(registeredNumber(null, 'a@b.co'), '');
  });

  it('labels, bank summary and category search', () => {
    assert.equal(categoryText('TRANSPORT_SERVICES'), 'Transport Services');
    assert.equal(categoryText(null), '');
    assert.equal(typeText('DISTRIBUTOR'), 'Distributor');
    assert.equal(
      bankSummary({ bankAccountNumber: '123456789012', bankIfsc: 'SBIN0001234', bankName: 'SBI' }),
      'SBI  XXXXXXXX9012'
    );
    assert.equal(bankSummary({ bankAccountNumber: null, bankIfsc: null, bankName: null }), '');
    const hits = filterCategories(BUSINESS_CATEGORIES, 'transport');
    assert.deepEqual(
      hits.map((c) => c.code),
      ['TRANSPORT_SERVICES', 'OTHER']
    );
    assert.equal(filterCategories(BUSINESS_CATEGORIES, '').length, BUSINESS_CATEGORIES.length);
  });

  it('form validators', () => {
    assert.equal(validateRequiredName('Ravi', 'your name'), null);
    assert.match(validateRequiredName(' ', 'your name')!, /Enter your name/);
    assert.equal(validateBusinessName('HTML Constructions'), null);
    assert.ok(validateBusinessName('H'));
    assert.equal(validateOptionalGstin(''), null);
    assert.equal(validateOptionalGstin(VALID_GSTIN), null);
    assert.ok(validateOptionalGstin('29AAGCB7383J1Z5'));
    assert.deepEqual(
      validateAddressForm({ addressBuilding: '', addressArea: 'Tuni', pincode: '533401' }),
      {}
    );
    assert.deepEqual(
      Object.keys(
        validateAddressForm({ addressBuilding: '', addressArea: '', pincode: '1' })
      ).sort(),
      ['addressArea', 'pincode']
    );
    const bank = { ...BANK, confirmAccountNumber: '123456789012', bankName: '' };
    assert.deepEqual(validateBankForm(bank), {});
    assert.equal(
      validateBankForm({ ...bank, confirmAccountNumber: '1' }).confirmAccountNumber,
      'Account numbers do not match'
    );
    assert.ok(validateBankForm({ ...bank, bankIfsc: 'bad' }).bankIfsc);
    assert.ok(validateBankForm({ ...bank, bankAccountHolder: '' }).bankAccountHolder);
  });
});

describe('Book profile local storage & sync (mobile SQLite)', () => {
  let bizId: string;

  beforeEach(async () => {
    resetDbInstance();
    resetTestDb();
    await getLocalDb();
    const book = await createLocalBusinessBook({
      name: 'HTML Constructions',
      ownerName: 'Shankar',
      phone: '7569048553',
    });
    bizId = book.id;
  });

  it('migrates local schema with profile columns idempotently', async () => {
    const db = await getLocalDb();
    await initDatabase(db as any);
    const p = await getBusinessProfile(bizId);
    assert.equal(p?.name, 'HTML Constructions');
    assert.equal(p?.isDirty, false);
    assert.equal(p?.gstin, null);
  });

  it('local edit saves fields, builds address and marks dirty', async () => {
    const p = await updateBusinessProfileLocal(bizId, {
      addressBuilding: '5-2-10/1',
      addressArea: 'Bank Colony, Tuni',
      pincode: '533401',
      businessType: 'DISTRIBUTOR',
      gstin: VALID_GSTIN,
    });
    assert.equal(p.address, '5-2-10/1, Bank Colony, Tuni - 533401');
    assert.equal(p.businessType, 'DISTRIBUTOR');
    assert.equal(p.isDirty, true);
  });

  it('never clears name / owner name and stores empty strings as null', async () => {
    const p = await updateBusinessProfileLocal(bizId, { name: '', ownerName: '  ', gstin: '' });
    assert.equal(p.name, 'HTML Constructions');
    assert.equal(p.ownerName, 'Shankar');
    assert.equal(p.gstin, null);
  });

  it('cloud refresh does not overwrite pending local edits', async () => {
    await updateBusinessProfileLocal(bizId, { name: 'Local Name', businessType: 'RETAILER' });
    await saveLocalBusinessBook({
      id: bizId,
      name: 'Cloud Name',
      businessType: 'WHOLESALER',
    } as any);
    const p = await getBusinessProfile(bizId);
    assert.equal(p?.name, 'Local Name');
    assert.equal(p?.businessType, 'RETAILER');
  });

  it('cloud refresh applies profile fields when there are no pending edits', async () => {
    await saveLocalBusinessBook({
      id: bizId,
      name: 'Cloud Name',
      address: 'Tuni - 533401',
      addressArea: 'Tuni',
      pincode: '533401',
      businessCategory: 'TRANSPORT_SERVICES',
    } as any);
    const p = await getBusinessProfile(bizId);
    assert.equal(p?.name, 'Cloud Name');
    assert.equal(p?.businessCategory, 'TRANSPORT_SERVICES');
    assert.equal(p?.address, 'Tuni - 533401');
  });

  it('a partial cloud payload keeps fields it does not mention', async () => {
    await applyRemoteBusinessProfile({ id: bizId, gstin: VALID_GSTIN });
    await applyRemoteBusinessProfile({ id: bizId, businessType: 'OTHER' });
    const p = await getBusinessProfile(bizId);
    assert.equal(p?.gstin, VALID_GSTIN);
    assert.equal(p?.businessType, 'OTHER');
  });

  it('markBusinessProfileSynced stores cloud copy and clears dirty', async () => {
    await updateBusinessProfileLocal(bizId, { gstin: VALID_GSTIN });
    await markBusinessProfileSynced({ id: bizId, gstin: VALID_GSTIN, address: '' });
    const p = await getBusinessProfile(bizId);
    assert.equal(p?.isDirty, false);
    assert.equal(p?.gstin, VALID_GSTIN);
  });

  it('logo is local-only and survives cloud refresh', async () => {
    await setBusinessLogo(bizId, 'file:///logo.jpg');
    await saveLocalBusinessBook({ id: bizId, name: 'X' } as any);
    assert.equal((await getBusinessProfile(bizId))?.logoUri, 'file:///logo.jpg');
    await setBusinessLogo(bizId, null);
    assert.equal((await getBusinessProfile(bizId))?.logoUri, null);
  });

  it('toCloudPatch / pickProfilePatch shape the PATCH body', async () => {
    const p = (await updateBusinessProfileLocal(bizId, { businessType: 'SERVICES' }))!;
    const body = toCloudPatch(p);
    assert.equal('address' in body, false, 'server derives address');
    assert.equal(body.businessType, 'SERVICES');
    assert.equal(body.name, 'HTML Constructions');
    assert.deepEqual(pickProfilePatch({ gstin: '', foo: 'x', businessType: 'OTHER' }), {
      gstin: null,
      businessType: 'OTHER',
    });
  });

  describe('pushBusinessProfile', () => {
    const token = (businessId: string) =>
      `x.${Buffer.from(JSON.stringify({ businessId })).toString('base64url')}.y`;

    it('reads businessId claim from token', () => {
      assert.equal(getTokenBusinessId(token('abc')), 'abc');
      assert.equal(getTokenBusinessId('garbage'), null);
      assert.equal(getTokenBusinessId(null), null);
    });

    it('returns NOTHING_TO_SYNC when clean', async () => {
      assert.equal(
        await pushBusinessProfile({ businessId: bizId, token: token(bizId) }),
        'NOTHING_TO_SYNC'
      );
    });

    it('SYNCED: sends PATCH and clears dirty', async () => {
      await updateBusinessProfileLocal(bizId, { gstin: VALID_GSTIN });
      let sent: any = null;
      const res = await pushBusinessProfile({
        businessId: bizId,
        token: token(bizId),
        tokenBusinessId: bizId,
        apiUrl: 'https://api.test',
        fetchImpl: async (url, init) => {
          sent = { url, method: init?.method, body: JSON.parse(init!.body as string) };
          return new Response(JSON.stringify({ business: { id: bizId, gstin: VALID_GSTIN } }), {
            status: 200,
          });
        },
      });
      assert.equal(res, 'SYNCED');
      assert.equal(sent.url, 'https://api.test/api/business');
      assert.equal(sent.method, 'PATCH');
      assert.equal(sent.body.gstin, VALID_GSTIN);
      assert.equal((await getBusinessProfile(bizId))?.isDirty, false);
    });

    it('OFFLINE: network error or 5xx keeps the edit pending', async () => {
      await updateBusinessProfileLocal(bizId, { gstin: VALID_GSTIN });
      const down = await pushBusinessProfile({
        businessId: bizId,
        token: token(bizId),
        fetchImpl: async () => {
          throw new TypeError('Network request failed');
        },
      });
      assert.equal(down, 'OFFLINE');
      const err = await pushBusinessProfile({
        businessId: bizId,
        token: token(bizId),
        fetchImpl: async () => new Response('{}', { status: 503 }),
      });
      assert.equal(err, 'OFFLINE');
      assert.equal((await getBusinessProfile(bizId))?.isDirty, true);
    });

    it('OFFLINE without token or when token is for another book', async () => {
      await updateBusinessProfileLocal(bizId, { gstin: VALID_GSTIN });
      assert.equal(await pushBusinessProfile({ businessId: bizId, token: null }), 'OFFLINE');
      assert.equal(
        await pushBusinessProfile({ businessId: bizId, token: 't', tokenBusinessId: 'other' }),
        'OFFLINE'
      );
    });

    it('REJECTED: 4xx keeps local data but stops retrying', async () => {
      await updateBusinessProfileLocal(bizId, { gstin: VALID_GSTIN });
      const res = await pushBusinessProfile({
        businessId: bizId,
        token: token(bizId),
        fetchImpl: async () => new Response('{"error":"Forbidden"}', { status: 403 }),
      });
      assert.equal(res, 'REJECTED');
      const p = await getBusinessProfile(bizId);
      assert.equal(p?.isDirty, false);
      assert.equal(p?.gstin, VALID_GSTIN);
    });

    it('pushUserName PATCHes /api/auth/me and reports failure', async () => {
      let body: any = null;
      const ok = await pushUserName({
        name: 'Shankar',
        token: 't',
        apiUrl: 'https://api.test',
        fetchImpl: async (url, init) => {
          assert.equal(url, 'https://api.test/api/auth/me');
          body = JSON.parse(init!.body as string);
          return new Response('{}', { status: 200 });
        },
      });
      assert.equal(ok, true);
      assert.deepEqual(body, { name: 'Shankar' });
      assert.equal(await pushUserName({ name: 'x', token: null }), false);
    });
  });
});

describe('Book profile API integration', () => {
  const DEVICE = '33333333-3333-4333-8333-333333333333';
  const env = { JWT_SECRET: 'integration-secret-0123456789abcdef' };
  let repos: ReturnType<typeof createMemoryRepos>;
  let app: Hono<any>;
  let token: string;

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
    return { status: res.status, body: (await res.json()) as any };
  };

  beforeEach(async () => {
    repos = createMemoryRepos();
    app = new Hono<any>();
    app.use('*', async (c, next) => {
      c.set('repos', repos as any);
      await next();
    });
    app.route('/api/auth', authRoutes);
    app.route('/api/business', businessRoutes);
    const user = await repos.users.createUser({
      id: crypto.randomUUID(),
      phone: '7569048553',
      name: 'Shankar',
    });
    await ensureInitialBusiness(repos as any, user as any, 'HTML Constructions');
    const session = await createSession({
      repos: repos as any,
      user: user as any,
      deviceId: DEVICE,
      deviceName: 'Test',
      secret: env.JWT_SECRET,
    });
    token = session.token;
  });

  it('PATCH /api/business saves profile fields and derives the address', async () => {
    const res = await call('PATCH', '/api/business', {
      addressBuilding: '5-2-10/1',
      addressArea: 'Bank Colony, Tuni',
      pincode: '533401',
      businessCategory: 'TRANSPORT_SERVICES',
      businessType: 'DISTRIBUTOR',
      gstin: '29aagcb7383j1z4',
      ...BANK,
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.business.address, '5-2-10/1, Bank Colony, Tuni - 533401');
    assert.equal(res.body.business.gstin, VALID_GSTIN);
    assert.equal(res.body.business.businessType, 'DISTRIBUTOR');
    assert.equal(res.body.business.bankIfsc, 'SBIN0001234');
  });

  it('updating only the pincode keeps the other address parts', async () => {
    await call('PATCH', '/api/business', { addressArea: 'Tuni', pincode: '533401' });
    const res = await call('PATCH', '/api/business', { pincode: '533402' });
    assert.equal(res.body.business.address, 'Tuni - 533402');
  });

  it('rejects invalid GSTIN, incomplete bank details and unknown types', async () => {
    assert.equal((await call('PATCH', '/api/business', { gstin: '29AAGCB7383J1Z5' })).status, 400);
    assert.equal(
      (await call('PATCH', '/api/business', { bankAccountNumber: '123456789012' })).status,
      400
    );
    assert.equal((await call('PATCH', '/api/business', { businessType: 'FARMER' })).status, 400);
  });

  it('clears GSTIN and bank account with null', async () => {
    await call('PATCH', '/api/business', { gstin: VALID_GSTIN, ...BANK });
    const res = await call('PATCH', '/api/business', {
      gstin: null,
      bankAccountHolder: null,
      bankAccountNumber: null,
      bankIfsc: null,
      bankName: null,
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.business.gstin, null);
    assert.equal(res.body.business.bankAccountNumber, null);
  });

  it('staff cannot edit the book profile', async () => {
    repos.users.members[0]!.role = 'STAFF';
    const user = repos.users.users[0]!;
    const staff = await createSession({
      repos: repos as any,
      user: user as any,
      deviceId: DEVICE,
      deviceName: 'T',
      secret: env.JWT_SECRET,
    });
    const res = await call('PATCH', '/api/business', { businessType: 'OTHER' }, staff.token);
    assert.equal(res.status, 403);
  });

  it('PATCH /api/auth/me updates the user name and validates it', async () => {
    const ok = await call('PATCH', '/api/auth/me', { name: '  Shankar Rao ' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.user.name, 'Shankar Rao');
    assert.equal(ok.body.user.passwordHash, undefined);
    assert.equal((await call('PATCH', '/api/auth/me', { name: 'S' })).status, 400);
    assert.equal(
      (await call('PATCH', '/api/auth/me', { name: 'Valid Name' }, 'bad-token')).status,
      401
    );
  });
});
