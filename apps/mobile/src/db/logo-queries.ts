import type { SQLiteDatabase } from 'expo-sqlite';
import { getLocalDb } from './sqlite';

export interface LogoState {
  id: string;
  logoUri: string | null;
  logoKey: string | null;
  logoLocalKey: string | null;
  logoStatus: 'PENDING_UPLOAD' | 'PENDING_DELETE' | 'SYNCED' | null;
}

async function db(dbOrNull?: SQLiteDatabase) {
  return dbOrNull || (await getLocalDb());
}

export async function getLogoState(
  id: string,
  dbOrNull?: SQLiteDatabase
): Promise<LogoState | null> {
  const row = await (
    await db(dbOrNull)
  ).getFirstAsync<any>(
    'SELECT id, logo_uri, logo_key, logo_local_key, logo_status FROM businesses WHERE id = ?',
    [id]
  );
  if (!row) return null;
  return {
    id: row.id,
    logoUri: row.logo_uri ?? null,
    logoKey: row.logo_key ?? null,
    logoLocalKey: row.logo_local_key ?? null,
    logoStatus: row.logo_status ?? null,
  };
}

/** Stores the cloud logo key from the books list, unless a local change is waiting to upload. */
export async function applyRemoteLogoKey(
  id: string,
  logoKey: string | null | undefined,
  dbOrNull?: SQLiteDatabase
): Promise<void> {
  if (logoKey === undefined) return;
  const d = await db(dbOrNull);
  await d.runAsync(
    `UPDATE businesses SET logo_key = ? WHERE id = ?
       AND COALESCE(logo_status, 'SYNCED') NOT IN ('PENDING_UPLOAD', 'PENDING_DELETE')`,
    [logoKey, id]
  );
  if (!logoKey) {
    // Removed on another device: forget the downloaded copy.
    await d.runAsync(
      `UPDATE businesses SET logo_uri = NULL, logo_local_key = NULL, logo_status = NULL
       WHERE id = ? AND logo_local_key IS NOT NULL AND COALESCE(logo_status, 'SYNCED') = 'SYNCED'`,
      [id]
    );
  }
}

export async function markLogoUploaded(
  id: string,
  key: string,
  uri: string,
  dbOrNull?: SQLiteDatabase
) {
  await (
    await db(dbOrNull)
  ).runAsync(
    `UPDATE businesses SET logo_key = ?, logo_local_key = ?, logo_status = 'SYNCED'
     WHERE id = ? AND logo_uri = ?`,
    [key, key, id, uri]
  );
}

export async function markLogoDeleted(id: string, dbOrNull?: SQLiteDatabase) {
  await (
    await db(dbOrNull)
  ).runAsync(
    `UPDATE businesses SET logo_key = NULL, logo_local_key = NULL, logo_status = NULL
     WHERE id = ? AND logo_uri IS NULL`,
    [id]
  );
}

export async function markLogoDownloaded(
  id: string,
  key: string,
  uri: string,
  dbOrNull?: SQLiteDatabase
) {
  await (
    await db(dbOrNull)
  ).runAsync(
    `UPDATE businesses SET logo_uri = ?, logo_local_key = ?, logo_status = 'SYNCED'
     WHERE id = ? AND logo_key = ?`,
    [uri, key, id, key]
  );
}

/** True when the cloud has a logo this device has not downloaded yet. */
export function needsLogoDownload(state: LogoState): boolean {
  if (!state.logoKey) return false;
  if (state.logoStatus === 'PENDING_UPLOAD' || state.logoStatus === 'PENDING_DELETE') return false;
  return !state.logoUri || state.logoLocalKey !== state.logoKey;
}
