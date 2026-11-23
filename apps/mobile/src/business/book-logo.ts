import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type * as ImagePickerType from 'expo-image-picker';

const LOGO_DIR = `${FileSystem.documentDirectory ?? ''}book-logos/`;

function getImagePicker(): typeof ImagePickerType | null {
  if (Platform.OS === 'web') return null;
  try {
    if (!requireOptionalNativeModule('ExponentImagePicker')) return null;
    return require('expo-image-picker');
  } catch {
    return null;
  }
}

export type LogoPickResult =
  | { status: 'PICKED'; uri: string }
  | { status: 'CANCELLED' }
  | { status: 'DENIED' }
  | { status: 'UNAVAILABLE' };

/** Destination file for a book's logo; a new name each time so image caches refresh. */
export function logoFilePath(businessId: string, now = Date.now()): string {
  return `${LOGO_DIR}${businessId}-${now}.jpg`;
}

/** Pick a square photo from camera or gallery and copy it into app storage. */
export async function pickBookLogo(
  businessId: string,
  source: 'camera' | 'library'
): Promise<LogoPickResult> {
  return pickSquarePhoto(LOGO_DIR, businessId, source);
}

/** Generic square photo picker; the copy is named `<id>-<timestamp>.jpg` inside `dir`. */
export async function pickSquarePhoto(
  dir: string,
  id: string,
  source: 'camera' | 'library'
): Promise<LogoPickResult> {
  const picker = getImagePicker();
  if (!picker) return { status: 'UNAVAILABLE' };

  const permission =
    source === 'camera'
      ? await picker.requestCameraPermissionsAsync()
      : await picker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return { status: 'DENIED' };

  const options = {
    mediaTypes: ['images'] as ImagePickerType.MediaType[],
    allowsEditing: true,
    aspect: [1, 1] as [number, number],
    quality: 0.6,
  };
  const result =
    source === 'camera'
      ? await picker.launchCameraAsync(options)
      : await picker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset?.uri) return { status: 'CANCELLED' };

  if (!FileSystem.documentDirectory) return { status: 'PICKED', uri: asset.uri };
  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const dest = `${dir}${id}-${Date.now()}.jpg`;
    await FileSystem.copyAsync({ from: asset.uri, to: dest });
    return { status: 'PICKED', uri: dest };
  } catch {
    return { status: 'PICKED', uri: asset.uri };
  }
}

/** Deletes a previously stored logo file (ignores files outside app storage). */
export async function deleteBookLogoFile(uri: string | null | undefined): Promise<void> {
  if (!uri || !uri.startsWith(LOGO_DIR)) return;
  await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
}
