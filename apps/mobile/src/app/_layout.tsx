import React, { useEffect } from 'react';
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
