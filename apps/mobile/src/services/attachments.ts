import { Platform, Alert } from 'react-native';
import * as FileSystem from 'expo-file-system';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type * as ImagePickerType from 'expo-image-picker';
import type * as DocumentPickerType from 'expo-document-picker';
import { generateUUID } from '../utils/uuid';
import {
  ATTACHMENT_MAX_FILE_SIZE_BYTES,
  ATTACHMENT_MAX_COUNT_PER_ENTITY,
  ALLOWED_ATTACHMENT_EXTENSIONS,
} from '@tally-lake/contracts';
import { LocalAttachment } from '../db/local-queries';

function getImagePicker(): typeof ImagePickerType | null {
  if (Platform.OS === 'web') return null;
  try {
    const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
    if (!isNode) {
      const native = requireOptionalNativeModule('ExponentImagePicker');
      if (!native) return null;
    }
    return require('expo-image-picker');
  } catch {
    return null;
  }
}

function getDocumentPicker(): typeof DocumentPickerType | null {
  if (Platform.OS === 'web') return null;
  try {
    const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
    if (!isNode) {
      const native = requireOptionalNativeModule('ExpoDocumentPicker');
      if (!native) return null;
    }
    return require('expo-document-picker');
  } catch {
    return null;
  }
}

export interface PickedAttachmentResult {
  id: string;
  localFilePath: string;
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
}

const ATTACHMENT_DIR = `${FileSystem.documentDirectory ?? ''}attachments/`;

/**
 * Ensures the persistent attachments directory exists on device storage.
 */
async function ensureAttachmentDirectory(): Promise<string> {
  if (Platform.OS === 'web' || !FileSystem.documentDirectory) {
    return '';
  }

  const dirInfo = await FileSystem.getInfoAsync(ATTACHMENT_DIR);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(ATTACHMENT_DIR, { intermediates: true });
  }
  return ATTACHMENT_DIR;
}

/**
 * Picks an image from photo library.
 * Copies it into persistent app document directory.
 */
export async function pickPhotoAttachment(): Promise<PickedAttachmentResult | null> {
  try {
    const ImagePicker = getImagePicker();
    if (!ImagePicker) {
      Alert.alert(
        'Development Build Notice',
        'Camera/Gallery attachment requires a new APK build with expo-image-picker. The rest of your bookkeeping works completely offline!'
      );
      return null;
    }

    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Required', 'Photo library permission is required to attach bills.');
      return null;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.85,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    const asset = result.assets[0];
    if (!asset || !asset.uri) return null;

    const attachmentId = generateUUID();
    const originalName = asset.fileName || `bill_${Date.now()}.jpg`;
    const ext = originalName.toLowerCase().endsWith('.png') ? '.jpg' : '.jpg';
    const targetDir = await ensureAttachmentDirectory();
    const destinationPath = `${targetDir}${attachmentId}${ext}`;

    let fileSize = asset.fileSize || 0;
    if (Platform.OS !== 'web' && targetDir) {
      await FileSystem.copyAsync({ from: asset.uri, to: destinationPath });
      const fileInfo = await FileSystem.getInfoAsync(destinationPath);
      if (fileInfo.exists && 'size' in fileInfo) {
        fileSize = fileInfo.size;
      }
    }

    if (fileSize > ATTACHMENT_MAX_FILE_SIZE_BYTES) {
      alert('File size exceeds the 10 MB limit.');
      if (Platform.OS !== 'web' && targetDir) {
        await FileSystem.deleteAsync(destinationPath, { idempotent: true });
      }
      return null;
    }

    return {
      id: attachmentId,
      localFilePath: destinationPath || asset.uri,
      fileName: originalName,
      contentType: 'image/jpeg',
      fileSizeBytes: fileSize || 1024,
    };
  } catch (err) {
    console.warn('[AttachmentService] Failed to pick photo:', err);
    return null;
  }
}

/**
 * Takes a photo with camera.
 */
export async function takePhotoAttachment(): Promise<PickedAttachmentResult | null> {
  try {
    const ImagePicker = getImagePicker();
    if (!ImagePicker) {
      Alert.alert(
        'Development Build Notice',
        'Camera/Gallery attachment requires a new APK build with expo-image-picker. The rest of your bookkeeping works completely offline!'
      );
      return null;
    }

    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        'Permission Required',
        'Camera permission is required to capture photos of bills.'
      );
      return null;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.85,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    const asset = result.assets[0];
    if (!asset || !asset.uri) return null;

    const attachmentId = generateUUID();
    const originalName = `camera_${Date.now()}.jpg`;
    const targetDir = await ensureAttachmentDirectory();
    const destinationPath = `${targetDir}${attachmentId}.jpg`;

    let fileSize = asset.fileSize || 0;
    if (Platform.OS !== 'web' && targetDir) {
      await FileSystem.copyAsync({ from: asset.uri, to: destinationPath });
      const fileInfo = await FileSystem.getInfoAsync(destinationPath);
      if (fileInfo.exists && 'size' in fileInfo) {
        fileSize = fileInfo.size;
      }
    }

    if (fileSize > ATTACHMENT_MAX_FILE_SIZE_BYTES) {
      alert('File size exceeds the 10 MB limit.');
      if (Platform.OS !== 'web' && targetDir) {
        await FileSystem.deleteAsync(destinationPath, { idempotent: true });
      }
      return null;
    }

    return {
      id: attachmentId,
      localFilePath: destinationPath || asset.uri,
      fileName: originalName,
      contentType: 'image/jpeg',
      fileSizeBytes: fileSize || 1024,
    };
  } catch (err) {
    console.warn('[AttachmentService] Failed to capture photo:', err);
    return null;
  }
}

/**
 * Picks a PDF document using expo-document-picker.
 */
export async function pickPdfAttachment(): Promise<PickedAttachmentResult | null> {
  try {
    const DocumentPicker = getDocumentPicker();
    if (!DocumentPicker) {
      Alert.alert(
        'Development Build Notice',
        'PDF document attachment requires a new APK build with expo-document-picker. The rest of your bookkeeping works completely offline!'
      );
      return null;
    }

    const result = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    const asset = result.assets[0];
    if (!asset || !asset.uri) return null;

    const attachmentId = generateUUID();
    const originalName = asset.name || `document_${Date.now()}.pdf`;
    const targetDir = await ensureAttachmentDirectory();
    const destinationPath = `${targetDir}${attachmentId}.pdf`;

    let fileSize = asset.size || 0;
    if (Platform.OS !== 'web' && targetDir) {
      await FileSystem.copyAsync({ from: asset.uri, to: destinationPath });
      const fileInfo = await FileSystem.getInfoAsync(destinationPath);
      if (fileInfo.exists && 'size' in fileInfo) {
        fileSize = fileInfo.size;
      }
    }

    if (fileSize > ATTACHMENT_MAX_FILE_SIZE_BYTES) {
      alert('File size exceeds the 10 MB limit.');
      if (Platform.OS !== 'web' && targetDir) {
        await FileSystem.deleteAsync(destinationPath, { idempotent: true });
      }
      return null;
    }

    return {
      id: attachmentId,
      localFilePath: destinationPath || asset.uri,
      fileName: originalName,
      contentType: 'application/pdf',
      fileSizeBytes: fileSize || 1024,
    };
  } catch (err) {
    console.warn('[AttachmentService] Failed to pick document:', err);
    return null;
  }
}

/**
 * Uploads a local attachment to the backend Worker API.
 * Uses FormData and multipart/form-data.
 */
export async function uploadAttachmentToServer(
  attachment: LocalAttachment,
  serverUrl: string,
  token: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const uploadUrl = `${serverUrl}/api/attachments/upload`;

    const formData = new FormData();
    formData.append('file', {
      uri: attachment.localFilePath,
      name: attachment.fileName,
      type: attachment.contentType,
    } as any);
    formData.append('entityType', attachment.entityType);
    formData.append('entityId', attachment.entityId);
    formData.append('attachmentId', attachment.id);

    const response = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const errorText = await response.text();
      return { success: false, error: `Server error ${response.status}: ${errorText}` };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error during upload' };
  }
}
