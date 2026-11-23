import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import { generateUUID } from '../utils/uuid';
import {
  getLocalBusinessBooks,
  saveLocalBusinessBook,
  createLocalBusinessBook,
  LocalBusinessBook,
} from '../db/local-queries';
import { pushBusinessProfile, getTokenBusinessId } from '../business/business-profile-sync';
import { syncLogosForBooks } from '../business/logo-sync';

export interface BusinessBook {
  id: string;
  name: string;
  ownerName?: string;
  phone?: string;
  address?: string;
  email?: string | null;
  gstin?: string | null;
  upiId?: string | null;
  currency?: string;
  defaultLanguage?: string;
  invoicePrefix?: string;
  nextInvoiceNumber?: number;
  autoAllocatePayments?: boolean;
  customerCount?: number;
  role?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: any;
}

interface AuthContextType {
  isLoading: boolean;
  isAuthenticated: boolean;
  isAppLocked: boolean;
  token: string | null;
  user: any | null;
  business: BusinessBook | null;
  businesses: LocalBusinessBook[];
  deviceId: string;
  hasAppPin: boolean;
  login: (token: string, user: any, business: any, initialBusinesses?: any[]) => Promise<void>;
  logout: () => Promise<void>;
  switchBusinessBook: (businessId: string) => Promise<void>;
  createBusinessBook: (name: string, currency?: string) => Promise<LocalBusinessBook>;
  refreshBusinesses: () => Promise<void>;
  /** Merge fields into the active business (state + secure storage). */
  updateActiveBusiness: (patch: Partial<BusinessBook>) => Promise<void>;
  /** Merge fields into the signed-in user (state + secure storage). */
  updateUser: (patch: Record<string, unknown>) => Promise<void>;
  unlockWithPin: (pin: string) => Promise<boolean>;
  unlockWithBiometrics: () => Promise<boolean>;
  setAppPin: (pin: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://tally-lake-api.krishkarri35.workers.dev';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isLoading, setIsLoading] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<any | null>(null);
  const [business, setBusiness] = useState<BusinessBook | null>(null);
  const [businesses, setBusinesses] = useState<LocalBusinessBook[]>([]);
  const [deviceId, setDeviceId] = useState<string>('');
  const [hasAppPin, setHasAppPin] = useState(false);
  const [isAppLocked, setIsAppLocked] = useState(false);

  const refreshBusinesses = useCallback(async () => {
    try {
      const localBooks = await getLocalBusinessBooks();
      setBusinesses(localBooks);

      // If we have an active token and online, sync remote businesses list
      const storedToken = await SecureStore.getItemAsync('tally_token');
      if (storedToken) {
        // Push pending book-profile edits first so the pull below reflects them
        const tokenBizId = getTokenBusinessId(storedToken);
        if (tokenBizId) {
          await pushBusinessProfile({
            businessId: tokenBizId,
            token: storedToken,
            tokenBusinessId: tokenBizId,
          }).catch(() => {});
        }
        try {
          const res = await fetch(`${DEFAULT_API_URL}/api/business/my-businesses`, {
            headers: { Authorization: `Bearer ${storedToken}` },
          });
          if (res.ok) {
            const data = (await res.json()) as { businesses?: any[] };
            if (data.businesses && Array.isArray(data.businesses)) {
              for (const remoteBiz of data.businesses) {
                await saveLocalBusinessBook(remoteBiz);
              }
              setBusinesses(await getLocalBusinessBooks());
              // Logos live in R2: upload the active book's pending logo, fetch changed ones.
              await syncLogosForBooks(DEFAULT_API_URL, storedToken, data.businesses, tokenBizId);
              setBusinesses(await getLocalBusinessBooks());
            }
          }
        } catch {
          // Offline or network unreachable - rely on local books
        }
      }
    } catch (err) {
      console.error('Failed to refresh businesses:', err);
    }
  }, []);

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
          if (storedBiz) {
            setBusiness(JSON.parse(storedBiz));
          }
        }

        if (storedPin) {
          setHasAppPin(true);
          setIsAppLocked(true); // Lock on app start if PIN configured
        }

        // Load local business books
        await refreshBusinesses();
      } catch (err) {
        console.error('Failed to load credentials:', err);
      } finally {
        setIsLoading(false);
      }
    }
    loadAuth();
  }, [refreshBusinesses]);

  const login = async (
    newToken: string,
    newUser: any,
    newBusiness: any,
    initialBusinesses?: any[]
  ) => {
    setToken(newToken);
    setUser(newUser);
    setBusiness(newBusiness);

    await SecureStore.setItemAsync('tally_token', newToken);
    await SecureStore.setItemAsync('tally_user', JSON.stringify(newUser));
    await SecureStore.setItemAsync('tally_biz', JSON.stringify(newBusiness));

    // Persist business to local SQLite
    if (newBusiness?.id) {
      await saveLocalBusinessBook(newBusiness);
    }

    if (initialBusinesses && Array.isArray(initialBusinesses)) {
      for (const b of initialBusinesses) {
        await saveLocalBusinessBook(b);
      }
    }

    await refreshBusinesses();
  };

  const logout = async () => {
    setToken(null);
    setUser(null);
    setBusiness(null);
    setBusinesses([]);
    await SecureStore.deleteItemAsync('tally_token');
    await SecureStore.deleteItemAsync('tally_user');
    await SecureStore.deleteItemAsync('tally_biz');
  };

  const switchBusinessBook = async (businessId: string) => {
    try {
      // Find business locally or from state
      const target = businesses.find((b) => b.id === businessId);
      if (target) {
        setBusiness(target);
        await SecureStore.setItemAsync('tally_biz', JSON.stringify(target));
      }

      // If authenticated and online, request updated scoped session token from API
      if (token) {
        try {
          const res = await fetch(`${DEFAULT_API_URL}/api/business/switch`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ businessId }),
          });
          if (res.ok) {
            const data = (await res.json()) as { token?: string; business?: any };
            if (data.token) {
              setToken(data.token);
              await SecureStore.setItemAsync('tally_token', data.token);
            }
            if (data.business) {
              setBusiness(data.business);
              await SecureStore.setItemAsync('tally_biz', JSON.stringify(data.business));
              await saveLocalBusinessBook(data.business);
            }
          }
        } catch {
          // Offline fallback allows seamless local switching
        }
      }

      await refreshBusinesses();
    } catch (err) {
      console.error('Failed to switch business book:', err);
      throw err;
    }
  };

  const createBusinessBook = async (
    name: string,
    currency: string = 'INR'
  ): Promise<LocalBusinessBook> => {
    try {
      // Create locally first for instant offline readiness
      const localBook = await createLocalBusinessBook({
        name,
        currency,
        phone: user?.phone || '',
      });

      // Update state and active business
      setBusiness(localBook);
      await SecureStore.setItemAsync('tally_biz', JSON.stringify(localBook));

      // Attempt remote creation if online & authenticated
      if (token) {
        try {
          const res = await fetch(`${DEFAULT_API_URL}/api/business`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              name,
              currency,
              phone: user?.phone || undefined,
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as {
              token?: string;
              business?: any;
              businesses?: any[];
            };
            if (data.business) {
              await saveLocalBusinessBook(data.business);
              setBusiness(data.business);
              await SecureStore.setItemAsync('tally_biz', JSON.stringify(data.business));
            }
            if (data.token) {
              setToken(data.token);
              await SecureStore.setItemAsync('tally_token', data.token);
            }
            if (data.businesses && Array.isArray(data.businesses)) {
              for (const b of data.businesses) {
                await saveLocalBusinessBook(b);
              }
            }
          }
        } catch {
          // Offline creation remains stored locally and will sync later
        }
      }

      await refreshBusinesses();
      return localBook;
    } catch (err) {
      console.error('Failed to create business book:', err);
      throw err;
    }
  };

  const updateActiveBusiness = async (patch: Partial<BusinessBook>) => {
    setBusiness((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      SecureStore.setItemAsync('tally_biz', JSON.stringify(next)).catch(() => {});
      return next;
    });
    await refreshBusinessesLocalOnly();
  };

  const refreshBusinessesLocalOnly = async () => {
    try {
      setBusinesses(await getLocalBusinessBooks());
    } catch {
      // ignore
    }
  };

  const updateUser = async (patch: Record<string, unknown>) => {
    setUser((prev: any) => {
      const next = { ...(prev ?? {}), ...patch };
      SecureStore.setItemAsync('tally_user', JSON.stringify(next)).catch(() => {});
      return next;
    });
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
        businesses,
        deviceId,
        hasAppPin,
        login,
        logout,
        switchBusinessBook,
        createBusinessBook,
        refreshBusinesses,
        updateActiveBusiness,
        updateUser,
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
