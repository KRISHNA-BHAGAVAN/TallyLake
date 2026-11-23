import { Hono } from 'hono';
import { CreateInvitationSchema, UpdateMeSchema } from '@tally-lake/contracts';
import { Env, HonoVariables } from '../types';
import { authMiddleware, requireOwner } from '../middleware/auth';
import { getAuthChannel } from '../services/auth-config';
import { OTP_TTL_SECONDS, OTP_RESEND_COOLDOWN_SECONDS } from '../services/otp.service';
import { toPublicUser } from '../services/session.service';
import { authFlowRoutes } from './auth-flow.routes';

export const authRoutes = new Hono<{ Bindings: Env; Variables: HonoVariables }>();

// Auth configuration: which identifier the client should ask for (AUTH_OTP_CHANNEL)
authRoutes.get('/config', (c) => {
  return c.json({
    channel: getAuthChannel(c.env),
    otpTtlSeconds: OTP_TTL_SECONDS,
    otpResendSeconds: OTP_RESEND_COOLDOWN_SECONDS,
  });
});

// OTP request/verify, signup, login, password reset
authRoutes.route('/', authFlowRoutes);

// Create member invitation (Owner only)
authRoutes.post('/invitations', authMiddleware, requireOwner, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = CreateInvitationSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const auth = c.get('auth')!;
  const repos = c.get('repos');

  // Generate 8-character invitation code
  const code = crypto.randomUUID().slice(0, 8).toUpperCase();
  const expiresAt = new Date(Date.now() + parsed.data.expiresInHours * 60 * 60 * 1000);

  const invite = await repos.users.createInvitation({
    id: crypto.randomUUID(),
    businessId: auth.businessId,
    code,
    role: parsed.data.role,
    recipientPhone: parsed.data.recipientPhone,
    expiresAt,
    createdById: auth.userId,
  });

  return c.json({
    success: true,
    invitation: invite,
  });
});

// Get current session
authRoutes.get('/me', authMiddleware, async (c) => {
  const auth = c.get('auth')!;
  const repos = c.get('repos');

  const user = await repos.users.findById(auth.userId);
  const business = await repos.businesses.findById(auth.businessId);

  return c.json({
    user: user ? toPublicUser(user) : null,
    role: auth.role,
    business,
    deviceId: auth.deviceId,
  });
});

// Update the signed-in user's profile (name)
authRoutes.patch('/me', authMiddleware, async (c) => {
  const parsed = UpdateMeSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Validation failed' }, 400);
  }
  const auth = c.get('auth')!;
  const user = await c.get('repos').users.updateUser(auth.userId, { name: parsed.data.name });
  return c.json({ success: true, user: toPublicUser(user) });
});

// Revoke a device (Owner only)
authRoutes.post('/devices/:id/revoke', authMiddleware, requireOwner, async (c) => {
  const deviceId = c.req.param('id');
  const repos = c.get('repos');
  await repos.users.revokeDevice(deviceId);
  return c.json({ success: true, message: `Device ${deviceId} revoked` });
});
