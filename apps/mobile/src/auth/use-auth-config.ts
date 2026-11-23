import { useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import type { AuthChannel } from '@tally-lake/contracts';
import { authApi } from './auth-api';
import { parseChannel } from './auth-validation';

const CHANNEL_CACHE_KEY = 'tally_auth_channel';

/**
 * Resolves which identifier the auth screens ask for (server AUTH_OTP_CHANNEL).
 * Renders instantly from the last known value, then refreshes from the server.
 */
export function useAuthChannel(): { channel: AuthChannel; ready: boolean } {
  const fallback = parseChannel(process.env.EXPO_PUBLIC_AUTH_OTP_CHANNEL) ?? 'EMAIL';
  const [channel, setChannel] = useState<AuthChannel>(fallback);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const cached = parseChannel(
        await SecureStore.getItemAsync(CHANNEL_CACHE_KEY).catch(() => null)
      );
      if (cached && active) {
        setChannel(cached);
        setReady(true);
      }
      try {
        const config = await authApi.getConfig();
        const remote = parseChannel(config.channel);
        if (remote && active) {
          setChannel(remote);
          await SecureStore.setItemAsync(CHANNEL_CACHE_KEY, remote).catch(() => {});
        }
      } catch {
        // Offline: keep cached or fallback channel
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return { channel, ready };
}
