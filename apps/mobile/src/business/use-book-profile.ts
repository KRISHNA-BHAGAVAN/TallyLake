import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '../auth/auth-context';
import {
  getBusinessProfile,
  updateBusinessProfileLocal,
  setBusinessLogo,
  type BusinessProfile,
  type BusinessProfilePatch,
} from '../db/business-profile-queries';
import { saveLocalBusinessBook } from '../db/local-queries';
import { pushBusinessProfile, pushUserName, getTokenBusinessId } from './business-profile-sync';
import { syncLogosForBooks } from './logo-sync';

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://tally-lake-api.krishkarri35.workers.dev';

/**
 * Active book profile: reads from local SQLite, saves offline-first,
 * then pushes to the cloud in the background when online.
 */
export function useBookProfile() {
  const { business, token, user, updateActiveBusiness, updateUser } = useAuth();
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const businessId = business?.id ?? null;
  const canEdit = (user?.role ?? business?.role) !== 'STAFF';

  const reload = useCallback(async () => {
    if (!businessId) return;
    let p = await getBusinessProfile(businessId);
    if (!p && business) {
      await saveLocalBusinessBook(business as any);
      p = await getBusinessProfile(businessId);
    }
    setProfile(p);
    setLoading(false);
  }, [businessId, business]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  const sync = useCallback(async () => {
    if (!businessId) return;
    const result = await pushBusinessProfile({
      businessId,
      token,
      tokenBusinessId: getTokenBusinessId(token),
    });
    if (result === 'SYNCED' || result === 'REJECTED') {
      setProfile(await getBusinessProfile(businessId));
    }
  }, [businessId, token]);

  const save = useCallback(
    async (patch: BusinessProfilePatch) => {
      if (!businessId) throw new Error('No active business book');
      const next = await updateBusinessProfileLocal(businessId, patch);
      setProfile(next);
      await updateActiveBusiness({ ...patch, address: next.address } as any);
      void sync();
      return next;
    },
    [businessId, updateActiveBusiness, sync]
  );

  const saveOwnerName = useCallback(
    async (name: string) => {
      const trimmed = name.trim();
      await save({ ownerName: trimmed });
      await updateUser({ name: trimmed });
      void pushUserName({ name: trimmed, token });
    },
    [save, updateUser, token]
  );

  const saveLogo = useCallback(
    async (uri: string | null) => {
      if (!businessId) return;
      await setBusinessLogo(businessId, uri);
      setProfile((p) => (p ? { ...p, logoUri: uri } : p));
      // Upload (or delete) in the cloud right away; stays pending and retries if offline.
      const tokenBook = getTokenBusinessId(token);
      if (token && tokenBook === businessId) {
        void syncLogosForBooks(API_URL, token, [{ id: businessId }], businessId).catch(() => {});
      }
    },
    [businessId, token]
  );

  return { profile, loading, canEdit, user, save, saveOwnerName, saveLogo, reload };
}
