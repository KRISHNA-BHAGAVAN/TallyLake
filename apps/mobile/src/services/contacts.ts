import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export interface DeviceContactNumber {
  id?: string;
  label?: string;
  number: string;
  normalized?: string;
}

export interface DeviceContact {
  id: string;
  name: string;
  phoneNumber?: string;
  phoneNumbers?: DeviceContactNumber[];
  emails?: string[];
}

import { normalizeIndianPhoneNumber, PhoneNormalizationResult } from '../utils/validation';
import { generateUUID } from '../utils/uuid';

export { normalizeIndianPhoneNumber };
export type { PhoneNormalizationResult };

let _contactsModule: typeof import('expo-contacts') | null = null;
let _hasCheckedContactsModule = false;

function getContactsModule(): typeof import('expo-contacts') | null {
  if (_hasCheckedContactsModule) {
    return _contactsModule;
  }
  _hasCheckedContactsModule = true;
  if (Platform.OS === 'web') {
    _contactsModule = null;
    return null;
  }
  try {
    const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
    if (!isNode) {
      const native = requireOptionalNativeModule('ExpoContacts');
      if (!native) {
        _contactsModule = null;
        return null;
      }
    }
    const mod = require('expo-contacts');
    if (mod && (typeof mod.getPermissionsAsync === 'function' || mod.setMockContactsList)) {
      _contactsModule = mod;
    }
  } catch (err) {
    _contactsModule = null;
  }
  return _contactsModule;
}

/**
 * Checks if native device contacts capability is present in current build.
 */
export function isContactsAvailable(): boolean {
  return getContactsModule() !== null;
}

/**
 * Returns a fallback list of sample contacts for development testing
 * when hardware contacts native module is not present in the dev build.
 */
export function getDemoContacts(): DeviceContact[] {
  return [
    {
      id: 'demo-1',
      name: 'Ramesh Sharma',
      phoneNumber: '+919876543210',
      phoneNumbers: [{ number: '+919876543210', normalized: '+919876543210' }],
    },
    {
      id: 'demo-2',
      name: 'Priya Patel',
      phoneNumber: '+919812345678',
      phoneNumbers: [{ number: '+919812345678', normalized: '+919812345678' }],
    },
    {
      id: 'demo-3',
      name: 'Amit Verma Enterprises',
      phoneNumber: '+919701234567',
      phoneNumbers: [{ number: '+919701234567', normalized: '+919701234567' }],
    },
    {
      id: 'demo-4',
      name: 'Lakshmi General Stores',
      phoneNumber: '+919949112233',
      phoneNumbers: [{ number: '+919949112233', normalized: '+919949112233' }],
    },
    {
      id: 'demo-5',
      name: 'Venkata Rao Hardware',
      phoneNumber: '+919440123456',
      phoneNumbers: [{ number: '+919440123456', normalized: '+919440123456' }],
    },
  ];
}

/**
 * Checks if device contacts permission is already granted without prompting.
 */
export async function getContactsPermissionStatus(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const Contacts = getContactsModule();
  if (!Contacts || typeof Contacts.getPermissionsAsync !== 'function') return false;
  try {
    const { status } = await Contacts.getPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

/**
 * Prompts user for contacts runtime permission.
 */
export async function requestContactsPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const Contacts = getContactsModule();
  if (!Contacts || typeof Contacts.requestPermissionsAsync !== 'function') return false;
  try {
    const { status } = await Contacts.requestPermissionsAsync();
    return status === 'granted';
  } catch (err) {
    console.warn('[ContactsService] Error requesting contacts permission:', err);
    return false;
  }
}

/**
 * Opens system contact picker, normalizing selected contact details.
 */
export async function pickDeviceContact(): Promise<DeviceContact | null> {
  if (Platform.OS === 'web') {
    return null;
  }

  const Contacts = getContactsModule();
  if (!Contacts) {
    return null;
  }

  const granted = await requestContactsPermission();
  if (!granted) {
    return null;
  }

  try {
    if (typeof Contacts.presentContactPickerAsync !== 'function') {
      return null;
    }

    const contact = await Contacts.presentContactPickerAsync();
    if (!contact) {
      return null;
    }

    const name =
      contact.name?.trim() ||
      [contact.firstName, contact.lastName].filter(Boolean).join(' ').trim() ||
      'Unnamed Contact';

    const rawPhones = contact.phoneNumbers || [];
    let bestPhone: string | undefined = undefined;
    const phoneNumbers: DeviceContactNumber[] = [];

    for (const p of rawPhones) {
      if (p.number) {
        const norm = normalizeIndianPhoneNumber(p.number);
        phoneNumbers.push({
          id: p.id,
          label: p.label,
          number: p.number,
          normalized: norm.valid ? norm.normalized : undefined,
        });

        if (norm.valid && !bestPhone) {
          bestPhone = norm.normalized;
        }
      }
    }

    if (!bestPhone && rawPhones.length > 0 && rawPhones[0]?.number) {
      bestPhone = rawPhones[0].number;
    }

    const id = contact.id || generateUUID();

    return {
      id,
      name,
      phoneNumber: bestPhone,
      phoneNumbers,
    };
  } catch (err) {
    console.warn('[ContactsService] Failed to pick contact:', err);
    return null;
  }
}

export interface QueryContactsOptions {
  query?: string;
  pageSize?: number;
  pageOffset?: number;
}

/**
 * Queries contacts from device address book for in-app contact selection list.
 */
export async function getDeviceContacts(
  options: QueryContactsOptions = {}
): Promise<DeviceContact[]> {
  if (Platform.OS === 'web') {
    return [];
  }

  const Contacts = getContactsModule();
  if (!Contacts) {
    return [];
  }

  const hasPermission = await getContactsPermissionStatus();
  if (!hasPermission) {
    const granted = await requestContactsPermission();
    if (!granted) return [];
  }

  try {
    if (typeof Contacts.getContactsAsync !== 'function') return [];

    const fields = Contacts.Fields
      ? [
          Contacts.Fields.Name,
          Contacts.Fields.FirstName,
          Contacts.Fields.LastName,
          Contacts.Fields.PhoneNumbers,
          Contacts.Fields.Emails,
        ]
      : [];

    const sort = Contacts.SortTypes ? Contacts.SortTypes.FirstName : undefined;

    const { data } = await Contacts.getContactsAsync({
      fields,
      name: options.query?.trim() || undefined,
      pageSize: options.pageSize ?? 100,
      pageOffset: options.pageOffset ?? 0,
      sort,
    });

    if (!data || data.length === 0) {
      return [];
    }

    const contacts: DeviceContact[] = [];

    for (const c of data) {
      const name =
        c.name?.trim() || [c.firstName, c.lastName].filter(Boolean).join(' ').trim() || '';
      if (!name) continue;

      const rawPhones = c.phoneNumbers || [];
      let bestPhone: string | undefined = undefined;
      const phoneNumbers: DeviceContactNumber[] = [];

      for (const p of rawPhones) {
        if (p.number) {
          const norm = normalizeIndianPhoneNumber(p.number);
          phoneNumbers.push({
            id: p.id,
            label: p.label,
            number: p.number,
            normalized: norm.valid ? norm.normalized : undefined,
          });
          if (norm.valid && !bestPhone) {
            bestPhone = norm.normalized;
          }
        }
      }

      if (!bestPhone && rawPhones.length > 0 && rawPhones[0]?.number) {
        bestPhone = rawPhones[0].number;
      }

      const id = c.id || generateUUID();

      contacts.push({
        id,
        name,
        phoneNumber: bestPhone,
        phoneNumbers,
        emails: c.emails?.map((e: any) => e.email).filter(Boolean),
      });
    }

    return contacts;
  } catch (err) {
    console.warn('[ContactsService] Error querying device contacts:', err);
    return [];
  }
}
