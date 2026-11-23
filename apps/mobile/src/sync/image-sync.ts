/**
 * Uploads locally picked item photos / book logos to the cloud (R2 via the API) and downloads
 * photos added on other devices. File-system and form helpers are injected so this is testable.
 */
import {
  getItemsNeedingPhotoDownload,
  getItemsWithPendingPhoto,
  markItemPhotoDeleted,
  markItemPhotoDownloaded,
  markItemPhotoUploaded,
} from '../db/inventory-remote';
import {
  getLogoState,
  markLogoDeleted,
  markLogoDownloaded,
  markLogoUploaded,
  needsLogoDownload,
} from '../db/logo-queries';

export interface ImageSyncDeps {
  fetchImpl?: typeof fetch;
  /** Builds the multipart body for a local file uri. */
  makeForm: (fileUri: string) => FormData;
  /** Downloads url -> local file. Returns the saved uri, or null on failure. */
  download: (url: string, name: string, headers: Record<string, string>) => Promise<string | null>;
}

export type UploadResult =
  { status: 'OK'; key: string } | { status: 'NOT_FOUND' | 'REJECTED' | 'FAILED' };

export async function uploadImage(
  url: string,
  token: string,
  fileUri: string,
  deps: ImageSyncDeps
): Promise<UploadResult> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: deps.makeForm(fileUri),
    });
    if (res.status === 404) return { status: 'NOT_FOUND' };
    if (res.status === 413 || res.status === 415 || res.status === 400)
      return { status: 'REJECTED' };
    if (!res.ok) return { status: 'FAILED' };
    const body = (await res.json()) as { photoKey?: string; logoKey?: string };
    const key = body.photoKey ?? body.logoKey;
    return key ? { status: 'OK', key } : { status: 'FAILED' };
  } catch {
    return { status: 'FAILED' };
  }
}

async function deleteRemote(url: string, token: string, deps: ImageSyncDeps): Promise<boolean> {
  try {
    const res = await (deps.fetchImpl ?? fetch)(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

export interface ImageSyncSummary {
  uploaded: number;
  deleted: number;
  downloaded: number;
  failed: number;
}

/** Pushes pending item photo changes, then pulls photos added elsewhere. */
export async function syncItemPhotos(
  apiUrl: string,
  token: string,
  businessId: string,
  deps: ImageSyncDeps
): Promise<ImageSyncSummary> {
  const summary: ImageSyncSummary = { uploaded: 0, deleted: 0, downloaded: 0, failed: 0 };
  const auth = { Authorization: `Bearer ${token}` };

  for (const item of await getItemsWithPendingPhoto(businessId)) {
    const base = `${apiUrl}/api/inventory/${item.id}/photo`;
    if (item.photoStatus === 'PENDING_UPLOAD' && item.photoUri) {
      const result = await uploadImage(base, token, item.photoUri, deps);
      if (result.status === 'OK') {
        await markItemPhotoUploaded(item.id, result.key, item.photoUri);
        summary.uploaded++;
      } else summary.failed++; // NOT_FOUND: item not pushed yet, retried next sync
    } else if (item.photoStatus === 'PENDING_DELETE') {
      if (await deleteRemote(base, token, deps)) {
        await markItemPhotoDeleted(item.id);
        summary.deleted++;
      } else summary.failed++;
    }
  }

  for (const item of await getItemsNeedingPhotoDownload(businessId)) {
    const key = item.photoKey!;
    const name = `item-${item.id}-${key.split('/').pop()}`;
    const uri = await deps.download(`${apiUrl}/api/inventory/${item.id}/photo`, name, auth);
    if (uri) {
      await markItemPhotoDownloaded(item.id, key, uri);
      summary.downloaded++;
    } else summary.failed++;
  }
  return summary;
}

/**
 * Syncs a book's logo. Uploads/deletes only for the active book (the API acts on the token's
 * book); downloads work for any book the user belongs to.
 */
export async function syncBookLogo(
  apiUrl: string,
  token: string,
  businessId: string,
  isActiveBook: boolean,
  deps: ImageSyncDeps
): Promise<'UPLOADED' | 'DELETED' | 'DOWNLOADED' | 'NOTHING' | 'FAILED'> {
  const state = await getLogoState(businessId);
  if (!state) return 'NOTHING';
  const base = `${apiUrl}/api/business/logo`;

  if (isActiveBook && state.logoStatus === 'PENDING_UPLOAD' && state.logoUri) {
    const result = await uploadImage(base, token, state.logoUri, deps);
    if (result.status !== 'OK') return 'FAILED';
    await markLogoUploaded(businessId, result.key, state.logoUri);
    return 'UPLOADED';
  }
  if (isActiveBook && state.logoStatus === 'PENDING_DELETE') {
    if (!(await deleteRemote(base, token, deps))) return 'FAILED';
    await markLogoDeleted(businessId);
    return 'DELETED';
  }
  if (needsLogoDownload(state)) {
    const name = `logo-${businessId}-${state.logoKey!.split('/').pop()}`;
    const uri = await deps.download(`${base}?businessId=${businessId}`, name, {
      Authorization: `Bearer ${token}`,
    });
    if (!uri) return 'FAILED';
    await markLogoDownloaded(businessId, state.logoKey!, uri);
    return 'DOWNLOADED';
  }
  return 'NOTHING';
}
