import {
  ATTACHMENT_MAX_FILE_SIZE_BYTES,
  ALLOWED_ATTACHMENT_MIME_TYPES,
  AllowedAttachmentMimeType,
} from '@tally-lake/contracts';

export interface StoragePutOptions {
  contentType: string;
  metadata?: Record<string, string>;
}

export interface StorageUploadResult {
  key: string;
  size: number;
  contentType: string;
  etag?: string;
}

export interface StorageObject {
  data: ReadableStream | ArrayBuffer;
  contentType: string;
  size: number;
  metadata?: Record<string, string>;
}

/**
 * Application-level FileStorage abstraction interface.
 * Decouples bookkeeping logic from storage backends (Cloudflare R2, AWS S3, local, etc.).
 */
export interface FileStorage {
  put(
    key: string,
    data: ReadableStream | ArrayBuffer | Uint8Array,
    options: StoragePutOptions
  ): Promise<StorageUploadResult>;
  get(key: string): Promise<StorageObject | null>;
  delete(key: string): Promise<void>;
}

/**
 * Cloudflare R2 implementation using R2Bucket Workers API.
 */
export class CloudflareR2Storage implements FileStorage {
  constructor(private bucket: R2Bucket) {}

  async put(
    key: string,
    data: ReadableStream | ArrayBuffer | Uint8Array,
    options: StoragePutOptions
  ): Promise<StorageUploadResult> {
    const object = await this.bucket.put(key, data as any, {
      httpMetadata: {
        contentType: options.contentType,
      },
      customMetadata: options.metadata,
    });

    return {
      key,
      size: object?.size ?? 0,
      contentType: options.contentType,
      etag: object?.etag,
    };
  }

  async get(key: string): Promise<StorageObject | null> {
    const object = await this.bucket.get(key);
    if (!object) return null;

    return {
      data: object.body,
      contentType: object.httpMetadata?.contentType || 'application/octet-stream',
      size: object.size,
      metadata: object.customMetadata,
    };
  }

  async delete(key: string): Promise<void> {
    await this.bucket.delete(key);
  }
}

/**
 * In-memory FileStorage implementation for testing and fallback environments.
 */
export class MemoryFileStorage implements FileStorage {
  private store = new Map<
    string,
    { data: Uint8Array; contentType: string; metadata?: Record<string, string> }
  >();

  async put(
    key: string,
    data: ReadableStream | ArrayBuffer | Uint8Array,
    options: StoragePutOptions
  ): Promise<StorageUploadResult> {
    let bytes: Uint8Array;
    if (data instanceof Uint8Array) {
      bytes = data;
    } else if (data instanceof ArrayBuffer) {
      bytes = new Uint8Array(data);
    } else {
      // ReadableStream
      const reader = (data as ReadableStream).getReader();
      const chunks: Uint8Array[] = [];
      let totalLength = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          totalLength += value.length;
        }
      }
      bytes = new Uint8Array(totalLength);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
    }

    this.store.set(key, {
      data: bytes,
      contentType: options.contentType,
      metadata: options.metadata,
    });
    return {
      key,
      size: bytes.byteLength,
      contentType: options.contentType,
    };
  }

  async get(key: string): Promise<StorageObject | null> {
    const item = this.store.get(key);
    if (!item) return null;
    return {
      data: item.data.buffer as ArrayBuffer,
      contentType: item.contentType,
      size: item.data.byteLength,
      metadata: item.metadata,
    };
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }
}

/**
 * Validates actual binary content (magic bytes) to prevent extension-spoofing attacks.
 * Only allows valid JPEG and PDF files.
 */
export function validateAttachmentBinary(bytes: Uint8Array): {
  valid: boolean;
  detectedMimeType: AllowedAttachmentMimeType | null;
  error?: string;
} {
  if (bytes.length === 0) {
    return { valid: false, detectedMimeType: null, error: 'File is empty.' };
  }

  if (bytes.length > ATTACHMENT_MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      detectedMimeType: null,
      error: `File size exceeds the 10 MB limit (${bytes.length} bytes).`,
    };
  }

  // Check JPEG: starts with 0xFF, 0xD8, 0xFF
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { valid: true, detectedMimeType: 'image/jpeg' };
  }

  // Check PDF: starts with %PDF- (0x25, 0x50, 0x44, 0x46, 0x2D)
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return { valid: true, detectedMimeType: 'application/pdf' };
  }

  return {
    valid: false,
    detectedMimeType: null,
    error: 'Invalid file signature. Only verified JPEG images and PDF documents are allowed.',
  };
}

/**
 * Generates an isolated, unpredictable object key for R2 storage.
 * Enforces multi-tenant business boundary in the storage path.
 */
export function generateAttachmentKey(
  businessId: string,
  attachmentId: string,
  mimeType: AllowedAttachmentMimeType
): string {
  const ext = mimeType === 'application/pdf' ? 'pdf' : 'jpg';
  return `${businessId}/attachments/${attachmentId}.${ext}`;
}
