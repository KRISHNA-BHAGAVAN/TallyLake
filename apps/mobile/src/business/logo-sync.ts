import { applyRemoteLogoKey } from '../db/logo-queries';
import { syncBookLogo, type ImageSyncDeps } from '../sync/image-sync';

function nativeDeps(): ImageSyncDeps | null {
  try {
    return require('../sync/image-files').nativeImageDeps as ImageSyncDeps;
  } catch {
    return null;
  }
}

/**
 * After the books list is pulled: remember each book's cloud logo key, upload the active
 * book's pending logo and download logos changed on other devices.
 */
export async function syncLogosForBooks(
  apiUrl: string,
  token: string,
  books: Array<{ id: string; logoKey?: string | null }>,
  activeBookId: string | null,
  deps: ImageSyncDeps | null = nativeDeps()
): Promise<void> {
  for (const book of books) {
    if (typeof book.id !== 'string') continue;
    await applyRemoteLogoKey(book.id, book.logoKey);
  }
  if (!deps) return;
  for (const book of books) {
    await syncBookLogo(apiUrl, token, book.id, book.id === activeBookId, deps).catch(() => null);
  }
}
