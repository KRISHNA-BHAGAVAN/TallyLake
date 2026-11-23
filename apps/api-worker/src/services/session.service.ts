import type { UserRow } from '@tally-lake/database';
import type { Repositories } from '../types';
import { signSessionToken } from '../middleware/auth';

export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
export const DEFAULT_BUSINESS_NAME = 'My Business Book';

/** User fields safe to send to clients (never the password hash or lockout state). */
export function toPublicUser(user: UserRow) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    email: user.email,
    isVerified: user.isVerified,
  };
}

/** Creates the first business book (OWNER) when the user has none yet. */
export async function ensureInitialBusiness(
  repos: Repositories,
  user: UserRow,
  businessName?: string
): Promise<void> {
  const existing = await repos.users.findBusinessesByUserId(user.id);
  if (existing.length > 0) return;

  const business = await repos.businesses.create({
    id: crypto.randomUUID(),
    name: businessName?.trim() || DEFAULT_BUSINESS_NAME,
    ownerName: user.name?.trim() || 'Business Owner',
    phone: user.phone,
    email: user.email,
    address: '',
    currency: 'INR',
    defaultLanguage: 'en',
  });
  await repos.users.addMember({
    id: crypto.randomUUID(),
    businessId: business.id,
    userId: user.id,
    role: 'OWNER',
  });
}

/** Registers the device and issues a 30-day session scoped to the user's primary business. */
export async function createSession(params: {
  repos: Repositories;
  user: UserRow;
  deviceId: string;
  deviceName: string;
  secret: string;
}) {
  const { repos, user, deviceId, deviceName, secret } = params;
  const allBusinesses = await repos.users.findBusinessesByUserId(user.id);
  const primary = allBusinesses[0];
  if (!primary) throw new Error('User has no business book');

  const role = primary.role === 'STAFF' ? 'STAFF' : 'OWNER';
  await repos.users.registerDevice({
    id: deviceId,
    userId: user.id,
    businessId: primary.id,
    deviceName,
  });

  const issuedAt = Math.floor(Date.now() / 1000);
  const token = await signSessionToken(
    {
      userId: user.id,
      businessId: primary.id,
      phone: user.phone,
      role,
      deviceId,
      issuedAt,
      expiresAt: issuedAt + SESSION_TTL_SECONDS,
    },
    secret
  );

  const { role: _role, ...business } = primary;
  return {
    success: true as const,
    token,
    user: { ...toPublicUser(user), role, businessId: primary.id },
    business,
    businesses: allBusinesses,
  };
}
