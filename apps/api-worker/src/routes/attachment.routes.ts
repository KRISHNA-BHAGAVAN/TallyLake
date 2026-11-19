import { Hono } from 'hono';
import { Env, HonoVariables } from '../types';
import { authMiddleware } from '../middleware/auth';
import { validateAttachmentBinary, generateAttachmentKey } from '../services/storage/file-storage';
import {
  ATTACHMENT_MAX_FILE_SIZE_BYTES,
  ALLOWED_ATTACHMENT_MIME_TYPES,
  ATTACHMENT_MAX_COUNT_PER_ENTITY,
} from '@tally-lake/contracts';

export const attachmentRoutes = new Hono<{ Bindings: Env; Variables: HonoVariables }>();

// All attachment endpoints require authentication
attachmentRoutes.use('*', authMiddleware);

/**
 * POST /api/attachments/upload
 * Securely uploads a bill/receipt attachment to Cloudflare R2 (or configured FileStorage)
 * and records its metadata in PostgreSQL.
 */
attachmentRoutes.post('/upload', async (c) => {
  const user = c.get('auth');
  if (!user || !user.businessId) {
    return c.json({ error: 'Unauthorized: Business context required.' }, 401);
  }

  const businessId = user.businessId;

  try {
    const formData = await c.req.formData();
    const file = formData.get('file');
    const entityType = (formData.get('entityType') as string) || 'LEDGER_ENTRY';
    const entityId = formData.get('entityId') as string;
    const clientAttachmentId = formData.get('attachmentId') as string | null;

    if (!file || !(file instanceof File)) {
      return c.json({ error: 'Bad Request: "file" is required in form-data.' }, 400);
    }

    if (!entityId) {
      return c.json({ error: 'Bad Request: "entityId" is required.' }, 400);
    }

    if (!['LEDGER_ENTRY', 'EXPENSE', 'PAYMENT'].includes(entityType)) {
      return c.json({ error: 'Bad Request: Invalid "entityType".' }, 400);
    }

    // Check existing attachments count for this entity to enforce max 4 limit
    const existing = await c.get('repos').attachments.listByEntity(entityId, businessId);
    if (existing.length >= ATTACHMENT_MAX_COUNT_PER_ENTITY) {
      return c.json(
        {
          error: `Forbidden: Maximum ${ATTACHMENT_MAX_COUNT_PER_ENTITY} attachments reached for this entry.`,
        },
        400
      );
    }

    // Verify file size limit (10MB)
    if (file.size > ATTACHMENT_MAX_FILE_SIZE_BYTES) {
      return c.json(
        { error: 'Payload Too Large: File size exceeds the maximum limit of 10 MB.' },
        413
      );
    }

    // Read binary data and verify magic bytes
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const validation = validateAttachmentBinary(bytes);

    if (!validation.valid || !validation.detectedMimeType) {
      return c.json(
        {
          error: validation.error || 'Invalid file: only JPEG and PDF files are permitted.',
        },
        415
      );
    }

    const attachmentId = clientAttachmentId || crypto.randomUUID();
    const fileKey = generateAttachmentKey(businessId, attachmentId, validation.detectedMimeType);

    // Upload to FileStorage (Cloudflare R2)
    const storage = c.get('storage');
    await storage.put(fileKey, bytes, {
      contentType: validation.detectedMimeType,
      metadata: {
        businessId,
        entityId,
        originalName: encodeURIComponent(file.name.slice(0, 100)),
        uploadedByUserId: user.userId || '',
      },
    });

    // Record in database
    const record = await c.get('repos').attachments.create({
      id: attachmentId,
      businessId,
      entityType,
      entityId,
      fileKey,
      fileName: file.name.slice(0, 255),
      contentType: validation.detectedMimeType,
      fileSizeBytes: bytes.byteLength,
      uploadedByUserId: user.userId || null,
    });

    return c.json({ attachment: record }, 201);
  } catch (err: any) {
    console.error('[Attachment Upload Error]:', err);
    return c.json({ error: 'Failed to upload attachment', details: err?.message }, 500);
  }
});

/**
 * GET /api/attachments/entity/:entityId
 * Lists all attachments for a transaction/entry belonging to user's business.
 */
attachmentRoutes.get('/entity/:entityId', async (c) => {
  const user = c.get('auth');
  if (!user || !user.businessId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const entityId = c.req.param('entityId');
  const items = await c.get('repos').attachments.listByEntity(entityId, user.businessId);
  return c.json({ attachments: items });
});

/**
 * GET /api/attachments/:id/download
 * Downloads a stored attachment with authenticated access and business boundary check.
 */
attachmentRoutes.get('/:id/download', async (c) => {
  const user = c.get('auth');
  if (!user || !user.businessId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const id = c.req.param('id');
  const attachment = await c.get('repos').attachments.findById(id, user.businessId);

  if (!attachment) {
    return c.json({ error: 'Attachment not found.' }, 404);
  }

  const storage = c.get('storage');
  const object = await storage.get(attachment.fileKey);

  if (!object) {
    return c.json({ error: 'File content not found in storage.' }, 404);
  }

  const headers = new Headers();
  headers.set('Content-Type', attachment.contentType);
  headers.set('Content-Length', String(attachment.fileSizeBytes));
  headers.set(
    'Content-Disposition',
    `inline; filename="${encodeURIComponent(attachment.fileName)}"`
  );
  // Short-lived private caching for financial document security
  headers.set('Cache-Control', 'private, no-transform, max-age=900');

  return new Response(object.data as any, {
    status: 200,
    headers,
  });
});

/**
 * DELETE /api/attachments/:id
 * Removes an attachment from cloud storage and database.
 */
attachmentRoutes.delete('/:id', async (c) => {
  const user = c.get('auth');
  if (!user || !user.businessId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const id = c.req.param('id');
  const attachment = await c.get('repos').attachments.findById(id, user.businessId);

  if (!attachment) {
    return c.json({ error: 'Attachment not found.' }, 404);
  }

  // Delete from cloud storage first
  const storage = c.get('storage');
  try {
    await storage.delete(attachment.fileKey);
  } catch (err) {
    console.warn(
      `[Attachment Delete] Failed to delete fileKey ${attachment.fileKey} from storage:`,
      err
    );
  }

  // Delete metadata from database
  await c.get('repos').attachments.delete(id, user.businessId);

  return c.json({ success: true, deletedId: id });
});
