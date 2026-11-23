import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '../auth/auth-context';
import { scheduleSync, subscribeSyncStatus } from '../sync/sync-engine';
import {
  getItem,
  listItems,
  listMovements,
  listMovementsByBusiness,
  type LocalItem,
} from '../db/inventory-queries';
import { buildItemView, buildItemViews, type ItemView } from './inventory-metrics';
import type { StockMovement } from '@tally-lake/contracts';

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://tally-lake-api.krishkarri35.workers.dev';

/** Background sync with the signed-in session (debounced). */
export function useSyncSoon() {
  const { token, deviceId, business } = useAuth();
  return useCallback(
    (delayMs?: number) =>
      scheduleSync({ apiUrl: API_URL, token, deviceId, businessId: business?.id }, delayMs),
    [token, deviceId, business?.id]
  );
}

/** Reloads when a sync finishes so pulled changes / downloaded photos show up. */
function useReloadAfterSync(reload: () => void) {
  const last = useRef<string | null>(null);
  useEffect(
    () =>
      subscribeSyncStatus((s) => {
        if (s.state !== 'SYNCING' && s.lastSyncTime && s.lastSyncTime !== last.current) {
          const first = last.current === null;
          last.current = s.lastSyncTime;
          if (!first) reload();
        }
      }),
    [reload]
  );
}

/** All products or services of the active book, with computed stock metrics. */
export function useInventory(kind: 'PRODUCT' | 'SERVICE') {
  const { business } = useAuth();
  const businessId = business?.id ?? null;
  const syncSoon = useSyncSoon();
  const [views, setViews] = useState<ItemView[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    if (!businessId) return;
    const [items, byItem] = await Promise.all([
      listItems(businessId, kind),
      listMovementsByBusiness(businessId),
    ]);
    setViews(buildItemViews(items, byItem));
    setLoading(false);
  }, [businessId, kind]);

  useFocusEffect(
    useCallback(() => {
      void reload();
      syncSoon(300);
    }, [reload, syncSoon])
  );
  useReloadAfterSync(reload);

  return { views, loading, reload, businessId };
}

/** One item with its movements and computed ledger. */
export function useItem(id: string | undefined) {
  const [item, setItem] = useState<LocalItem | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [view, setView] = useState<ItemView | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    if (!id) return;
    const found = await getItem(id);
    const moves = found ? await listMovements(id) : [];
    setItem(found);
    setMovements(moves);
    setView(found ? buildItemView(found, moves) : null);
    setLoading(false);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );
  useReloadAfterSync(reload);

  return { item, movements, view, loading, reload };
}
