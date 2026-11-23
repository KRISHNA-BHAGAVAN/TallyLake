import { Hono, type Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import {
  RequestOtpSchema,
  VerifyOtpSchema,
  SignupSchema,
  LoginSchema,
  ResetPasswordSchema,
  normalizeIdentifier,
  normalizeEmail,
  normalizePhone,
  type AuthChannel,
  type AuthErrorCode,
} from '@tally-lake/contracts';
import type { ZodError } from 'zod';
import { Env, HonoVariables } from '../types';
import { createOtpProvider } from '../services/otp-provider';
import { getAuthChannel, getJwtSecret } from '../services/auth-config';
import { issueOtp, verifyOtp } from '../services/otp.service';
import {
  signVerificationToken,
  readVerificationToken,
  VERIFICATION_TOKEN_TTL_SECONDS,
} from '../services/verification-token';
import { hashPassword, verifyPassword } from '../services/password';
import { createSession, ensureInitialBusiness } from '../services/session.service';

type AppContext = Context<{ Bindings: Env; Variables: HonoVariables }>;

export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_LOCK_SECONDS = 15 * 60;

export const authFlowRoutes = new Hono<{ Bindings: Env; Variables: HonoVariables }>();

function fail(
  c: AppContext,
  status: ContentfulStatusCode,
  code: AuthErrorCode,
  error: string,
  extra: Record<string, unknown> = {}
) {
  return c.json({ error, code, ...extra }, status);
}

function validationFailed(c: AppContext, err: ZodError) {
  return fail(c, 400, 'VALIDATION_FAILED', err.issues[0]?.message ?? 'Invalid request', {
    details: err.flatten().fieldErrors,
  });
}

const identifierLabel = (channel: AuthChannel) =>
  channel === 'EMAIL' ? 'email address' : 'mobile number';

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505';
}

// Send a 6-digit code for SIGNUP or RESET_PASSWORD
authFlowRoutes.post('/otp/request', async (c) => {
  const parsed = RequestOtpSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return validationFailed(c, parsed.error);

  const channel = getAuthChannel(c.env);
  const identifier = normalizeIdentifier(channel, parsed.data.identifier);
  if (!identifier) {
    return fail(c, 400, 'INVALID_IDENTIFIER', `Enter a valid ${identifierLabel(channel)}`);
  }

  const { purpose } = parsed.data;
  const repos = c.get('repos');
  const existing = await repos.users.findByIdentifier(identifier);

  if (purpose === 'SIGNUP' && existing?.user.passwordHash) {
    return fail(
      c,
      409,
      'ACCOUNT_EXISTS',
      `An account with this ${identifierLabel(channel)} already exists. Please sign in.`
    );
  }
  if (purpose === 'RESET_PASSWORD' && !existing) {
    return fail(
      c,
      404,
      'ACCOUNT_NOT_FOUND',
      `No account found with this ${identifierLabel(channel)}`
    );
  }

  const result = await issueOtp({
    repo: repos.otps,
    provider: createOtpProvider(c.env),
    secret: getJwtSecret(c.env),
    identifier,
    purpose,
  });

  if (!result.ok && result.code === 'OTP_COOLDOWN') {
    return fail(
      c,
      429,
      'OTP_COOLDOWN',
      `Please wait ${result.retryAfterSeconds}s before requesting another code`,
      {
        retryAfterSeconds: result.retryAfterSeconds,
      }
    );
  }
  if (!result.ok) {
    console.error(
      `[OTP send failed] channel=${channel}`,
      result.code === 'OTP_SEND_FAILED' ? result.error : ''
    );
    return fail(c, 502, 'OTP_SEND_FAILED', 'Could not send the code right now. Please try again.');
  }

  return c.json({
    success: true,
    channel,
    identifier,
    expiresInSeconds: result.expiresInSeconds,
    resendInSeconds: result.resendInSeconds,
  });
});

// Verify a code and return a short-lived verification token
authFlowRoutes.post('/otp/verify', async (c) => {
  const parsed = VerifyOtpSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return validationFailed(c, parsed.error);

  const channel = getAuthChannel(c.env);
  const identifier = normalizeIdentifier(channel, parsed.data.identifier);
  if (!identifier) {
    return fail(c, 400, 'INVALID_IDENTIFIER', `Enter a valid ${identifierLabel(channel)}`);
  }

  const secret = getJwtSecret(c.env);
  const { purpose, otp } = parsed.data;
  const result = await verifyOtp({
    repo: c.get('repos').otps,
    secret,
    identifier,
    purpose,
    code: otp,
  });

  switch (result.status) {
    case 'VALID': {
      const verificationToken = await signVerificationToken(
        { identifier, purpose, otpId: result.otpId },
        secret
      );
      return c.json({
        success: true,
        verificationToken,
        expiresInSeconds: VERIFICATION_TOKEN_TTL_SECONDS,
      });
    }
    case 'INVALID':
      return fail(
        c,
        400,
        'OTP_INVALID',
        `Incorrect code. ${result.attemptsLeft} attempt${result.attemptsLeft === 1 ? '' : 's'} left.`,
        { attemptsLeft: result.attemptsLeft }
      );
    case 'EXPIRED':
      return fail(
        c,
        400,
        'OTP_EXPIRED',
        'This code has expired. Tap Resend code to get a new one.'
      );
    case 'TOO_MANY_ATTEMPTS':
      return fail(
        c,
        429,
        'OTP_TOO_MANY_ATTEMPTS',
        'Too many incorrect attempts. Tap Resend code to get a new one.'
      );
    default:
      return fail(
        c,
        400,
        'OTP_NOT_REQUESTED',
        'No active code found. Tap Resend code to get a new one.'
      );
  }
});

// Complete signup after OTP verification
authFlowRoutes.post('/signup', async (c) => {
  const parsed = SignupSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return validationFailed(c, parsed.error);

  const secret = getJwtSecret(c.env);
  const body = parsed.data;
  const claims = await readVerificationToken(body.verificationToken, secret, 'SIGNUP');
  if (!claims) {
    return fail(
      c,
      401,
      'VERIFICATION_INVALID',
      'Your verification has expired. Please verify again.'
    );
  }

  const channel = getAuthChannel(c.env);
  const phone = channel === 'EMAIL' ? normalizePhone(body.phone) : claims.identifier;
  const email =
    channel === 'EMAIL' ? claims.identifier : body.email ? normalizeEmail(body.email) : null;
  if (!phone) return fail(c, 400, 'VALIDATION_FAILED', 'Enter a valid 10-digit mobile number');
  if (channel === 'WHATSAPP' && body.email && !email) {
    return fail(c, 400, 'VALIDATION_FAILED', 'Enter a valid email address');
  }

  const repos = c.get('repos');
  const existing = await repos.users.findByIdentifier(claims.identifier);
  if (existing?.user.passwordHash) {
    return fail(c, 409, 'ACCOUNT_EXISTS', 'This account already exists. Please sign in.');
  }
  const selfId = existing?.user.id;
  const phoneOwner = await repos.users.findByIdentifier(phone);
  if (phoneOwner && phoneOwner.user.id !== selfId) {
    return fail(c, 409, 'PHONE_IN_USE', 'This mobile number is already linked to another account');
  }
  if (email) {
    const emailOwner = await repos.users.findByIdentifier(email);
    if (emailOwner && emailOwner.user.id !== selfId) {
      return fail(c, 409, 'EMAIL_IN_USE', 'This email is already linked to another account');
    }
  }

  if (!(await repos.otps.consume(claims.otpId))) {
    return fail(
      c,
      409,
      'VERIFICATION_USED',
      'This verification was already used. Please verify again.'
    );
  }
  await repos.otps.consumeAll(claims.identifier, 'SIGNUP');

  const profile = {
    phone,
    email,
    name: body.name,
    passwordHash: await hashPassword(body.password),
    isVerified: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
  };

  let user;
  try {
    user = existing
      ? await repos.users.updateUser(existing.user.id, profile)
      : await repos.users.createUser({ id: crypto.randomUUID(), ...profile });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return fail(
        c,
        409,
        'ACCOUNT_EXISTS',
        'An account with these details already exists. Please sign in.'
      );
    }
    throw err;
  }

  await ensureInitialBusiness(repos, user, body.businessName);
  const session = await createSession({
    repos,
    user,
    deviceId: body.deviceId,
    deviceName: body.deviceName,
    secret,
  });
  return c.json(session, 201);
});

// Sign in with identifier + password
authFlowRoutes.post('/login', async (c) => {
  const parsed = LoginSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return validationFailed(c, parsed.error);

  const channel = getAuthChannel(c.env);
  const identifier = normalizeIdentifier(channel, parsed.data.identifier);
  if (!identifier) {
    return fail(c, 400, 'INVALID_IDENTIFIER', `Enter a valid ${identifierLabel(channel)}`);
  }

  const repos = c.get('repos');
  const found = await repos.users.findByIdentifier(identifier);
  if (!found) {
    return fail(
      c,
      404,
      'ACCOUNT_NOT_FOUND',
      `No account found with this ${identifierLabel(channel)}. Create an account to continue.`
    );
  }

  const { user, dbNow } = found;
  if (!user.passwordHash) {
    return fail(
      c,
      403,
      'PASSWORD_NOT_SET',
      'Your account has no password yet. Tap Forgot password to set one.'
    );
  }

  const lockedFor = (until: Date | null, now: Date) =>
    until ? Math.ceil((new Date(until).getTime() - now.getTime()) / 1000) : 0;
  const lockedSeconds = lockedFor(user.lockedUntil, dbNow);
  if (lockedSeconds > 0) {
    return fail(
      c,
      429,
      'ACCOUNT_LOCKED',
      `Too many failed attempts. Try again in ${Math.ceil(lockedSeconds / 60)} min or reset your password.`,
      {
        retryAfterSeconds: lockedSeconds,
      }
    );
  }

  if (!(await verifyPassword(parsed.data.password, user.passwordHash))) {
    const res = await repos.users.recordFailedLogin(
      user.id,
      LOGIN_MAX_ATTEMPTS,
      LOGIN_LOCK_SECONDS
    );
    const nowLocked = lockedFor(res.lockedUntil, res.dbNow);
    if (nowLocked > 0) {
      return fail(
        c,
        429,
        'ACCOUNT_LOCKED',
        `Too many failed attempts. Try again in ${Math.ceil(nowLocked / 60)} min or reset your password.`,
        {
          retryAfterSeconds: nowLocked,
        }
      );
    }
    const attemptsLeft = LOGIN_MAX_ATTEMPTS - res.failedLoginAttempts;
    const suffix =
      attemptsLeft <= 2 ? ` ${attemptsLeft} attempt${attemptsLeft === 1 ? '' : 's'} left.` : '';
    return fail(c, 401, 'INVALID_CREDENTIALS', `Incorrect password.${suffix}`, { attemptsLeft });
  }

  if (user.failedLoginAttempts > 0 || user.lockedUntil)
    await repos.users.resetFailedLogins(user.id);
  await ensureInitialBusiness(repos, user);
  const session = await createSession({
    repos,
    user,
    deviceId: parsed.data.deviceId,
    deviceName: parsed.data.deviceName,
    secret: getJwtSecret(c.env),
  });
  return c.json(session);
});

// Set a new password after RESET_PASSWORD OTP verification
authFlowRoutes.post('/password/reset', async (c) => {
  const parsed = ResetPasswordSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return validationFailed(c, parsed.error);

  const claims = await readVerificationToken(
    parsed.data.verificationToken,
    getJwtSecret(c.env),
    'RESET_PASSWORD'
  );
  if (!claims) {
    return fail(
      c,
      401,
      'VERIFICATION_INVALID',
      'Your verification has expired. Please verify again.'
    );
  }

  const repos = c.get('repos');
  const found = await repos.users.findByIdentifier(claims.identifier);
  if (!found) return fail(c, 404, 'ACCOUNT_NOT_FOUND', 'Account not found');

  if (!(await repos.otps.consume(claims.otpId))) {
    return fail(
      c,
      409,
      'VERIFICATION_USED',
      'This verification was already used. Please verify again.'
    );
  }
  await repos.otps.consumeAll(claims.identifier, 'RESET_PASSWORD');
  await repos.users.setPassword(found.user.id, await hashPassword(parsed.data.password));

  return c.json({ success: true, identifier: claims.identifier });
});
