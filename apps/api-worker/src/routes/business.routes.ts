import { Hono } from 'hono';
import {
  UpdateBusinessSettingsSchema,
  CreateBusinessSchema,
  SwitchBusinessSchema,
  formatBusinessAddress,
} from '@tally-lake/contracts';
import { Env, HonoVariables } from '../types';
import { authMiddleware, requireOwner, signSessionToken } from '../middleware/auth';
import { getJwtSecret } from '../services/auth-config';
import { deleteStoredImage, readImageUpload, serveImage } from '../services/image-upload';

export const businessRoutes = new Hono<{ Bindings: Env; Variables: HonoVariables }>();

businessRoutes.use('*', authMiddleware);

// Get current active business profile
businessRoutes.get('/', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const business = await repos.businesses.findById(auth.businessId);
  if (!business) {
    return c.json({ error: 'Business not found' }, 404);
  }

  return c.json({ business });
});

// List all businesses for the authenticated user
businessRoutes.get('/my-businesses', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const businesses = await repos.users.findBusinessesByUserId(auth.userId);
  return c.json({ businesses });
});

// Create a new business book
businessRoutes.post('/', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = CreateBusinessSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const newBizId = crypto.randomUUID();
  const newBiz = await repos.businesses.create({
    id: newBizId,
    name: parsed.data.name.trim(),
    ownerName: parsed.data.ownerName || 'Business Owner',
    phone: parsed.data.phone || auth.phone,
    currency: parsed.data.currency || 'INR',
    defaultLanguage: parsed.data.defaultLanguage || 'en',
    address: '',
  });

  await repos.users.addMember({
    id: crypto.randomUUID(),
    businessId: newBizId,
    userId: auth.userId,
    role: 'OWNER',
  });

  // Issue new token scoped to this newly created business
  const nowSeconds = Math.floor(Date.now() / 1000);
  const expiresAtSeconds = nowSeconds + 30 * 24 * 60 * 60;
  const tokenPayload = {
    userId: auth.userId,
    businessId: newBizId,
    phone: auth.phone,
    role: 'OWNER' as const,
    deviceId: auth.deviceId,
    issuedAt: nowSeconds,
    expiresAt: expiresAtSeconds,
  };
  const secret = getJwtSecret(c.env);
  const token = await signSessionToken(tokenPayload, secret);

  const allBiz = await repos.users.findBusinessesByUserId(auth.userId);

  return c.json(
    {
      success: true,
      business: newBiz,
      token,
      businesses: allBiz,
    },
    201
  );
});

// Switch active business book
businessRoutes.post('/switch', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = SwitchBusinessSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const { businessId } = parsed.data;
  const member = await repos.users.findMember(businessId, auth.userId);
  if (!member) {
    return c.json({ error: 'You are not a member of this business' }, 403);
  }

  const targetBiz = await repos.businesses.findById(businessId);
  if (!targetBiz) {
    return c.json({ error: 'Business not found' }, 404);
  }

  // Issue new session token scoped to switched business
  const nowSeconds = Math.floor(Date.now() / 1000);
  const expiresAtSeconds = nowSeconds + 30 * 24 * 60 * 60;
  const tokenPayload = {
    userId: auth.userId,
    businessId: targetBiz.id,
    phone: auth.phone,
    role: member.role as 'OWNER' | 'STAFF',
    deviceId: auth.deviceId,
    issuedAt: nowSeconds,
    expiresAt: expiresAtSeconds,
  };
  const secret = getJwtSecret(c.env);
  const token = await signSessionToken(tokenPayload, secret);

  return c.json({
    success: true,
    token,
    business: targetBiz,
  });
});

// Update business settings (Owner only)
businessRoutes.patch('/', requireOwner, async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const body = await c.req.json().catch(() => ({}));
  const parsed = UpdateBusinessSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const patch: Record<string, unknown> = { ...parsed.data };
  const touchesAddress = ['addressBuilding', 'addressArea', 'pincode'].some(
    (k) => parsed.data[k as keyof typeof parsed.data] !== undefined
  );
  if (touchesAddress) {
    // Keep the legacy single-line `address` in sync with the structured parts.
    const current = await repos.businesses.findById(auth.businessId);
    patch.address = formatBusinessAddress({
      addressBuilding:
        parsed.data.addressBuilding !== undefined
          ? parsed.data.addressBuilding
          : current?.addressBuilding,
      addressArea:
        parsed.data.addressArea !== undefined ? parsed.data.addressArea : current?.addressArea,
      pincode: parsed.data.pincode !== undefined ? parsed.data.pincode : current?.pincode,
    });
  }

  const updated = await repos.businesses.update(auth.businessId, patch);
  return c.json({ success: true, business: updated });
});

/* ------------------------------------------------------------- book logo */

// Upload / replace the active book's logo (Owner only). Stored in R2; key saved on the business.
businessRoutes.post('/logo', requireOwner, async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');
  const business = await repos.businesses.findById(auth.businessId);
  if (!business) return c.json({ error: 'Business not found' }, 404);

  const image = await readImageUpload(c);
  if (image instanceof Response) return image;

  const previousKey = business.logoKey;
  const key = `businesses/${business.id}/logo/${crypto.randomUUID()}.${image.ext}`;
  await c.get('storage').put(key, image.bytes, {
    contentType: image.contentType,
    metadata: { businessId: business.id },
  });
  await repos.businesses.update(business.id, { logoKey: key });
  if (previousKey !== key) await deleteStoredImage(c, previousKey);
  return c.json({ success: true, logoKey: key }, 201);
});

// Download a book's logo. Any member of the book may read it (defaults to the active book).
businessRoutes.get('/logo', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');
  const businessId = c.req.query('businessId') || auth.businessId;
  if (businessId !== auth.businessId) {
    const member = await repos.users.findMember(businessId, auth.userId);
    if (!member) return c.json({ error: 'You are not a member of this business' }, 403);
  }
  const business = await repos.businesses.findById(businessId);
  if (!business) return c.json({ error: 'Business not found' }, 404);
  return serveImage(c, business.logoKey);
});

businessRoutes.delete('/logo', requireOwner, async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');
  const business = await repos.businesses.findById(auth.businessId);
  if (!business) return c.json({ error: 'Business not found' }, 404);
  const previousKey = business.logoKey;
  if (previousKey) {
    await repos.businesses.update(business.id, { logoKey: null });
    await deleteStoredImage(c, previousKey);
  }
  return c.json({ success: true });
});
