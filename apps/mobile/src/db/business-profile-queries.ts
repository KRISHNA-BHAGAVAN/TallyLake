import * as SQLite from 'expo-sqlite';
import { formatBusinessAddress } from '@tally-lake/contracts';
import { getLocalDb } from './sqlite';

/** Book profile as stored locally (one row per business book). */
export interface BusinessProfile {
  id: string;
  name: string;
  ownerName: string;
  phone: string;
  address: string;
  addressBuilding: string | null;
  addressArea: string | null;
  pincode: string | null;
  businessCategory: string | null;
  businessType: string | null;
  gstin: string | null;
  bankAccountHolder: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  bankName: string | null;
  /** Local-only file URI of the book photo/logo. */
  logoUri: string | null;
  /** True while local edits have not been pushed to the cloud. */
  isDirty: boolean;
  updatedAt: string;
}

/** Fields that sync to the cloud (camelCase API name -> SQLite column). */
export const PROFILE_COLUMNS = {
  name: 'name',
  ownerName: 'owner_name',
  address: 'address',
  addressBuilding: 'address_building',
  addressArea: 'address_area',
  pincode: 'pincode',
  businessCategory: 'business_category',
  businessType: 'business_type',
  gstin: 'gstin',
  bankAccountHolder: 'bank_account_holder',
  bankAccountNumber: 'bank_account_number',
  bankIfsc: 'bank_ifsc',
  bankName: 'bank_name',
} as const;

export type SyncedProfileField = keyof typeof PROFILE_COLUMNS;
export type BusinessProfilePatch = Partial<Record<SyncedProfileField, string | null>>;

const ADDRESS_FIELDS: SyncedProfileField[] = ['addressBuilding', 'addressArea', 'pincode'];

type Row = Record<string, any>;

function rowToProfile(r: Row): BusinessProfile {
  return {
    id: r.id,
    name: r.name,
    ownerName: r.owner_name ?? '',
    phone: r.phone ?? '',
    address: r.address ?? '',
    addressBuilding: r.address_building ?? null,
    addressArea: r.address_area ?? null,
    pincode: r.pincode ?? null,
    businessCategory: r.business_category ?? null,
    businessType: r.business_type ?? null,
    gstin: r.gstin ?? null,
    bankAccountHolder: r.bank_account_holder ?? null,
    bankAccountNumber: r.bank_account_number ?? null,
    bankIfsc: r.bank_ifsc ?? null,
    bankName: r.bank_name ?? null,
    logoUri: r.logo_uri ?? null,
    isDirty: Number(r.profile_dirty ?? 0) === 1,
    updatedAt: r.updated_at,
  };
}

export async function getBusinessProfile(
  id: string,
  dbOrNull?: SQLite.SQLiteDatabase
): Promise<BusinessProfile | null> {
  const db = dbOrNull || (await getLocalDb());
  const row = await db.getFirstAsync<Row>('SELECT * FROM businesses WHERE id = ?', [id]);
  return row ? rowToProfile(row) : null;
}

/** Only the known profile keys, with empty strings stored as null. */
export function pickProfilePatch(source: Record<string, unknown>): BusinessProfilePatch {
  const patch: BusinessProfilePatch = {};
  for (const key of Object.keys(PROFILE_COLUMNS) as SyncedProfileField[]) {
    if (!(key in source)) continue;
    const value = source[key];
    if (value === null || value === undefined) patch[key] = null;
    else if (typeof value === 'string')
      patch[key] = value.trim() === '' && key !== 'address' ? null : value;
  }
  return patch;
}

async function writeColumns(
  db: SQLite.SQLiteDatabase,
  id: string,
  patch: BusinessProfilePatch,
  extraSet: string,
  where = ''
): Promise<void> {
  const keys = Object.keys(patch) as SyncedProfileField[];
  const sets = keys.map((k) => `${PROFILE_COLUMNS[k]} = ?`);
  sets.push(extraSet);
  await db.runAsync(`UPDATE businesses SET ${sets.join(', ')} WHERE id = ?${where}`, [
    ...keys.map((k) => (k === 'address' ? (patch[k] ?? '') : (patch[k] ?? null))),
    id,
  ]);
}

/**
 * Saves a local edit and marks the book dirty so a cloud refresh never overwrites it.
 * Address parts also refresh the single-line `address`.
 */
export async function updateBusinessProfileLocal(
  id: string,
  patch: BusinessProfilePatch,
  dbOrNull?: SQLite.SQLiteDatabase
): Promise<BusinessProfile> {
  const db = dbOrNull || (await getLocalDb());
  const current = await getBusinessProfile(id, db);
  if (!current) throw new Error('Business book not found');

  const clean = pickProfilePatch(patch);
  // name / owner_name are NOT NULL: never clear them
  if (!clean.name) delete clean.name;
  if (!clean.ownerName) delete clean.ownerName;
  if (ADDRESS_FIELDS.some((k) => k in clean)) {
    clean.address = formatBusinessAddress({ ...current, ...clean });
  }
  await writeColumns(
    db,
    id,
    clean,
    `profile_dirty = 1, updated_at = '${new Date().toISOString()}'`
  );
  return (await getBusinessProfile(id, db))!;
}

/** Applies profile fields from a cloud business object, unless local edits are pending. */
export async function applyRemoteBusinessProfile(
  remote: Record<string, unknown>,
  dbOrNull?: SQLite.SQLiteDatabase
): Promise<void> {
  if (typeof remote.id !== 'string') return;
  const patch = pickProfilePatch(remote);
  delete patch.name;
  delete patch.ownerName;
  if (Object.keys(patch).length === 0) return;
  const db = dbOrNull || (await getLocalDb());
  await writeColumns(
    db,
    remote.id,
    patch,
    'profile_dirty = profile_dirty',
    ' AND COALESCE(profile_dirty, 0) = 0'
  );
}

/** After a successful push: store what the cloud returned and clear the dirty flag. */
export async function markBusinessProfileSynced(
  remote: Record<string, unknown>,
  dbOrNull?: SQLite.SQLiteDatabase
): Promise<void> {
  if (typeof remote.id !== 'string') return;
  const db = dbOrNull || (await getLocalDb());
  await writeColumns(db, remote.id, pickProfilePatch(remote), 'profile_dirty = 0');
}

export async function setBusinessLogo(
  id: string,
  logoUri: string | null,
  dbOrNull?: SQLite.SQLiteDatabase
): Promise<void> {
  const db = dbOrNull || (await getLocalDb());
  // Upload / cloud delete happens on the next sync (see sync/image-sync.ts).
  await db.runAsync(
    `UPDATE businesses SET logo_uri = ?, logo_local_key = NULL,
       logo_status = CASE WHEN ? IS NOT NULL THEN 'PENDING_UPLOAD'
                          WHEN logo_key IS NOT NULL THEN 'PENDING_DELETE' ELSE NULL END
     WHERE id = ?`,
    [logoUri, logoUri, id]
  );
}

/** The synced fields of a profile, as sent in PATCH /api/business. */
export function toCloudPatch(profile: BusinessProfile): BusinessProfilePatch {
  const out: BusinessProfilePatch = {};
  for (const key of Object.keys(PROFILE_COLUMNS) as SyncedProfileField[]) {
    if (key === 'address') continue; // derived on the server
    const value = profile[key] as string | null;
    if ((key === 'name' || key === 'ownerName') && !value) continue;
    out[key] = value;
  }
  return out;
}
