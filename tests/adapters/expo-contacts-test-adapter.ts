/**
 * Expo Contacts test adapter for Node.js test environment
 */

export const Fields = {
  ID: 'id',
  Name: 'name',
  FirstName: 'firstName',
  LastName: 'lastName',
  PhoneNumbers: 'phoneNumbers',
  Emails: 'emails',
};

export const SortTypes = {
  FirstName: 'firstName',
  LastName: 'lastName',
  UserDefault: 'userDefault',
};

export interface MockContact {
  id?: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  phoneNumbers?: Array<{ id?: string; label?: string; number?: string }>;
  emails?: Array<{ email?: string }>;
}

let mockPermissionStatus: 'granted' | 'denied' | 'undetermined' = 'granted';
let mockRequestPermissionStatus: 'granted' | 'denied' | 'undetermined' = 'granted';
let mockContactPickerResult: MockContact | null = null;
let mockContactsList: MockContact[] = [];
let shouldThrowOnPermissions = false;
let shouldThrowOnRequest = false;
let shouldThrowOnPicker = false;
let shouldThrowOnGetContacts = false;

export function setMockPermissionStatus(status: 'granted' | 'denied' | 'undetermined') {
  mockPermissionStatus = status;
}

export function setMockRequestPermissionStatus(status: 'granted' | 'denied' | 'undetermined') {
  mockRequestPermissionStatus = status;
}

export function setMockContactPickerResult(contact: MockContact | null) {
  mockContactPickerResult = contact;
}

export function setMockContactsList(contacts: MockContact[]) {
  mockContactsList = contacts;
}

export function setThrowFlags(flags: {
  permissions?: boolean;
  request?: boolean;
  picker?: boolean;
  getContacts?: boolean;
}) {
  shouldThrowOnPermissions = flags.permissions ?? false;
  shouldThrowOnRequest = flags.request ?? false;
  shouldThrowOnPicker = flags.picker ?? false;
  shouldThrowOnGetContacts = flags.getContacts ?? false;
}

export function resetMockContactsState() {
  mockPermissionStatus = 'granted';
  mockRequestPermissionStatus = 'granted';
  mockContactPickerResult = null;
  mockContactsList = [];
  shouldThrowOnPermissions = false;
  shouldThrowOnRequest = false;
  shouldThrowOnPicker = false;
  shouldThrowOnGetContacts = false;
}

export async function getPermissionsAsync() {
  if (shouldThrowOnPermissions) {
    throw new Error('Simulated Contacts.getPermissionsAsync hardware fault');
  }
  return { status: mockPermissionStatus };
}

export async function requestPermissionsAsync() {
  if (shouldThrowOnRequest) {
    throw new Error('Simulated Contacts.requestPermissionsAsync hardware fault');
  }
  return { status: mockRequestPermissionStatus };
}

export async function presentContactPickerAsync() {
  if (shouldThrowOnPicker) {
    throw new Error('Simulated Contacts.presentContactPickerAsync hardware fault');
  }
  return mockContactPickerResult;
}

export async function getContactsAsync(options: any = {}) {
  if (shouldThrowOnGetContacts) {
    throw new Error('Simulated Contacts.getContactsAsync hardware fault');
  }
  let results = [...mockContactsList];
  if (options.name) {
    const q = options.name.toLowerCase();
    results = results.filter((c) => (c.name || '').toLowerCase().includes(q));
  }
  const offset = options.pageOffset ?? 0;
  const limit = options.pageSize ?? 100;
  return {
    data: results.slice(offset, offset + limit),
    hasNextPage: offset + limit < results.length,
    hasPreviousPage: offset > 0,
    total: results.length,
  };
}
