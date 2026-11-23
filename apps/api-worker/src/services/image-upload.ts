import type { Context } from 'hono';
import { ITEM_PHOTO_MAX_BYTES } from '@tally-lake/contracts';
import type { Env, HonoVariables } from '../types';

type Ctx = Context<{ Bindings: Env; Variables: HonoVariables }>;

export interface ImagePayload {
  bytes: Uint8Array;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: 'jpg' | 'png' | 'webp';
}

/** Detects JPEG / PNG / WebP from magic bytes (never trusts the client's content type). */
export function detectImage(bytes: Uint8Array): Omit<ImagePayload, 'bytes'> | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { contentType: 'image/jpeg', ext: 'jpg' };
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) {
    return { contentType: 'image/png', ext: 'png' };
  }
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    return { contentType: 'image/webp', ext: 'webp' };
  }
  return null;
}

/** Reads the multipart "file" field as a validated image, or returns an error response. */
export async function readImageUpload(c: Ctx): Promise<ImagePayload | Response> {
  if (c.get('storageAvailable') === false) {
    return c.json({ error: 'Photo storage is not configured on the server.' }, 503);
  }
  const form = await c.req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') {
    return c.json({ error: 'Attach an image in the "file" field.' }, 400);
  }
  if (file.size > ITEM_PHOTO_MAX_BYTES) {
    return c.json({ error: 'Photo must be 5 MB or smaller.' }, 413);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength === 0) return c.json({ error: 'Photo is empty.' }, 400);
  const kind = detectImage(bytes);
  if (!kind) return c.json({ error: 'Only JPEG, PNG or WebP photos are allowed.' }, 415);
  return { bytes, ...kind };
}

/** Streams a stored image back with private caching. */
export async function serveImage(c: Ctx, key: string | null | undefined): Promise<Response> {
  if (!key) return c.json({ error: 'No photo.' }, 404);
  const object = await c.get('storage').get(key);
  if (!object) return c.json({ error: 'Photo not found.' }, 404);
  return new Response(object.data as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': object.contentType,
      'Cache-Control': 'private, max-age=86400',
      ETag: `"${key.split('/').pop()}"`,
    },
  });
}

/** Deletes an old object; storage errors are logged, never thrown. */
export async function deleteStoredImage(c: Ctx, key: string | null | undefined): Promise<void> {
  if (!key) return;
  try {
    await c.get('storage').delete(key);
  } catch (err) {
    console.warn('[image] failed to delete', key, err);
  }
}
