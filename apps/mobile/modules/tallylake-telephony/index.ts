import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform, PermissionsAndroid } from 'react-native';

export interface SimCardInfo {
  slotIndex: number; // 0 for SIM 1, 1 for SIM 2
  subscriptionId: number;
  carrierName: string;
  displayName: string;
  countryIso?: string;
}

let _mockSimCards: SimCardInfo[] | null = null;
let _mockSendSmsResult: { success: boolean; error?: string } | null = null;

export function setMockSimCards(cards: SimCardInfo[] | null): void {
  _mockSimCards = cards;
}

export function setMockSendSmsResult(result: { success: boolean; error?: string } | null): void {
  _mockSendSmsResult = result;
}

function getNativeModule() {
  if (Platform.OS !== 'android') return null;
  const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
  if (isNode) return null;
  try {
    return requireOptionalNativeModule('TallyLakeTelephony');
  } catch {
    return null;
  }
}

export function isTelephonyNativeAvailable(): boolean {
  return getNativeModule() !== null;
}

export async function requestTelephonyPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const granted = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE,
      PermissionsAndroid.PERMISSIONS.SEND_SMS,
    ]);
    return (
      granted['android.permission.READ_PHONE_STATE'] === PermissionsAndroid.RESULTS.GRANTED &&
      granted['android.permission.SEND_SMS'] === PermissionsAndroid.RESULTS.GRANTED
    );
  } catch (err) {
    console.warn('[TallyLakeTelephony] Error requesting telephony permissions:', err);
    return false;
  }
}

export async function getActiveSimCards(): Promise<SimCardInfo[]> {
  if (_mockSimCards) {
    return _mockSimCards;
  }
  const mod = getNativeModule();
  if (!mod || typeof mod.getActiveSimCards !== 'function') {
    return [];
  }
  try {
    const list = await mod.getActiveSimCards();
    return Array.isArray(list) ? list : [];
  } catch (err) {
    console.warn('[TallyLakeTelephony] Failed to get active SIM cards:', err);
    return [];
  }
}

export async function sendDirectSms(options: {
  phoneNumber: string;
  message: string;
  subscriptionId?: number;
}): Promise<{ success: boolean; error?: string }> {
  if (_mockSendSmsResult) {
    return _mockSendSmsResult;
  }
  const mod = getNativeModule();
  if (!mod || typeof mod.sendDirectSms !== 'function') {
    return { success: false, error: 'Telephony module not available in this build' };
  }
  try {
    await mod.sendDirectSms(options.phoneNumber, options.message, options.subscriptionId ?? null);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to send direct SMS' };
  }
}
