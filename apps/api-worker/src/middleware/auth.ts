import { MiddlewareHandler } from 'hono';
import { SignJWT, jwtVerify } from 'jose';
import { AuthSessionPayload, AuthSessionPayloadSchema } from '@tally-lake/contracts';
import { Env, HonoVariables } from '../types';
import { getJwtSecret } from '../services/auth-config';

export async function signSessionToken(
  payload: AuthSessionPayload,
  secret: string
): Promise<string> {
  const secretKey = new TextEncoder().encode(secret);
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt(payload.issuedAt)
    .setExpirationTime(payload.expiresAt)
    .sign(secretKey);
}

export const authMiddleware: MiddlewareHandler<{
  Bindings: Env;
  Variables: HonoVariables;
}> = async (c, next) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return c.json({ error: 'Unauthorized: Missing or invalid token' }, 401);
  }

  const token = authHeader.substring(7);
  const secretKey = new TextEncoder().encode(getJwtSecret(c.env));

  try {
    const { payload } = await jwtVerify(token, secretKey);
    const parsed = AuthSessionPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      return c.json({ error: 'Unauthorized: Invalid token payload' }, 401);
    }

    // Verify device is not revoked
    const device = await c.get('repos').users.findDevice(parsed.data.deviceId);
    if (!device || device.isRevoked) {
      return c.json({ error: 'Unauthorized: Device access revoked' }, 401);
    }

    c.set('auth', parsed.data);
    await next();
  } catch {
    return c.json({ error: 'Unauthorized: Token verification failed' }, 401);
  }
};

export const requireOwner: MiddlewareHandler<{ Bindings: Env; Variables: HonoVariables }> = async (
  c,
  next
) => {
  const auth = c.get('auth');
  if (!auth || auth.role !== 'OWNER') {
    return c.json({ error: 'Forbidden: Owner permissions required' }, 403);
  }
  await next();
};
