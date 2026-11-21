import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Text, TextInput } from 'react-native';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import '../i18n';
import { AuthProvider } from '../auth/auth-context';
import { AppLockOverlay } from '../components/AppLockOverlay';
import { getLocalDb } from '../db/sqlite';

// Prevent splash screen from auto-hiding before fonts/services initialize
SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient();

// Enforce Segoe UI as the default for any Text/TextInput that misses explicit typography styles.
const TextWithDefaults = Text as typeof Text & { defaultProps?: { style?: unknown } };
TextWithDefaults.defaultProps = TextWithDefaults.defaultProps || {};
TextWithDefaults.defaultProps.style = [
  { fontFamily: 'Segoe UI' },
  TextWithDefaults.defaultProps.style,
].filter(Boolean);

const TextInputWithDefaults = TextInput as typeof TextInput & {
  defaultProps?: { style?: unknown };
};
TextInputWithDefaults.defaultProps = TextInputWithDefaults.defaultProps || {};
TextInputWithDefaults.defaultProps.style = [
  { fontFamily: 'Segoe UI' },
  TextInputWithDefaults.defaultProps.style,
].filter(Boolean);

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    'SegoeUI-Regular': require('../../assets/fonts/SegoeUI-Regular.ttf'),
    'SegoeUI-SemiBold': require('../../assets/fonts/SegoeUI-SemiBold.ttf'),
    'SegoeUI-Bold': require('../../assets/fonts/SegoeUI-Bold.ttf'),
    'Segoe UI': require('../../assets/fonts/SegoeUI-Regular.ttf'),
  });

  useEffect(() => {
    // Initialize local database on app start
    getLocalDb().catch((err) => console.error('Failed to init local database:', err));
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <StatusBar style="dark" translucent />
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
