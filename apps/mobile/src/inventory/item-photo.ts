import * as FileSystem from 'expo-file-system';
import { pickSquarePhoto, type LogoPickResult } from '../business/book-logo';

const ITEM_PHOTO_DIR = `${FileSystem.documentDirectory ?? ''}item-photos/`;

/** Picks a square, compressed item photo and copies it into app storage. */
export function pickItemPhoto(
  itemKey: string,
  source: 'camera' | 'library'
): Promise<LogoPickResult> {
  return pickSquarePhoto(ITEM_PHOTO_DIR, itemKey, source);
}

/** Deletes a photo file this app created (picked or downloaded). */
export async function deleteItemPhotoFile(uri: string | null | undefined): Promise<void> {
  if (!uri || !FileSystem.documentDirectory || !uri.startsWith(FileSystem.documentDirectory))
    return;
  await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
}
