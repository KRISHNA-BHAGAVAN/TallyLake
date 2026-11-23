import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { authRoutes } from '../../apps/api-worker/src/routes/auth.routes';
import { LOGIN_MAX_ATTEMPTS } from '../../apps/api-worker/src/routes/auth-flow.routes';
import { createMemoryRepos } from '../adapters/auth-memory-repos';
import { createAuthApi, AuthApiError } from '../../apps/mobile/src/auth/auth-api';
import {
  validateIdentifier,
  validatePhone,
  validateOptionalEmail,
  validateName,
  validatePassword,
  validatePasswordConfirm,
  passwordStrength,
  formatCountdown,
  maskIdentifier,
  deviceLabel,
  identifierLabel,
  parseChannel,
} from '../../apps/mobile/src/auth/auth-validation';

const DEVICE = { deviceId: '11111111-1111-4111-8111-111111111111', deviceName: 'Android Device' };

function buildApp(channel: 'EMAIL' | 'WHATSAPP') {
  const repos = createMemoryRepos();
  const app = new Hono<any>();
  app.use('*', async (c, next) => {
    c.set('repos', repos as any);
    await next();
  });
  app.route('/api/auth', authRoutes);
  const env =
    channel === 'EMAIL'
      ? {
          AUTH_OTP_CHANNEL: 'EMAIL',
          BREVO_API_KEY: 'k',
          JWT_SECRET: 'integration-secret-0123456789abcdef',
        }
      : {
          AUTH_OTP_CHANNEL: 'WHATSAPP',
          META_WHATSAPP_PHONE_NUMBER_ID: '1',
          META_WHATSAPP_ACCESS_TOKEN: 't',
          JWT_SECRET: 'integration-secret-0123456789abcdef',
        };
  const post = async (path: string, body: unknown) => {
    const res = await app.request(
      `/api/auth${path}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      env
    );
    return { status: res.status, body: (await res.json()) as any };
  };
  const get = async (path: string, headers: Record<string, string> = {}) => {
    const res = await app.request(`/api/auth${path}`, { headers }, env);
    return { status: res.status, body: (await res.json()) as any };
  };
  return { app, repos, post, get };
}

/** Captures OTPs sent through the Brevo / WhatsApp providers by stubbing global fetch. */
function captureOtps() {
  const codes: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    const text: string = body.subject ?? body.text?.body ?? '';
    codes.push(text.match(/\d{6}/)![0]);
    return new Response('{}', { status: 200 });
  }) as typeof fetch;
  return { codes, last: () => codes[codes.length - 1]!, restore: () => (globalThis.fetch = real) };
}

describe('Auth routes integration (EMAIL channel)', () => {
  let ctx: ReturnType<typeof buildApp>;
  let otp: ReturnType<typeof captureOtps>;
  const email = 'Owner@Shop.com';

  beforeEach(() => {
    ctx = buildApp('EMAIL');
    otp = captureOtps();
  });
  afterEach(() => otp.restore());

  async function verifiedToken(purpose: 'SIGNUP' | 'RESET_PASSWORD', identifier = email) {
    const req = await ctx.post('/otp/request', { identifier, purpose });
    assert.equal(req.status, 200, JSON.stringify(req.body));
    const ver = await ctx.post('/otp/verify', { identifier, purpose, otp: otp.last() });
    assert.equal(ver.status, 200, JSON.stringify(ver.body));
    return ver.body.verificationToken as string;
  }

  async function signup(overrides: Record<string, unknown> = {}) {
    const verificationToken = await verifiedToken('SIGNUP');
    return ctx.post('/signup', {
      verificationToken,
      name: 'Ravi Kumar',
      phone: '+91 98765 43210',
      password: 'secret123',
      businessName: 'Ravi Stores',
      ...DEVICE,
      ...overrides,
    });
  }

  it('GET /config exposes channel and OTP timings', async () => {
    const res = await ctx.get('/config');
    assert.deepEqual(res.body, { channel: 'EMAIL', otpTtlSeconds: 300, otpResendSeconds: 30 });
  });

  it('full signup: email OTP, details, business book and session', async () => {
    const res = await signup();
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.ok(res.body.token);
    assert.equal(res.body.user.email, 'owner@shop.com');
    assert.equal(res.body.user.phone, '9876543210');
    assert.equal(res.body.user.name, 'Ravi Kumar');
    assert.equal(res.body.user.role, 'OWNER');
    assert.equal(res.body.user.passwordHash, undefined, 'never leaks password hash');
    assert.equal(res.body.business.name, 'Ravi Stores');
    assert.equal(res.body.businesses.length, 1);
  });

  it('defaults the business book name when none given', async () => {
    const res = await signup({ businessName: undefined });
    assert.equal(res.body.business.name, 'My Business Book');
  });

  it('rejects signup without a valid mobile number', async () => {
    const res = await signup({ phone: '123' });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /10-digit mobile/);
  });

  it('rejects invalid email identifiers and phone in EMAIL mode', async () => {
    const res = await ctx.post('/otp/request', { identifier: '9876543210', purpose: 'SIGNUP' });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'INVALID_IDENTIFIER');
  });

  it('blocks signup OTP for an existing account', async () => {
    await signup();
    const res = await ctx.post('/otp/request', { identifier: email, purpose: 'SIGNUP' });
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'ACCOUNT_EXISTS');
  });

  it('verification token is single-use', async () => {
    const verificationToken = await verifiedToken('SIGNUP');
    const body = {
      verificationToken,
      name: 'Ravi',
      phone: '9876543210',
      password: 'secret123',
      ...DEVICE,
    };
    assert.equal((await ctx.post('/signup', body)).status, 201);
    const again = await ctx.post('/signup', body);
    assert.equal(again.status, 409);
  });

  it('rejects a mobile number already used by another account', async () => {
    await signup();
    ctx.repos.clock.advance(60);
    const verificationToken = await verifiedToken('SIGNUP', 'second@shop.com');
    const res = await ctx.post('/signup', {
      verificationToken,
      name: 'Other',
      phone: '9876543210',
      password: 'secret123',
      ...DEVICE,
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'PHONE_IN_USE');
  });

  it('wrong OTP says incorrect with attempts left, correct OTP then succeeds', async () => {
    await ctx.post('/otp/request', { identifier: email, purpose: 'SIGNUP' });
    const wrong = otp.last() === '111111' ? '222222' : '111111';
    const bad = await ctx.post('/otp/verify', { identifier: email, purpose: 'SIGNUP', otp: wrong });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.code, 'OTP_INVALID');
    assert.equal(bad.body.attemptsLeft, 4);
    const good = await ctx.post('/otp/verify', {
      identifier: email,
      purpose: 'SIGNUP',
      otp: otp.last(),
    });
    assert.equal(good.status, 200);
  });

  it('first code still works after a resend', async () => {
    await ctx.post('/otp/request', { identifier: email, purpose: 'SIGNUP' });
    const first = otp.last();
    const cooldown = await ctx.post('/otp/request', { identifier: email, purpose: 'SIGNUP' });
    assert.equal(cooldown.status, 429);
    assert.equal(cooldown.body.code, 'OTP_COOLDOWN');
    ctx.repos.clock.advance(31);
    await ctx.post('/otp/request', { identifier: email, purpose: 'SIGNUP' });
    const res = await ctx.post('/otp/verify', { identifier: email, purpose: 'SIGNUP', otp: first });
    assert.equal(res.status, 200);
  });

  it('login with correct password returns a session; /me hides the password hash', async () => {
    await signup();
    const res = await ctx.post('/login', {
      identifier: 'OWNER@shop.com',
      password: 'secret123',
      ...DEVICE,
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const me = await ctx.get('/me', { Authorization: `Bearer ${res.body.token}` });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, 'owner@shop.com');
    assert.equal(me.body.user.passwordHash, undefined);
  });

  it('login with unknown account suggests signup', async () => {
    const res = await ctx.post('/login', {
      identifier: 'nobody@shop.com',
      password: 'secret123',
      ...DEVICE,
    });
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 'ACCOUNT_NOT_FOUND');
  });

  it('wrong password counts attempts then locks the account', async () => {
    await signup();
    for (let i = 1; i < LOGIN_MAX_ATTEMPTS; i++) {
      const r = await ctx.post('/login', { identifier: email, password: 'wrongpass1', ...DEVICE });
      assert.equal(r.status, 401);
      assert.equal(r.body.code, 'INVALID_CREDENTIALS');
    }
    const locked = await ctx.post('/login', {
      identifier: email,
      password: 'wrongpass1',
      ...DEVICE,
    });
    assert.equal(locked.status, 429);
    assert.equal(locked.body.code, 'ACCOUNT_LOCKED');
    const stillLocked = await ctx.post('/login', {
      identifier: email,
      password: 'secret123',
      ...DEVICE,
    });
    assert.equal(stillLocked.status, 429);
    ctx.repos.clock.advance(15 * 60 + 1);
    const ok = await ctx.post('/login', { identifier: email, password: 'secret123', ...DEVICE });
    assert.equal(ok.status, 200);
  });

  it('forgot password: OTP, new password, then sign in with it (and unlocks)', async () => {
    await signup();
    for (let i = 0; i < LOGIN_MAX_ATTEMPTS; i++) {
      await ctx.post('/login', { identifier: email, password: 'wrongpass1', ...DEVICE });
    }
    const verificationToken = await verifiedToken('RESET_PASSWORD');
    const reset = await ctx.post('/password/reset', { verificationToken, password: 'newpass456' });
    assert.equal(reset.status, 200);
    assert.equal(reset.body.identifier, 'owner@shop.com');
    const reuse = await ctx.post('/password/reset', { verificationToken, password: 'another789' });
    assert.equal(reuse.status, 409);
    assert.equal(reuse.body.code, 'VERIFICATION_USED');
    const old = await ctx.post('/login', { identifier: email, password: 'secret123', ...DEVICE });
    assert.equal(old.status, 401);
    const ok = await ctx.post('/login', { identifier: email, password: 'newpass456', ...DEVICE });
    assert.equal(ok.status, 200);
  });

  it('forgot password for unknown account returns ACCOUNT_NOT_FOUND', async () => {
    const res = await ctx.post('/otp/request', {
      identifier: 'ghost@shop.com',
      purpose: 'RESET_PASSWORD',
    });
    assert.equal(res.status, 404);
    assert.equal(res.body.code, 'ACCOUNT_NOT_FOUND');
  });

  it('a reset-password token cannot complete signup', async () => {
    await signup();
    ctx.repos.clock.advance(60);
    await ctx.post('/otp/request', { identifier: email, purpose: 'RESET_PASSWORD' });
    const resetToken = await (async () => {
      const v = await ctx.post('/otp/verify', {
        identifier: email,
        purpose: 'RESET_PASSWORD',
        otp: otp.last(),
      });
      return v.body.verificationToken;
    })();
    const res2 = await ctx.post('/signup', {
      verificationToken: resetToken,
      name: 'X Y',
      phone: '9876500000',
      password: 'secret123',
      ...DEVICE,
    });
    assert.equal(res2.status, 401);
    assert.equal(res2.body.code, 'VERIFICATION_INVALID');
  });

  it('legacy OTP-only account (no password) must set one via forgot password', async () => {
    await ctx.repos.users.createUser({
      id: crypto.randomUUID(),
      phone: 'legacy@shop.com',
      email: 'legacy@shop.com',
    });
    const login = await ctx.post('/login', {
      identifier: 'legacy@shop.com',
      password: 'secret123',
      ...DEVICE,
    });
    assert.equal(login.status, 403);
    assert.equal(login.body.code, 'PASSWORD_NOT_SET');
    const verificationToken = await verifiedToken('RESET_PASSWORD', 'legacy@shop.com');
    assert.equal(
      (await ctx.post('/password/reset', { verificationToken, password: 'legacy1234' })).status,
      200
    );
    const ok = await ctx.post('/login', {
      identifier: 'legacy@shop.com',
      password: 'legacy1234',
      ...DEVICE,
    });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(
      ok.body.business.name,
      'My Business Book',
      'creates a book if legacy user had none'
    );
  });
});

describe('Auth routes integration (WHATSAPP channel)', () => {
  it('signup with mobile identifier and optional email, then login by phone', async () => {
    const ctx = buildApp('WHATSAPP');
    const otp = captureOtps();
    try {
      const req = await ctx.post('/otp/request', { identifier: '98765 43210', purpose: 'SIGNUP' });
      assert.equal(req.status, 200);
      assert.equal(req.body.identifier, '9876543210');
      const ver = await ctx.post('/otp/verify', {
        identifier: '9876543210',
        purpose: 'SIGNUP',
        otp: otp.last(),
      });
      const res = await ctx.post('/signup', {
        verificationToken: ver.body.verificationToken,
        name: 'Ravi',
        email: 'ravi@shop.com',
        password: 'secret123',
        ...DEVICE,
      });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.equal(res.body.user.phone, '9876543210');
      assert.equal(res.body.user.email, 'ravi@shop.com');
      const login = await ctx.post('/login', {
        identifier: '+919876543210',
        password: 'secret123',
        ...DEVICE,
      });
      assert.equal(login.status, 200);
      const emailLogin = await ctx.post('/login', {
        identifier: 'ravi@shop.com',
        password: 'secret123',
        ...DEVICE,
      });
      assert.equal(emailLogin.status, 400, 'WHATSAPP mode asks for phone only');
    } finally {
      otp.restore();
    }
  });
});

describe('Mobile auth API client', () => {
  const fakeFetch = (status: number, body: unknown) => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const impl = async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(body), { status });
    };
    return { impl, calls };
  };

  it('posts JSON to the right endpoint and returns data', async () => {
    const f = fakeFetch(200, { identifier: 'a@b.co', expiresInSeconds: 300, resendInSeconds: 30 });
    const api = createAuthApi('https://api.test', f.impl);
    const res = await api.requestOtp('a@b.co', 'SIGNUP');
    assert.equal(res.expiresInSeconds, 300);
    assert.equal(f.calls[0]!.url, 'https://api.test/api/auth/otp/request');
    assert.deepEqual(JSON.parse(f.calls[0]!.init!.body as string), {
      identifier: 'a@b.co',
      purpose: 'SIGNUP',
    });
  });

  it('throws AuthApiError with server code, message and retryAfter', async () => {
    const f = fakeFetch(429, {
      error: 'Please wait 12s',
      code: 'OTP_COOLDOWN',
      retryAfterSeconds: 12,
    });
    const api = createAuthApi('https://api.test', f.impl);
    await assert.rejects(api.requestOtp('a@b.co', 'SIGNUP'), (err: unknown) => {
      assert.ok(err instanceof AuthApiError);
      assert.equal(err.code, 'OTP_COOLDOWN');
      assert.equal(err.retryAfterSeconds, 12);
      assert.equal(err.message, 'Please wait 12s');
      return true;
    });
  });

  it('maps network failure to a friendly message', async () => {
    const api = createAuthApi('https://api.test', async () => {
      throw new TypeError('Network request failed');
    });
    await assert.rejects(
      api.login('a@b.co', 'x', DEVICE.deviceId, 'd'),
      /Unable to reach the server/
    );
  });

  it('calls every auth endpoint with the correct path', async () => {
    const f = fakeFetch(200, {});
    const api = createAuthApi('https://api.test', f.impl);
    await api.getConfig();
    await api.verifyOtp('a@b.co', 'RESET_PASSWORD', '123456');
    await api.signup({ verificationToken: 't', name: 'n', password: 'p', ...DEVICE });
    await api.login('a@b.co', 'p', DEVICE.deviceId, 'd');
    await api.resetPassword('t', 'p');
    assert.deepEqual(
      f.calls.map((c) => c.url.replace('https://api.test/api/auth', '')),
      ['/config', '/otp/verify', '/signup', '/login', '/password/reset']
    );
  });
});

describe('Mobile auth validation helpers', () => {
  it('validates identifiers per channel', () => {
    assert.deepEqual(validateIdentifier('EMAIL', 'A@B.co'), { value: 'a@b.co', error: null });
    assert.match(validateIdentifier('EMAIL', 'abc').error!, /email/);
    assert.equal(validateIdentifier('WHATSAPP', '98765 43210').value, '9876543210');
    assert.match(validateIdentifier('WHATSAPP', '123').error!, /10-digit/);
  });

  it('validates phone, optional email, name, password and confirmation', () => {
    assert.equal(validatePhone('9876543210'), null);
    assert.ok(validatePhone('98765'));
    assert.equal(validateOptionalEmail(''), null);
    assert.ok(validateOptionalEmail('bad'));
    assert.equal(validateName('Ravi'), null);
    assert.ok(validateName(' R '));
    assert.equal(validatePassword('secret123'), null);
    assert.ok(validatePassword('short'));
    assert.equal(validatePasswordConfirm('secret123', 'secret123'), null);
    assert.match(validatePasswordConfirm('secret123', 'secret124')!, /do not match/);
    assert.match(validatePasswordConfirm('secret123', '')!, /Re-enter/);
  });

  it('scores password strength', () => {
    assert.equal(passwordStrength(''), 0);
    assert.equal(passwordStrength('abcdefgh'), 1);
    assert.equal(passwordStrength('secret123'), 2);
    assert.equal(passwordStrength('secret123!'), 3);
  });

  it('formats countdowns and masks identifiers', () => {
    assert.equal(formatCountdown(300), '5:00');
    assert.equal(formatCountdown(65), '1:05');
    assert.equal(formatCountdown(-3), '0:00');
    assert.equal(maskIdentifier('EMAIL', 'krishna@gmail.com'), 'kr*****@gmail.com');
    assert.equal(maskIdentifier('WHATSAPP', '9876543210'), '+91 ******3210');
  });

  it('labels devices, identifiers and parses channels', () => {
    assert.equal(deviceLabel('android'), 'Android Device');
    assert.equal(deviceLabel('ios'), 'iOS Device');
    assert.equal(identifierLabel('EMAIL'), 'email address');
    assert.equal(parseChannel('EMAIL'), 'EMAIL');
    assert.equal(parseChannel('SMS'), null);
  });
});
