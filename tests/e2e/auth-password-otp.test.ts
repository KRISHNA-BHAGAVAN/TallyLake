import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeEmail,
  normalizePhone,
  normalizeIdentifier,
  getPasswordIssue,
  SignupSchema,
  VerifyOtpSchema,
  ResetPasswordSchema,
  LoginSchema,
} from '../../packages/contracts/src';
import {
  hashPassword,
  verifyPassword,
  timingSafeEqual,
} from '../../apps/api-worker/src/services/password';
import {
  issueOtp,
  verifyOtp,
  hashOtpCode,
  generateOtpCode,
  OTP_TTL_SECONDS,
  OTP_GRACE_SECONDS,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SECONDS,
} from '../../apps/api-worker/src/services/otp.service';
import {
  signVerificationToken,
  readVerificationToken,
} from '../../apps/api-worker/src/services/verification-token';
import { getAuthChannel, getJwtSecret } from '../../apps/api-worker/src/services/auth-config';
import {
  BrevoEmailOtpProvider,
  describeOtpPurpose,
  type IOtpDeliveryProvider,
} from '../../apps/api-worker/src/services/otp-provider';
import { TestClock, MemoryOtpRepository } from '../adapters/auth-memory-repos';

const SECRET = 'test-secret-key-for-otp-hashing-0123456789';

class CapturingProvider implements IOtpDeliveryProvider {
  readonly channel = 'DEV' as const;
  sent: { to: string; otp: string; purpose?: string }[] = [];
  fail = false;
  async sendOtp(to: string, otp: string, options: { purpose?: string } = {}) {
    if (this.fail) return { success: false, error: 'boom' };
    this.sent.push({ to, otp, purpose: options.purpose });
    return { success: true };
  }
  last() {
    return this.sent[this.sent.length - 1]!.otp;
  }
}

describe('Auth contracts: identifier normalization & password rules', () => {
  it('normalizes emails to lowercase and rejects invalid ones', () => {
    assert.equal(normalizeEmail('  User@Example.COM '), 'user@example.com');
    assert.equal(normalizeEmail('not-an-email'), null);
    assert.equal(normalizeEmail(''), null);
    assert.equal(normalizeEmail(undefined), null);
  });

  it('normalizes Indian mobile numbers (strips +91 / 0 / spaces)', () => {
    assert.equal(normalizePhone('98765 43210'), '9876543210');
    assert.equal(normalizePhone('+91 98765-43210'), '9876543210');
    assert.equal(normalizePhone('09876543210'), '9876543210');
    assert.equal(normalizePhone('12345'), null);
    assert.equal(normalizePhone('1234567890'), null, 'must start with 6-9');
  });

  it('normalizes identifier according to channel', () => {
    assert.equal(normalizeIdentifier('EMAIL', 'A@B.co'), 'a@b.co');
    assert.equal(normalizeIdentifier('EMAIL', '9876543210'), null);
    assert.equal(normalizeIdentifier('WHATSAPP', '+919876543210'), '9876543210');
    assert.equal(normalizeIdentifier('WHATSAPP', 'a@b.co'), null);
  });

  it('enforces password length and letters+numbers', () => {
    assert.match(getPasswordIssue('abc12')!, /at least 8/);
    assert.match(getPasswordIssue('abcdefgh')!, /letters and numbers/);
    assert.match(getPasswordIssue('12345678')!, /letters and numbers/);
    assert.equal(getPasswordIssue('secret123'), null);
    assert.match(getPasswordIssue('a1'.repeat(65))!, /at most 128/);
  });

  it('VerifyOtpSchema strips non-digits and requires 6 digits', () => {
    const ok = VerifyOtpSchema.safeParse({
      identifier: 'a@b.co',
      purpose: 'SIGNUP',
      otp: ' 123 456 ',
    });
    assert.equal(ok.success, true);
    assert.equal(ok.data?.otp, '123456');
    assert.equal(
      VerifyOtpSchema.safeParse({ identifier: 'a@b.co', purpose: 'SIGNUP', otp: '12345' }).success,
      false
    );
    assert.equal(
      VerifyOtpSchema.safeParse({ identifier: 'a@b.co', purpose: 'LOGIN', otp: '123456' }).success,
      false
    );
  });

  it('SignupSchema requires name and a strong password', () => {
    const base = {
      verificationToken: 'x'.repeat(20),
      name: 'Ravi Kumar',
      phone: '9876543210',
      password: 'secret123',
      deviceId: '11111111-1111-4111-8111-111111111111',
      deviceName: 'Android Device',
    };
    assert.equal(SignupSchema.safeParse(base).success, true);
    assert.equal(SignupSchema.safeParse({ ...base, name: 'R' }).success, false);
    assert.equal(SignupSchema.safeParse({ ...base, password: 'short' }).success, false);
  });

  it('ResetPasswordSchema and LoginSchema validate payloads', () => {
    assert.equal(
      ResetPasswordSchema.safeParse({ verificationToken: 'x'.repeat(20), password: 'newpass99' })
        .success,
      true
    );
    assert.equal(
      ResetPasswordSchema.safeParse({ verificationToken: 'x'.repeat(20), password: 'weak' })
        .success,
      false
    );
    assert.equal(
      LoginSchema.safeParse({
        identifier: 'a@b.co',
        password: 'x',
        deviceId: 'bad',
        deviceName: 'd',
      }).success,
      false
    );
  });
});

describe('Password hashing service', () => {
  it('hashes with PBKDF2 and verifies the correct password only', async () => {
    const stored = await hashPassword('secret123');
    assert.match(stored, /^pbkdf2\$100000\$/);
    assert.equal(await verifyPassword('secret123', stored), true);
    assert.equal(await verifyPassword('secret124', stored), false);
  });

  it('uses a random salt per hash', async () => {
    assert.notEqual(await hashPassword('secret123'), await hashPassword('secret123'));
  });

  it('rejects null, malformed, and tampered hashes', async () => {
    const stored = await hashPassword('secret123');
    assert.equal(await verifyPassword('secret123', null), false);
    assert.equal(await verifyPassword('secret123', 'garbage'), false);
    assert.equal(await verifyPassword('secret123', stored.replace('100000', '999999')), false);
    const parts = stored.split('$');
    parts[3] = Buffer.from('x'.repeat(32)).toString('base64');
    assert.equal(await verifyPassword('secret123', parts.join('$')), false);
  });

  it('timingSafeEqual compares bytes exactly', () => {
    assert.equal(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2])), true);
    assert.equal(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3])), false);
    assert.equal(timingSafeEqual(new Uint8Array([1]), new Uint8Array([1, 2])), false);
  });
});

describe('OTP service', () => {
  let clock: TestClock;
  let repo: MemoryOtpRepository;
  let provider: CapturingProvider;
  const id = 'user@example.com';
  const issue = (purpose: 'SIGNUP' | 'RESET_PASSWORD' = 'SIGNUP') =>
    issueOtp({ repo: repo as any, provider, secret: SECRET, identifier: id, purpose });
  const check = (code: string, purpose: 'SIGNUP' | 'RESET_PASSWORD' = 'SIGNUP') =>
    verifyOtp({ repo: repo as any, secret: SECRET, identifier: id, purpose, code });

  beforeEach(() => {
    clock = new TestClock();
    repo = new MemoryOtpRepository(clock);
    provider = new CapturingProvider();
  });

  it('generates 6-digit codes', () => {
    for (let i = 0; i < 50; i++) assert.match(generateOtpCode(), /^[1-9]\d{5}$/);
  });

  it('hash is bound to purpose and identifier', async () => {
    const a = await hashOtpCode(SECRET, id, 'SIGNUP', '123456');
    assert.notEqual(a, await hashOtpCode(SECRET, id, 'RESET_PASSWORD', '123456'));
    assert.notEqual(a, await hashOtpCode(SECRET, 'x@y.z', 'SIGNUP', '123456'));
    assert.equal(a, await hashOtpCode(SECRET, id, 'SIGNUP', '123456'));
  });

  it('uses a short 5-minute validity window', () => {
    assert.equal(OTP_TTL_SECONDS, 300);
  });

  it('issues and verifies a correct code', async () => {
    const res = await issue();
    assert.deepEqual(res, {
      ok: true,
      expiresInSeconds: OTP_TTL_SECONDS,
      resendInSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    });
    assert.equal(provider.sent[0]!.purpose, 'SIGNUP');
    const v = await check(provider.last());
    assert.equal(v.status, 'VALID');
  });

  it('a correct code still verifies right up to expiry (and within grace)', async () => {
    await issue();
    clock.advance(OTP_TTL_SECONDS - 1);
    assert.equal((await check(provider.last())).status, 'VALID');
    clock.advance(OTP_GRACE_SECONDS);
    assert.equal((await check(provider.last())).status, 'VALID');
  });

  it('reports EXPIRED only after expiry plus grace', async () => {
    await issue();
    clock.advance(OTP_TTL_SECONDS + OTP_GRACE_SECONDS + 1);
    assert.equal((await check(provider.last())).status, 'EXPIRED');
  });

  it('resending never invalidates the earlier code that is still valid', async () => {
    await issue();
    const first = provider.last();
    clock.advance(OTP_RESEND_COOLDOWN_SECONDS + 1);
    await issue();
    const second = provider.last();
    assert.equal((await check(first)).status, 'VALID');
    assert.equal((await check(second)).status, 'VALID');
  });

  it('enforces resend cooldown', async () => {
    await issue();
    clock.advance(10);
    const res = await issue();
    assert.equal(res.ok, false);
    assert.equal(!res.ok && res.code, 'OTP_COOLDOWN');
    assert.equal(!res.ok && res.code === 'OTP_COOLDOWN' && res.retryAfterSeconds, 20);
  });

  it('wrong codes return attempts left and lock after max attempts', async () => {
    await issue();
    const good = provider.last();
    const wrong = good === '111111' ? '222222' : '111111';
    for (let i = 1; i < OTP_MAX_ATTEMPTS; i++) {
      const r = await check(wrong);
      assert.deepEqual(r, { status: 'INVALID', attemptsLeft: OTP_MAX_ATTEMPTS - i });
    }
    assert.equal((await check(wrong)).status, 'TOO_MANY_ATTEMPTS');
    assert.equal((await check(good)).status, 'TOO_MANY_ATTEMPTS');
  });

  it('a code for one purpose does not verify another purpose', async () => {
    await issue('SIGNUP');
    assert.equal((await check(provider.last(), 'RESET_PASSWORD')).status, 'NOT_REQUESTED');
  });

  it('returns NOT_REQUESTED when no code exists, and after consumption', async () => {
    assert.equal((await check('123456')).status, 'NOT_REQUESTED');
    await issue();
    const v = await check(provider.last());
    assert.equal(v.status, 'VALID');
    await repo.consume((v as { otpId: string }).otpId);
    assert.equal((await check(provider.last())).status, 'NOT_REQUESTED');
  });

  it('drops the code and allows immediate retry when delivery fails', async () => {
    provider.fail = true;
    const res = await issue();
    assert.equal(!res.ok && res.code, 'OTP_SEND_FAILED');
    provider.fail = false;
    assert.equal((await issue()).ok, true);
  });
});

describe('Verification token & auth config', () => {
  it('round-trips claims for the expected purpose only', async () => {
    const token = await signVerificationToken(
      { identifier: 'a@b.co', purpose: 'SIGNUP', otpId: 'otp-1' },
      SECRET
    );
    assert.deepEqual(await readVerificationToken(token, SECRET, 'SIGNUP'), {
      identifier: 'a@b.co',
      purpose: 'SIGNUP',
      otpId: 'otp-1',
    });
    assert.equal(await readVerificationToken(token, SECRET, 'RESET_PASSWORD'), null);
    assert.equal(
      await readVerificationToken(token, 'other-secret-xxxxxxxxxxxxxxxxxxxxxx', 'SIGNUP'),
      null
    );
    assert.equal(await readVerificationToken(`${token}x`, SECRET, 'SIGNUP'), null);
  });

  it('getAuthChannel reads AUTH_OTP_CHANNEL case-insensitively with WHATSAPP default', () => {
    assert.equal(getAuthChannel({ AUTH_OTP_CHANNEL: 'email' }), 'EMAIL');
    assert.equal(getAuthChannel({ AUTH_OTP_CHANNEL: 'WHATSAPP' }), 'WHATSAPP');
    assert.equal(getAuthChannel({}), 'WHATSAPP');
  });

  it('getJwtSecret prefers the configured secret', () => {
    assert.equal(getJwtSecret({ JWT_SECRET: 'abc' }), 'abc');
    assert.ok(getJwtSecret({}).length >= 32);
  });
});

describe('OTP provider messages', () => {
  const realFetch = globalThis.fetch;
  let captured: any = null;
  beforeEach(() => {
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      captured = JSON.parse(init.body as string);
      return new Response('{}', { status: 201 });
    }) as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('describes purpose for message copy', () => {
    assert.match(describeOtpPurpose('RESET_PASSWORD'), /reset your/);
    assert.match(describeOtpPurpose('SIGNUP'), /verify your/);
  });

  it('Brevo email uses a reset-specific subject and expiry minutes', async () => {
    const p = new BrevoEmailOtpProvider('key');
    const res = await p.sendOtp('a@b.co', '123456', {
      purpose: 'RESET_PASSWORD',
      expiresInMinutes: 5,
    });
    assert.equal(res.success, true);
    assert.match(captured.subject, /Reset your Tally Lake password: 123456/);
    assert.match(captured.htmlContent, /expires in 5 minutes/);
  });
});
