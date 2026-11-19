import React, { createContext, useContext, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import { generateUUID } from '../utils/uuid';

interface AuthContextType {
  isLoading: boolean;
  isAuthenticated: boolean;
  isAppLocked: boolean;
  token: string | null;
  user: any | null;
  business: any | null;
  deviceId: string;
  hasAppPin: boolean;
  login: (token: string, user: any, business: any) => Promise<void>;
  logout: () => Promise<void>;
  unlockWithPin: (pin: string) => Promise<boolean>;
  unlockWithBiometrics: () => Promise<boolean>;
  setAppPin: (pin: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isLoading, setIsLoading] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<any | null>(null);
  const [business, setBusiness] = useState<any | null>(null);
  const [deviceId, setDeviceId] = useState<string>('');
  const [hasAppPin, setHasAppPin] = useState(false);
  const [isAppLocked, setIsAppLocked] = useState(false);

  useEffect(() => {
    async function loadAuth() {
      try {
        let devId = await SecureStore.getItemAsync('tally_device_id');
        if (!devId) {
          devId = generateUUID();
          await SecureStore.setItemAsync('tally_device_id', devId);
        }
        setDeviceId(devId);

        const storedToken = await SecureStore.getItemAsync('tally_token');
        const storedUser = await SecureStore.getItemAsync('tally_user');
        const storedBiz = await SecureStore.getItemAsync('tally_biz');
        const storedPin = await SecureStore.getItemAsync('tally_app_pin');

        if (storedToken && storedUser) {
          setToken(storedToken);
          setUser(JSON.parse(storedUser));
          if (storedBiz) setBusiness(JSON.parse(storedBiz));
        }

        if (storedPin) {
          setHasAppPin(true);
          setIsAppLocked(true); // Lock on app start if PIN configured
        }
      } catch (err) {
        console.error('Failed to load credentials:', err);
      } finally {
        setIsLoading(false);
      }
    }
    loadAuth();
  }, []);

  const login = async (newToken: string, newUser: any, newBusiness: any) => {
    setToken(newToken);
    setUser(newUser);
    setBusiness(newBusiness);
    await SecureStore.setItemAsync('tally_token', newToken);
    await SecureStore.setItemAsync('tally_user', JSON.stringify(newUser));
    await SecureStore.setItemAsync('tally_biz', JSON.stringify(newBusiness));
  };

  const logout = async () => {
    setToken(null);
    setUser(null);
    setBusiness(null);
    await SecureStore.deleteItemAsync('tally_token');
    await SecureStore.deleteItemAsync('tally_user');
    await SecureStore.deleteItemAsync('tally_biz');
  };

  const unlockWithPin = async (enteredPin: string): Promise<boolean> => {
    const savedPin = await SecureStore.getItemAsync('tally_app_pin');
    if (savedPin === enteredPin) {
      setIsAppLocked(false);
      return true;
    }
    return false;
  };

  const unlockWithBiometrics = async (): Promise<boolean> => {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware || !isEnrolled) return false;

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Unlock Tally Lake',
      fallbackLabel: 'Use PIN',
    });

    if (result.success) {
      setIsAppLocked(false);
      return true;
    }
    return false;
  };

  const setAppPin = async (pin: string) => {
    if (pin.length === 0) {
      await SecureStore.deleteItemAsync('tally_app_pin');
      setHasAppPin(false);
      setIsAppLocked(false);
    } else {
      await SecureStore.setItemAsync('tally_app_pin', pin);
      setHasAppPin(true);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        isLoading,
        isAuthenticated: !!token,
        isAppLocked,
        token,
        user,
        business,
        deviceId,
        hasAppPin,
        login,
        logout,
        unlockWithPin,
        unlockWithBiometrics,
        setAppPin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
