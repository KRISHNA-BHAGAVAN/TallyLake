import React, { useEffect } from 'react';

// Polyfill crypto.randomUUID for React Native Hermes runtime
if (typeof globalThis.crypto === 'undefined') {
  (globalThis as any).crypto = {
    randomUUID: () =>
      'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      }),
  };
} else if (!globalThis.crypto.randomUUID) {
  (globalThis.crypto as any).randomUUID = () =>
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
}
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import '../i18n';
import { AuthProvider } from '../auth/auth-context';
import { AppLockOverlay } from '../components/AppLockOverlay';
import { getLocalDb } from '../db/sqlite';

const queryClient = new QueryClient();

export default function RootLayout() {
  useEffect(() => {
    // Initialize local database on app start
    getLocalDb().catch((err) => console.error('Failed to init local database:', err));
  }, []);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="(auth)/login" options={{ presentation: 'modal' }} />
          </Stack>
          <AppLockOverlay />
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
