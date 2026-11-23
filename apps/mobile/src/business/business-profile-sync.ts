import {
  getBusinessProfile,
  markBusinessProfileSynced,
  toCloudPatch,
} from '../db/business-profile-queries';

export const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://tally-lake-api.krishkarri35.workers.dev';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type PushResult = 'SYNCED' | 'NOTHING_TO_SYNC' | 'OFFLINE' | 'REJECTED';

/**
 * Pushes pending local edits of a book profile to the cloud (PATCH /api/business).
 * The session token is scoped to one business, so only the active book can be pushed.
 * - 2xx: store the cloud copy and clear the dirty flag.
 * - 4xx: the edit can never succeed (e.g. not the owner): keep local data, clear the flag.
 * - network error / 5xx: stay dirty and retry later.
 */
export async function pushBusinessProfile(params: {
  businessId: string;
  token: string | null;
  tokenBusinessId?: string | null;
  apiUrl?: string;
  fetchImpl?: FetchLike;
}): Promise<PushResult> {
  const {
    businessId,
    token,
    tokenBusinessId,
    apiUrl = DEFAULT_API_URL,
    fetchImpl = fetch,
  } = params;
  const profile = await getBusinessProfile(businessId);
  if (!profile?.isDirty) return 'NOTHING_TO_SYNC';
  if (!token || (tokenBusinessId && tokenBusinessId !== businessId)) return 'OFFLINE';

  let res: Response;
  try {
    res = await fetchImpl(`${apiUrl}/api/business`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(toCloudPatch(profile)),
    });
  } catch {
    return 'OFFLINE';
  }

  if (res.ok) {
    const data = (await res.json().catch(() => ({}))) as { business?: Record<string, unknown> };
    await markBusinessProfileSynced(data.business ?? { ...toCloudPatch(profile), id: businessId });
    return 'SYNCED';
  }
  if (res.status >= 400 && res.status < 500) {
    await markBusinessProfileSynced({ id: businessId });
    return 'REJECTED';
  }
  return 'OFFLINE';
}

/** Best-effort update of the signed-in user's display name (PATCH /api/auth/me). */
export async function pushUserName(params: {
  name: string;
  token: string | null;
  apiUrl?: string;
  fetchImpl?: FetchLike;
}): Promise<boolean> {
  const { name, token, apiUrl = DEFAULT_API_URL, fetchImpl = fetch } = params;
  if (!token) return false;
  try {
    const res = await fetchImpl(`${apiUrl}/api/auth/me`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Reads the businessId claim from a session JWT without verifying it (routing only). */
export function getTokenBusinessId(token: string | null): string | null {
  if (!token) return null;
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const b64 = part
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(part.length / 4) * 4, '=');
    const payload = JSON.parse(atob(b64)) as { businessId?: unknown };
    return typeof payload.businessId === 'string' ? payload.businessId : null;
  } catch {
    return null;
  }
}
