import { Hono } from 'hono';
import { UpdateBusinessSettingsSchema } from '@tally-lake/contracts';
import { Env, HonoVariables } from '../types';
import { authMiddleware, requireOwner } from '../middleware/auth';

export const businessRoutes = new Hono<{ Bindings: Env; Variables: HonoVariables }>();

businessRoutes.use('*', authMiddleware);

// Get current business profile
businessRoutes.get('/', async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const business = await repos.businesses.findById(auth.businessId);
  if (!business) {
    return c.json({ error: 'Business not found' }, 404);
  }

  return c.json({ business });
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

  const updated = await repos.businesses.update(auth.businessId, parsed.data);
  return c.json({ success: true, business: updated });
});
