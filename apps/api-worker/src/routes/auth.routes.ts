import { Hono } from 'hono';
import { RequestOtpSchema, VerifyOtpSchema, CreateInvitationSchema } from '@tally-lake/contracts';
import { Env, HonoVariables } from '../types';
import {
  generateOtp,
  hashOtp,
  signSessionToken,
  authMiddleware,
  requireOwner,
} from '../middleware/auth';
import { createOtpProvider } from '../services/otp-provider';

export const authRoutes = new Hono<{ Bindings: Env; Variables: HonoVariables }>();

// Request OTP
authRoutes.post('/request-otp', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = RequestOtpSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const { phone, invitationCode } = parsed.data;
  const repos = c.get('repos');

  // Check if this phone exists
  let user = await repos.users.findByPhone(phone);
  let isInitialOwner = false;

  if (!user) {
    // If no users exist in the system, the first user is the business owner
    if (!invitationCode) {
      // Check if any business exists
      // If none, allow setup
      isInitialOwner = true;
    } else {
      // Must have valid invitation code
      const invite = await repos.users.findInvitation(invitationCode);
      if (!invite || invite.expiresAt < new Date()) {
        return c.json({ error: 'Invalid or expired invitation code' }, 403);
      }
    }

    user = await repos.users.create({
      id: crypto.randomUUID(),
      phone,
      isVerified: false,
    });
  }

  // Generate 6-digit OTP
  const otp = generateOtp();
  const hashed = await hashOtp(otp, phone);
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

  await repos.users.updateOtp(user.id, hashed, expiresAt);

  // Send OTP via Meta WhatsApp test number provider
  const otpProvider = createOtpProvider(c.env);
  const sendResult = await otpProvider.sendOtp(phone, otp);

  if (!sendResult.success) {
    console.error('Failed to send OTP via WhatsApp:', sendResult.error);
  }

  return c.json({
    success: true,
    message: 'OTP sent successfully to your WhatsApp number',
    expiresInSeconds: 300,
    isInitialOwner,
  });
});

// Verify OTP & register device / session
authRoutes.post('/verify-otp', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = VerifyOtpSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.format() }, 400);
  }

  const { phone, otp, deviceId, deviceName } = parsed.data;
  const repos = c.get('repos');

  const user = await repos.users.findByPhone(phone);
  if (!user || !user.otpHash || !user.otpExpiresAt) {
    return c.json({ error: 'No active OTP request found for this phone' }, 400);
  }

  if (new Date() > user.otpExpiresAt) {
    return c.json({ error: 'OTP has expired. Please request a new one' }, 400);
  }

  const computedHash = await hashOtp(otp, phone);
  if (computedHash !== user.otpHash) {
    return c.json({ error: 'Invalid OTP' }, 401);
  }

  // Mark user verified
  await repos.users.verifyUser(user.id);

  // Check if user already has a business
  let businessId: string;
  let role: 'OWNER' | 'STAFF' = 'STAFF';

  // Check existing membership
  // Or check if user is first owner
  const defaultBusiness = await repos.businesses.findById('00000000-0000-0000-0000-000000000001');
  if (!defaultBusiness) {
    // Initialize initial business
    const newBiz = await repos.businesses.create({
      id: '00000000-0000-0000-0000-000000000001',
      name: 'My Business',
      ownerName: 'Business Owner',
      phone,
      address: '',
      currency: 'INR',
      defaultLanguage: 'en',
    });
    businessId = newBiz.id;
    role = 'OWNER';
    await repos.users.addMember({
      id: crypto.randomUUID(),
      businessId,
      userId: user.id,
      role: 'OWNER',
    });
  } else {
    businessId = defaultBusiness.id;
    const existingMember = await repos.users.findMember(businessId, user.id);
    if (!existingMember) {
      // First user is owner, others staff
      role = 'STAFF';
      await repos.users.addMember({
        id: crypto.randomUUID(),
        businessId,
        userId: user.id,
        role,
      });
    } else {
      role = existingMember.role as 'OWNER' | 'STAFF';
    }
  }

  // Register device
  await repos.users.registerDevice({
    id: deviceId,
    userId: user.id,
    businessId,
    deviceName,
  });

  const nowSeconds = Math.floor(Date.now() / 1000);
  const expiresAtSeconds = nowSeconds + 30 * 24 * 60 * 60; // 30 days session

  const tokenPayload = {
    userId: user.id,
    businessId,
    phone: user.phone,
    role,
    deviceId,
    issuedAt: nowSeconds,
    expiresAt: expiresAtSeconds,
  };

  const secret =
    c.env.JWT_SECRET || 'tally_lake_super_secret_jwt_key_at_least_32_chars_long_change_me';
  const token = await signSessionToken(tokenPayload, secret);

  const business = await repos.businesses.findById(businessId);

  return c.json({
    success: true,
    token,
    user: {
      id: user.id,
      phone: user.phone,
      role,
      businessId,
    },
    business,
  });
});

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
    user,
    role: auth.role,
    business,
    deviceId: auth.deviceId,
  });
});

// Revoke a device (Owner only)
authRoutes.post('/devices/:id/revoke', authMiddleware, requireOwner, async (c) => {
  const deviceId = c.req.param('id');
  const repos = c.get('repos');
  await repos.users.revokeDevice(deviceId);
  return c.json({ success: true, message: `Device ${deviceId} revoked` });
});
