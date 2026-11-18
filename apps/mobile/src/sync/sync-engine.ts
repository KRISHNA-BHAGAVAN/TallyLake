import NetInfo from '@react-native-community/netinfo';
import * as SecureStore from 'expo-secure-store';
import { getLocalDb, getPendingOutbox, markOutboxSynced } from '../db/sqlite';
import { getPendingAttachments, updateAttachmentStatus } from '../db/local-queries';
import { uploadAttachmentToServer } from '../services/attachments';
import { SyncPushRequest, SyncPullResponse } from '@tally-lake/contracts';

export type SyncState = 'ONLINE_SYNCED' | 'SYNCING' | 'PENDING_SYNC' | 'OFFLINE';

export interface SyncStatus {
  state: SyncState;
  pendingCount: number;
  lastSyncTime: string | null;
  error: string | null;
}

let syncInProgress = false;
const listeners = new Set<(status: SyncStatus) => void>();

let currentStatus: SyncStatus = {
  state: 'ONLINE_SYNCED',
  pendingCount: 0,
  lastSyncTime: null,
  error: null,
};

function updateStatus(updates: Partial<SyncStatus>) {
  currentStatus = { ...currentStatus, ...updates };
  listeners.forEach((l) => l(currentStatus));
}

export function subscribeSyncStatus(listener: (status: SyncStatus) => void) {
  listeners.add(listener);
  listener(currentStatus);
  return () => {
    listeners.delete(listener);
  };
}

export async function getLastSyncTime(): Promise<string | null> {
  return SecureStore.getItemAsync('tally_last_sync_time');
}

export async function getLastSyncCursor(): Promise<number> {
  const cursorStr = await SecureStore.getItemAsync('tally_last_sync_cursor');
  return cursorStr ? parseInt(cursorStr, 10) : 0;
}

export async function triggerSync(
  apiUrl: string,
  token: string,
  deviceId: string,
  businessId?: string
): Promise<boolean> {
  if (syncInProgress) return false;

  const net = await NetInfo.fetch();
  if (!net.isConnected) {
    updateStatus({ state: 'OFFLINE' });
    return false;
  }

  syncInProgress = true;
  updateStatus({ state: 'SYNCING', error: null });

  try {
    const db = await getLocalDb();

    // 1. PUSH local mutations
    const pending = await getPendingOutbox(100);
    updateStatus({ pendingCount: pending.length });

    if (pending.length > 0) {
      const pushBody: SyncPushRequest = {
        deviceId,
        mutations: pending.map((p) => ({
          id: p.id,
          entityType: p.entity_type,
          entityId: p.entity_id,
          operation: p.operation,
          payload: JSON.parse(p.payload),
          clientTimestamp: p.created_at,
          version: 1,
        })),
      };

      const pushRes = await fetch(`${apiUrl}/api/sync/push`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(pushBody),
      });

      if (pushRes.ok) {
        const pushResult = (await pushRes.json()) as { processedMutationIds: string[] };
        await markOutboxSynced(pushResult.processedMutationIds);
      }
    }

    // 2. PULL remote updates from other devices
    const lastCursor = await getLastSyncCursor();
    const pullRes = await fetch(`${apiUrl}/api/sync/pull`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        deviceId,
        sinceCursor: lastCursor,
        limit: 100,
      }),
    });

    if (pullRes.ok) {
      const pullData = (await pullRes.json()) as SyncPullResponse;
      if (pullData.changes.length > 0) {
        // Apply remote changes to local SQLite transactionally
        await db.withTransactionAsync(async () => {
          for (const ch of pullData.changes) {
            const p = ch.payload as any;
            if (ch.entityType === 'CUSTOMER') {
              await db.runAsync(
                `INSERT OR REPLACE INTO customers
                 (id, business_id, name, phone, address, email, notes, parent_customer_id, is_archived, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  ch.entityId,
                  p.businessId,
                  p.name,
                  p.phone,
                  p.address,
                  p.email,
                  p.notes,
                  p.parentCustomerId,
                  p.isArchived ? 1 : 0,
                  p.createdAt,
                  p.updatedAt,
                ]
              );
            } else if (ch.entityType === 'LEDGER_ENTRY') {
              await db.runAsync(
                `INSERT OR REPLACE INTO ledger_entries
                 (id, business_id, customer_id, entry_type, amount_minor, currency, occurred_at, due_date, description, payment_method, reference, attachment_uri, status, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  ch.entityId,
                  p.businessId,
                  p.customerId,
                  p.entryType,
                  p.amountMinor,
                  p.currency,
                  p.occurredAt,
                  p.dueDate,
                  p.description,
                  p.paymentMethod,
                  p.reference,
                  p.attachmentUri,
                  p.status,
                  p.createdAt,
                  p.updatedAt,
                ]
              );
            } else if (ch.entityType === 'PAYMENT') {
              await db.runAsync(
                `INSERT OR REPLACE INTO payments
                 (id, business_id, customer_id, amount_minor, unallocated_amount_minor, payment_date, payment_method, reference, notes, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  ch.entityId,
                  p.businessId,
                  p.customerId,
                  p.amountMinor,
                  p.unallocatedAmountMinor,
                  p.paymentDate,
                  p.paymentMethod,
                  p.reference,
                  p.notes,
                  p.createdAt,
                  p.updatedAt,
                ]
              );
            }
          }
        });

        await SecureStore.setItemAsync('tally_last_sync_cursor', pullData.nextCursor.toString());
      }
    }

    // 3. UPLOAD pending bill attachments to Cloudflare R2 via Worker
    if (businessId) {
      const pendingAttachments = await getPendingAttachments(db, businessId);
      for (const att of pendingAttachments) {
        const uploadResult = await uploadAttachmentToServer(att, apiUrl, token);
        if (uploadResult.success) {
          await updateAttachmentStatus(db, att.id, 'synced', null);
        } else {
          await updateAttachmentStatus(db, att.id, 'failed', uploadResult.error);
        }
      }
    }

    const remainingPending = await getPendingOutbox(1);
    const nowIso = new Date().toISOString();
    await SecureStore.setItemAsync('tally_last_sync_time', nowIso);

    updateStatus({
      state: remainingPending.length > 0 ? 'PENDING_SYNC' : 'ONLINE_SYNCED',
      pendingCount: remainingPending.length,
      lastSyncTime: nowIso,
      error: null,
    });

    return true;
  } catch (err: unknown) {
    updateStatus({
      state: 'PENDING_SYNC',
      error: err instanceof Error ? err.message : 'Sync failed',
    });
    return false;
  } finally {
    syncInProgress = false;
  }
}
