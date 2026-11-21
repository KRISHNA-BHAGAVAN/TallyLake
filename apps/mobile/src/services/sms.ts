import { Linking, Alert } from 'react-native';
import * as SQLite from 'expo-sqlite';
import { getLocalDb } from '../db/sqlite';
import { normalizeIndianPhoneNumber, PhoneNormalizationResult } from '../utils/validation';
import { buildEntrySmsMessage, EntrySmsData } from '@tally-lake/core';
import {
  isTelephonyNativeAvailable,
  getActiveSimCards,
  sendDirectSms,
  SimCardInfo,
} from '../../modules/tallylake-telephony';

export interface SmsSettings {
  globalFreeSmsEnabled: boolean;
  preferredSimSlot: 1 | 2;
  preferredSubId?: number;
  defaultLanguage: string;
  autoPromptEnabled: boolean;
  sim1Carrier: string;
  sim2Carrier: string;
  sim1SubId?: number;
  sim2SubId?: number;
}

export const DEFAULT_SMS_SETTINGS: SmsSettings = {
  globalFreeSmsEnabled: true,
  preferredSimSlot: 1,
  defaultLanguage: 'English',
  autoPromptEnabled: true,
  sim1Carrier: 'SIM 1',
  sim2Carrier: 'SIM 2',
};

type MockSmsDispatcher = (params: {
  phone: string;
  message: string;
  simSlot?: 1 | 2;
}) => Promise<{ success: boolean; error?: string }>;

type MockPromptResolver = (params: any) => Promise<boolean>;

let _mockSmsDispatcher: MockSmsDispatcher | null = null;
let _mockPromptResolver: MockPromptResolver | null = null;

export function setMockSmsDispatcher(mock: MockSmsDispatcher | null): void {
  _mockSmsDispatcher = mock;
}

export function setMockPromptResolver(mock: MockPromptResolver | null): void {
  _mockPromptResolver = mock;
}

export function resetMockSmsService(): void {
  _mockSmsDispatcher = null;
  _mockPromptResolver = null;
}

/**
 * Retrieves global SMS settings from local_settings SQLite table.
 */
export async function getSmsSettings(dbOrNull?: SQLite.SQLiteDatabase): Promise<SmsSettings> {
  const db = dbOrNull || (await getLocalDb());
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    `SELECT key, value FROM local_settings WHERE key LIKE 'sms_%'`
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));

  const res: SmsSettings = {
    globalFreeSmsEnabled: map.get('sms_global_free_enabled') !== 'false',
    preferredSimSlot: (map.get('sms_preferred_sim_slot') === '2' ? 2 : 1) as 1 | 2,
    defaultLanguage: map.get('sms_default_language') || DEFAULT_SMS_SETTINGS.defaultLanguage,
    autoPromptEnabled: map.get('sms_auto_prompt_enabled') !== 'false',
    sim1Carrier: map.get('sms_sim1_carrier') || DEFAULT_SMS_SETTINGS.sim1Carrier,
    sim2Carrier: map.get('sms_sim2_carrier') || DEFAULT_SMS_SETTINGS.sim2Carrier,
  };

  if (map.get('sms_preferred_sub_id')) {
    res.preferredSubId = Number(map.get('sms_preferred_sub_id'));
  }
  if (map.get('sms_sim1_sub_id')) {
    res.sim1SubId = Number(map.get('sms_sim1_sub_id'));
  }
  if (map.get('sms_sim2_sub_id')) {
    res.sim2SubId = Number(map.get('sms_sim2_sub_id'));
  }

  return res;
}

/**
 * Saves global SMS settings into local_settings SQLite table.
 */
export async function saveSmsSettings(
  settings: Partial<SmsSettings>,
  dbOrNull?: SQLite.SQLiteDatabase
): Promise<void> {
  const db = dbOrNull || (await getLocalDb());
  const entries: [string, string][] = [];

  if (settings.globalFreeSmsEnabled !== undefined) {
    entries.push(['sms_global_free_enabled', settings.globalFreeSmsEnabled ? 'true' : 'false']);
  }
  if (settings.preferredSimSlot !== undefined) {
    entries.push(['sms_preferred_sim_slot', String(settings.preferredSimSlot)]);
  }
  if (settings.preferredSubId !== undefined) {
    entries.push(['sms_preferred_sub_id', String(settings.preferredSubId)]);
  }
  if (settings.defaultLanguage !== undefined) {
    entries.push(['sms_default_language', settings.defaultLanguage]);
  }
  if (settings.autoPromptEnabled !== undefined) {
    entries.push(['sms_auto_prompt_enabled', settings.autoPromptEnabled ? 'true' : 'false']);
  }
  if (settings.sim1Carrier !== undefined) {
    entries.push(['sms_sim1_carrier', settings.sim1Carrier]);
  }
  if (settings.sim2Carrier !== undefined) {
    entries.push(['sms_sim2_carrier', settings.sim2Carrier]);
  }
  if (settings.sim1SubId !== undefined) {
    entries.push(['sms_sim1_sub_id', String(settings.sim1SubId)]);
  }
  if (settings.sim2SubId !== undefined) {
    entries.push(['sms_sim2_sub_id', String(settings.sim2SubId)]);
  }

  for (const [key, value] of entries) {
    await db.runAsync(
      `INSERT INTO local_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, value]
    );
  }
}

/**
 * Detects real device SIMs and syncs them to local_settings if native telephony is available.
 */
export async function syncDeviceSimCards(
  dbOrNull?: SQLite.SQLiteDatabase
): Promise<SmsSettings | null> {
  try {
    const sims = await getActiveSimCards();
    if (!sims || sims.length === 0) {
      return null;
    }
    const current = await getSmsSettings(dbOrNull);
    const patch: Partial<SmsSettings> = {};

    const s1 = sims.find((s) => s.slotIndex === 0);
    const s2 = sims.find((s) => s.slotIndex === 1);

    if (s1 && !s2) {
      // Single SIM device in slot 0
      patch.sim1Carrier = s1.carrierName || s1.displayName || 'SIM 1';
      patch.sim1SubId = s1.subscriptionId;
      patch.sim2Carrier = 'No SIM Card';
      patch.preferredSimSlot = 1;
      patch.preferredSubId = s1.subscriptionId;
    } else if (!s1 && s2) {
      // Single SIM device in slot 1
      patch.sim1Carrier = 'No SIM Card';
      patch.sim2Carrier = s2.carrierName || s2.displayName || 'SIM 2';
      patch.sim2SubId = s2.subscriptionId;
      patch.preferredSimSlot = 2;
      patch.preferredSubId = s2.subscriptionId;
    } else if (s1 && s2) {
      // Dual SIM device
      patch.sim1Carrier = s1.carrierName || s1.displayName || 'SIM 1';
      patch.sim1SubId = s1.subscriptionId;
      patch.sim2Carrier = s2.carrierName || s2.displayName || 'SIM 2';
      patch.sim2SubId = s2.subscriptionId;
      if (current.preferredSimSlot === 2) {
        patch.preferredSubId = s2.subscriptionId;
      } else {
        patch.preferredSubId = s1.subscriptionId;
      }
    } else if (sims.length === 1) {
      // Single SIM device with non-standard slotIndex
      patch.sim1Carrier = sims[0].carrierName || sims[0].displayName || 'SIM 1';
      patch.sim1SubId = sims[0].subscriptionId;
      patch.sim2Carrier = 'No SIM Card';
      patch.preferredSimSlot = 1;
      patch.preferredSubId = sims[0].subscriptionId;
    }

    if (Object.keys(patch).length > 0) {
      await saveSmsSettings(patch, dbOrNull);
      return await getSmsSettings(dbOrNull);
    }
    return current;
  } catch (err) {
    console.warn('[sms] Failed to sync device SIM cards:', err);
    return null;
  }
}

/**
 * Validates party mobile number using authoritative Indian phone validation.
 */
export function validatePartyPhone(rawPhone?: string | null): PhoneNormalizationResult {
  if (!rawPhone || !rawPhone.trim()) {
    return { valid: false, error: 'Mobile number is missing.' };
  }
  return normalizeIndianPhoneNumber(rawPhone);
}

/**
 * Builds standard Android / iOS SMS URI scheme.
 */
export function buildTransactionSmsUrl(phone: string, message: string, simSlot?: 1 | 2): string {
  const clean = phone.replace(/[^0-9+]/g, '');
  const encodedBody = encodeURIComponent(message);
  return `sms:${clean}?body=${encodedBody}`;
}

/**
 * Dispatches transaction SMS via direct native telephony module or fallback to device default SMS app.
 */
export async function dispatchTransactionSms(params: {
  phone: string;
  message: string;
  simSlot?: 1 | 2;
  subscriptionId?: number;
}): Promise<{ success: boolean; error?: string }> {
  const validation = validatePartyPhone(params.phone);
  if (!validation.valid || !validation.normalized) {
    return { success: false, error: validation.error || 'Invalid phone number.' };
  }

  if (_mockSmsDispatcher) {
    return _mockSmsDispatcher({
      phone: validation.normalized,
      message: params.message,
      simSlot: params.simSlot,
    });
  }

  // Attempt real hardware SMS if native module is present
  if (isTelephonyNativeAvailable()) {
    let subId = params.subscriptionId;
    if (subId === undefined && params.simSlot) {
      const cards = await getActiveSimCards();
      const match = cards.find((c) => c.slotIndex === params.simSlot! - 1);
      if (match) {
        subId = match.subscriptionId;
      }
    }
    const directRes = await sendDirectSms({
      phoneNumber: validation.normalized,
      message: params.message,
      subscriptionId: subId,
    });
    if (directRes.success) {
      return { success: true };
    }
  }

  const url = buildTransactionSmsUrl(validation.normalized, params.message, params.simSlot);
  try {
    const supported = await Linking.canOpenURL(url);
    if (!supported) {
      return { success: false, error: 'SMS application is not available on this device.' };
    }
    await Linking.openURL(url);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to open SMS app.' };
  }
}

/**
 * Evaluates customer & global preferences, and dispatches SMS for entry.
 */
export async function promptAndDispatchEntrySms(params: {
  customer: {
    id: string;
    name: string;
    phone?: string | null;
    smsEnabled?: boolean;
    smsLanguage?: string;
  };
  entryType: 'YOU_GAVE' | 'YOU_GOT';
  amountMinor: number;
  entryDate: string;
  totalBalanceMinor: number;
  businessName: string;
  db?: SQLite.SQLiteDatabase;
}): Promise<boolean> {
  const settings = await getSmsSettings(params.db);
  if (!settings.globalFreeSmsEnabled) return false;
  if (params.customer.smsEnabled === false) return false;

  const phoneValidation = validatePartyPhone(params.customer.phone);
  if (!phoneValidation.valid || !phoneValidation.normalized) {
    return false;
  }

  const language = params.customer.smsLanguage || settings.defaultLanguage;
  const message = buildEntrySmsMessage({
    partyName: params.customer.name,
    amountMinor: params.amountMinor,
    entryType: params.entryType,
    entryDate: params.entryDate,
    totalBalanceMinor: params.totalBalanceMinor,
    businessName: params.businessName,
    language,
  });

  if (_mockPromptResolver) {
    const shouldSend = await _mockPromptResolver({ ...params, message, settings });
    if (shouldSend) {
      await dispatchTransactionSms({
        phone: phoneValidation.normalized,
        message,
        simSlot: settings.preferredSimSlot,
        subscriptionId: settings.preferredSimSlot === 2 ? settings.sim2SubId : settings.sim1SubId,
      });
      return true;
    }
    return false;
  }

  return new Promise((resolve) => {
    const simLabel = settings.preferredSimSlot === 2 ? settings.sim2Carrier : settings.sim1Carrier;
    Alert.alert(
      'Send Free SMS',
      `Send entry update SMS to ${params.customer.name} via ${simLabel}?`,
      [
        { text: 'Skip', style: 'cancel', onPress: () => resolve(false) },
        {
          text: 'Send SMS',
          onPress: async () => {
            await dispatchTransactionSms({
              phone: phoneValidation.normalized!,
              message,
              simSlot: settings.preferredSimSlot,
              subscriptionId:
                settings.preferredSimSlot === 2 ? settings.sim2SubId : settings.sim1SubId,
            });
            resolve(true);
          },
        },
      ]
    );
  });
}
