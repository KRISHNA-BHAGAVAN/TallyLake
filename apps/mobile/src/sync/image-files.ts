import * as FileSystem from 'expo-file-system';
import type { ImageSyncDeps } from './image-sync';

const SYNCED_DIR = `${FileSystem.documentDirectory ?? ''}synced-images/`;

function mimeFor(uri: string): string {
  const lower = uri.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

/** React Native multipart file part: { uri, name, type }. */
function makeForm(fileUri: string): FormData {
  const form = new FormData();
  const name = fileUri.split('/').pop() || 'photo.jpg';
  form.append('file', { uri: fileUri, name, type: mimeFor(fileUri) } as unknown as Blob);
  return form;
}

async function download(url: string, name: string, headers: Record<string, string>) {
  if (!FileSystem.documentDirectory) return null;
  try {
    await FileSystem.makeDirectoryAsync(SYNCED_DIR, { intermediates: true });
    const dest = `${SYNCED_DIR}${name.replace(/[^A-Za-z0-9._-]/g, '_')}`;
    const res = await FileSystem.downloadAsync(url, dest, { headers });
    if (res.status !== 200) {
      await FileSystem.deleteAsync(dest, { idempotent: true }).catch(() => {});
      return null;
    }
    return res.uri;
  } catch {
    return null;
  }
}

export const nativeImageDeps: ImageSyncDeps = { makeForm, download };
