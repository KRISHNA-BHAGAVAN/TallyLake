import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateAttachmentBinary,
  generateAttachmentKey,
  MemoryFileStorage,
} from '../../apps/api-worker/src/services/storage/file-storage';
import { evaluateExpression } from '../../apps/mobile/src/components/CalculatorKeypad';
import {
  ATTACHMENT_MAX_FILE_SIZE_BYTES,
  ATTACHMENT_MAX_COUNT_PER_ENTITY,
  ALLOWED_ATTACHMENT_MIME_TYPES,
  AttachmentSchema,
  CreateAttachmentInputSchema,
} from '../../packages/contracts/src/attachment';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import { initDatabase, resetDbInstance } from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalAttachment,
  getLocalAttachmentsForEntity,
  getPendingAttachments,
  updateAttachmentStatus,
  deleteLocalAttachment,
  LocalAttachment,
} from '../../apps/mobile/src/db/local-queries';

const TEST_BUSINESS_ID = '00000000-0000-0000-0000-000000000001';
const TEST_ENTRY_ID = '11111111-1111-1111-1111-111111111111';

describe('Cloudflare R2 Object Storage & Offline Attachments Suite', () => {
  describe('1. File Type & Binary Magic Bytes Verification', () => {
    it('accepts valid JPEG binary signature (0xFF, 0xD8, 0xFF)', () => {
      const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
      const result = validateAttachmentBinary(validJpeg);
      assert.strictEqual(result.valid, true);
      assert.strictEqual(result.detectedMimeType, 'image/jpeg');
      assert.strictEqual(result.error, undefined);
    });

    it('accepts valid PDF binary signature (%PDF-)', () => {
      const validPdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x25]);
      const result = validateAttachmentBinary(validPdf);
      assert.strictEqual(result.valid, true);
      assert.strictEqual(result.detectedMimeType, 'application/pdf');
      assert.strictEqual(result.error, undefined);
    });

    it('rejects text files pretending to be JPEG (extension spoofing)', () => {
      const fakeJpeg = new TextEncoder().encode('Hello, I am actually a text file');
      const result = validateAttachmentBinary(fakeJpeg);
      assert.strictEqual(result.valid, false);
      assert.strictEqual(result.detectedMimeType, null);
      assert.match(result.error || '', /Invalid file signature/);
    });

    it('rejects HTML files pretending to be PDF', () => {
      const fakePdf = new TextEncoder().encode('<html><body>Fake bill</body></html>');
      const result = validateAttachmentBinary(fakePdf);
      assert.strictEqual(result.valid, false);
      assert.strictEqual(result.detectedMimeType, null);
      assert.match(result.error || '', /Invalid file signature/);
    });

    it('rejects executable binary files (MZ header)', () => {
      const exeHeader = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
      const result = validateAttachmentBinary(exeHeader);
      assert.strictEqual(result.valid, false);
      assert.strictEqual(result.detectedMimeType, null);
    });

    it('rejects empty binary files (0 bytes)', () => {
      const empty = new Uint8Array([]);
      const result = validateAttachmentBinary(empty);
      assert.strictEqual(result.valid, false);
      assert.match(result.error || '', /empty/i);
    });

    it('rejects files exceeding the 10 MB size limit', () => {
      // 10 MB + 1 byte
      const oversized = new Uint8Array(ATTACHMENT_MAX_FILE_SIZE_BYTES + 1);
      oversized[0] = 0xff;
      oversized[1] = 0xd8;
      oversized[2] = 0xff;
      const result = validateAttachmentBinary(oversized);
      assert.strictEqual(result.valid, false);
      assert.match(result.error || '', /exceeds the 10 MB limit/);
    });
  });

  describe('2. Multi-Tenant Key Isolation & FileStorage Abstraction', () => {
    it('generates secure multi-tenant object keys partitioned by businessId', () => {
      const businessId = '00000000-0000-0000-0000-000000000001';
      const attachmentId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

      const jpegKey = generateAttachmentKey(businessId, attachmentId, 'image/jpeg');
      assert.strictEqual(
        jpegKey,
        '00000000-0000-0000-0000-000000000001/attachments/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg'
      );

      const pdfKey = generateAttachmentKey(businessId, attachmentId, 'application/pdf');
      assert.strictEqual(
        pdfKey,
        '00000000-0000-0000-0000-000000000001/attachments/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.pdf'
      );
    });

    it('stores, retrieves and deletes objects seamlessly via FileStorage interface', async () => {
      const storage = new MemoryFileStorage();
      const testKey = 'test-biz/attachments/test-doc.pdf';
      const payload = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x35]);

      // 1. Put
      const putResult = await storage.put(testKey, payload, {
        contentType: 'application/pdf',
        metadata: { businessId: 'test-biz', originalName: 'invoice.pdf' },
      });
      assert.strictEqual(putResult.key, testKey);
      assert.strictEqual(putResult.size, 8);
      assert.strictEqual(putResult.contentType, 'application/pdf');

      // 2. Get
      const getResult = await storage.get(testKey);
      assert.ok(getResult);
      assert.strictEqual(getResult.contentType, 'application/pdf');
      assert.strictEqual(getResult.size, 8);
      assert.strictEqual(getResult.metadata?.originalName, 'invoice.pdf');

      // 3. Delete
      await storage.delete(testKey);
      const afterDelete = await storage.get(testKey);
      assert.strictEqual(afterDelete, null);
    });
  });

  describe('3. Local SQLite Offline Attachments Store & Sync Resilience', () => {
    let db: any;
    const businessId = '00000000-0000-0000-0000-000000000001';
    const entityId = '11111111-1111-1111-1111-111111111111';
    const entryId = entityId;

    beforeEach(async () => {
      resetDbInstance();
      db = resetTestDb();
      await initDatabase(db as any);
    });

    it('records local attachment with pending_upload status immediately offline', async () => {
      const attachment: LocalAttachment = {
        id: '22222222-2222-2222-2222-222222222222',
        businessId,
        entityType: 'LEDGER_ENTRY',
        entityId,
        localFilePath: '/data/user/0/com.tallylake.app/files/attachments/bill_1.jpg',
        fileKey: `${businessId}/attachments/22222222-2222-2222-2222-222222222222.jpg`,
        fileName: 'bill_receipt.jpg',
        contentType: 'image/jpeg',
        fileSizeBytes: 245000,
        status: 'pending_upload',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await saveLocalAttachment(db, attachment);

      const items = await getLocalAttachmentsForEntity(db, entryId);
      assert.strictEqual(items.length, 1);
      assert.strictEqual(items[0]?.id, attachment.id);
      assert.strictEqual(items[0]?.status, 'pending_upload');
      assert.strictEqual(items[0]?.fileSizeBytes, 245000);
    });

    it('retrieves pending attachments for background sync queue', async () => {
      const att1: LocalAttachment = {
        id: 'att-1',
        businessId,
        entityType: 'LEDGER_ENTRY',
        entityId,
        localFilePath: '/path/1.jpg',
        fileKey: `${businessId}/attachments/att-1.jpg`,
        fileName: '1.jpg',
        contentType: 'image/jpeg',
        fileSizeBytes: 1000,
        status: 'pending_upload',
        createdAt: '2026-11-18T10:00:00Z',
        updatedAt: '2026-11-18T10:00:00Z',
      };

      const att2: LocalAttachment = {
        id: 'att-2',
        businessId,
        entityType: 'LEDGER_ENTRY',
        entityId,
        localFilePath: '/path/2.pdf',
        fileKey: `${businessId}/attachments/att-2.pdf`,
        fileName: '2.pdf',
        contentType: 'application/pdf',
        fileSizeBytes: 2000,
        status: 'pending_upload',
        createdAt: '2026-11-18T10:05:00Z',
        updatedAt: '2026-11-18T10:05:00Z',
      };

      await saveLocalAttachment(db, att1);
      await saveLocalAttachment(db, att2);

      const pending = await getPendingAttachments(db, businessId);
      assert.strictEqual(pending.length, 2);
    });

    it('updates status to synced upon successful cloud upload', async () => {
      const att: LocalAttachment = {
        id: 'att-sync-test',
        businessId,
        entityType: 'LEDGER_ENTRY',
        entityId,
        localFilePath: '/path/test.jpg',
        fileKey: `${businessId}/attachments/test.jpg`,
        fileName: 'test.jpg',
        contentType: 'image/jpeg',
        fileSizeBytes: 5000,
        status: 'pending_upload',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await saveLocalAttachment(db, att);
      await updateAttachmentStatus(db, att.id, 'synced', null);

      const items = await getLocalAttachmentsForEntity(db, entryId);
      assert.strictEqual(items[0]?.status, 'synced');
      assert.strictEqual(items[0]?.uploadError, null);

      // Synced items should not appear in pending list
      const pending = await getPendingAttachments(db, businessId);
      assert.strictEqual(pending.length, 0);
    });

    it('marks status as failed upon network error while preserving local file for retry', async () => {
      const att: LocalAttachment = {
        id: 'att-fail-test',
        businessId,
        entityType: 'LEDGER_ENTRY',
        entityId,
        localFilePath: '/path/test.jpg',
        fileKey: `${businessId}/attachments/test.jpg`,
        fileName: 'test.jpg',
        contentType: 'image/jpeg',
        fileSizeBytes: 5000,
        status: 'pending_upload',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await saveLocalAttachment(db, att);
      await updateAttachmentStatus(db, att.id, 'failed', 'Network timeout to R2');

      const items = await getLocalAttachmentsForEntity(db, entryId);
      assert.strictEqual(items[0]?.status, 'failed');
      assert.strictEqual(items[0]?.uploadError, 'Network timeout to R2');
      assert.strictEqual(items[0]?.localFilePath, '/path/test.jpg');

      // Failed items must remain in pending queue to be retried!
      const pending = await getPendingAttachments(db, businessId);
      assert.strictEqual(pending.length, 1);
      assert.strictEqual(pending[0]?.id, 'att-fail-test');
    });

    it('deletes local attachment record cleanly', async () => {
      const att: LocalAttachment = {
        id: 'att-delete-test',
        businessId,
        entityType: 'LEDGER_ENTRY',
        entityId,
        localFilePath: '/path/test.jpg',
        fileKey: `${businessId}/attachments/test.jpg`,
        fileName: 'test.jpg',
        contentType: 'image/jpeg',
        fileSizeBytes: 5000,
        status: 'pending_upload',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await saveLocalAttachment(db, att);
      await deleteLocalAttachment(db, att.id);

      const items = await getLocalAttachmentsForEntity(db, entryId);
      assert.strictEqual(items.length, 0);
    });
  });

  describe('4. Calculator Keypad Arithmetic Expression Evaluator', () => {
    it('evaluates single number input', () => {
      const { result, displayFormula } = evaluateExpression('500');
      assert.strictEqual(result, 500);
      assert.strictEqual(displayFormula, '500 = 500');
    });

    it('evaluates addition (100 + 50)', () => {
      const { result, displayFormula } = evaluateExpression('100+50');
      assert.strictEqual(result, 150);
      assert.strictEqual(displayFormula, '100 + 50 = 150');
    });

    it('evaluates multiplication (100 * 2)', () => {
      const { result, displayFormula } = evaluateExpression('100*2');
      assert.strictEqual(result, 200);
      assert.strictEqual(displayFormula, '100 × 2 = 200');
    });

    it('evaluates multi-step expressions (100 * 2 + 50 - 25)', () => {
      const { result, displayFormula } = evaluateExpression('100*2+50-25');
      assert.strictEqual(result, 225);
      assert.strictEqual(displayFormula, '100 × 2 + 50 - 25 = 225');
    });

    it('evaluates division and percentage', () => {
      const divResult = evaluateExpression('1000/4');
      assert.strictEqual(divResult.result, 250);

      const pctResult = evaluateExpression('500%10');
      assert.strictEqual(pctResult.result, 50);
    });

    it('handles division by zero safely without crashing', () => {
      const { result } = evaluateExpression('100/0');
      assert.strictEqual(result, 100); // Does not divide
    });

    it('handles empty or trailing operators gracefully', () => {
      assert.strictEqual(evaluateExpression('').result, null);
      assert.strictEqual(evaluateExpression('   ').result, null);
      const trailing = evaluateExpression('100+');
      assert.strictEqual(trailing.result, 100);
    });
  });

  describe('5. Attachment Contracts & Zod Schemas', () => {
    it('validates proper Attachment payload', () => {
      const valid = {
        id: '11111111-1111-1111-1111-111111111111',
        businessId: '22222222-2222-2222-2222-222222222222',
        entityType: 'LEDGER_ENTRY',
        entityId: '33333333-3333-3333-3333-333333333333',
        fileKey: 'biz/attachments/doc.pdf',
        fileName: 'receipt.pdf',
        contentType: 'application/pdf',
        fileSizeBytes: 1048576,
        uploadedByUserId: '44444444-4444-4444-4444-444444444444',
        createdAt: '2026-11-18T10:00:00Z',
        updatedAt: '2026-11-18T10:00:00Z',
      };
      assert.doesNotThrow(() => AttachmentSchema.parse(valid));
    });

    it('rejects unallowed MIME types in CreateAttachmentInputSchema', () => {
      const invalid = {
        businessId: '22222222-2222-2222-2222-222222222222',
        entityType: 'LEDGER_ENTRY',
        entityId: '33333333-3333-3333-3333-333333333333',
        fileName: 'bad.exe',
        contentType: 'application/x-msdownload',
        fileSizeBytes: 1000,
      };
      assert.throws(() => CreateAttachmentInputSchema.parse(invalid));
    });

    it('enforces constant upper limit of 4 attachments per entity', () => {
      assert.strictEqual(ATTACHMENT_MAX_COUNT_PER_ENTITY, 4);
      assert.strictEqual(ATTACHMENT_MAX_FILE_SIZE_BYTES, 10 * 1024 * 1024);
    });
  });
});
