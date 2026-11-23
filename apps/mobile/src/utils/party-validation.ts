import { normalizeIndianPhoneNumber } from './validation';
import { rupeesToPaise } from '@tally-lake/core';
import type { Customer, Supplier } from '@tally-lake/contracts';

export interface PartyAddressInput {
  gstin?: string;
  flatBuilding?: string;
  areaLocality?: string;
  pincode?: string;
  city?: string;
  state?: string;
  shippingSameAsBilling?: boolean;
  shippingFlatBuilding?: string;
  shippingAreaLocality?: string;
  shippingPincode?: string;
  shippingCity?: string;
  shippingState?: string;
}

export interface PartyFormInput extends PartyAddressInput {
  partyType: 'CUSTOMER' | 'SUPPLIER';
  name: string;
  phone?: string;
  openingBalance?: string;
  isAddressExpanded?: boolean;
}

export interface PartyValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  normalizedPhone: string | null;
  cleanGstin: string | null;
  compositeBillingAddress: string | null;
  compositeShippingAddress: string | null;
  openingBalancePaise: number;
}

export function validatePartyForm(input: PartyFormInput): PartyValidationResult {
  const errors: Record<string, string> = {};

  // 1. Party Name
  const trimmedName = input.name?.trim() || '';
  if (!trimmedName) {
    errors.name = 'Party name is required.';
  } else if (trimmedName.length > 200) {
    errors.name = 'Party name cannot exceed 200 characters.';
  }

  // 2. Mobile Number (Optional, but if entered must be valid 10-digit Indian number)
  let normalizedPhone: string | null = null;
  const trimmedPhone = input.phone?.trim() || '';
  if (trimmedPhone) {
    const phoneRes = normalizeIndianPhoneNumber(trimmedPhone);
    if (!phoneRes.valid) {
      errors.phone = phoneRes.error || 'Please enter a valid 10-digit Indian mobile number.';
    } else {
      normalizedPhone = phoneRes.normalized ?? null;
    }
  }

  // 3. Opening Balance
  let openingBalancePaise = 0;
  const trimmedBalance = input.openingBalance?.trim() || '';
  if (trimmedBalance) {
    const num = parseFloat(trimmedBalance);
    if (isNaN(num) || num < 0 || !/^\d+(\.\d{1,2})?$/.test(trimmedBalance)) {
      errors.openingBalance = 'Opening balance must be 0 or greater (up to 2 decimals).';
    } else {
      openingBalancePaise = rupeesToPaise(num);
    }
  }

  // 4. Optional GSTIN & Address
  let cleanGstin: string | null = null;
  let compositeBillingAddress: string | null = null;
  let compositeShippingAddress: string | null = null;

  if (input.isAddressExpanded) {
    // GSTIN Validation (Optional 15 alphanumeric chars)
    const rawGstin = input.gstin?.trim() || '';
    if (rawGstin) {
      const upperGstin = rawGstin.toUpperCase();
      if (!/^[0-9A-Z]{15}$/.test(upperGstin)) {
        errors.gstin = 'GSTIN must be 15 alphanumeric characters.';
      } else {
        cleanGstin = upperGstin;
      }
    }

    // Billing Address fields
    const flat = input.flatBuilding?.trim() || '';
    const area = input.areaLocality?.trim() || '';
    const pin = input.pincode?.trim() || '';
    const city = input.city?.trim() || '';
    const state = input.state?.trim() || '';

    if (flat.length > 200) errors.flatBuilding = 'Flat / Building Number cannot exceed 200 characters.';
    if (area.length > 200) errors.areaLocality = 'Area / Locality cannot exceed 200 characters.';
    if (city.length > 100) errors.city = 'City cannot exceed 100 characters.';
    if (state.length > 100) errors.state = 'State cannot exceed 100 characters.';

    if (pin) {
      if (!/^[1-9]\d{5}$/.test(pin)) {
        errors.pincode = 'PIN code must be a 6-digit Indian PIN code.';
      }
    }

    const billingParts = [flat, area, city, state].filter(Boolean);
    if (billingParts.length > 0 || pin) {
      compositeBillingAddress = billingParts.join(', ');
      if (pin) {
        compositeBillingAddress = compositeBillingAddress ? `${compositeBillingAddress} - ${pin}` : pin;
      }
    }

    // Shipping Address fields (when not same as billing)
    const isSame = input.shippingSameAsBilling !== false;
    if (!isSame) {
      const shipFlat = input.shippingFlatBuilding?.trim() || '';
      const shipArea = input.shippingAreaLocality?.trim() || '';
      const shipPin = input.shippingPincode?.trim() || '';
      const shipCity = input.shippingCity?.trim() || '';
      const shipState = input.shippingState?.trim() || '';

      if (shipFlat.length > 200) errors.shippingFlatBuilding = 'Shipping Flat Number cannot exceed 200 characters.';
      if (shipArea.length > 200) errors.shippingAreaLocality = 'Shipping Area cannot exceed 200 characters.';
      if (shipCity.length > 100) errors.shippingCity = 'Shipping City cannot exceed 100 characters.';
      if (shipState.length > 100) errors.shippingState = 'Shipping State cannot exceed 100 characters.';

      if (shipPin) {
        if (!/^[1-9]\d{5}$/.test(shipPin)) {
          errors.shippingPincode = 'Shipping PIN code must be a 6-digit Indian PIN code.';
        }
      }

      const shipParts = [shipFlat, shipArea, shipCity, shipState].filter(Boolean);
      if (shipParts.length > 0 || shipPin) {
        compositeShippingAddress = shipParts.join(', ');
        if (shipPin) {
          compositeShippingAddress = compositeShippingAddress ? `${compositeShippingAddress} - ${shipPin}` : shipPin;
        }
      }
    } else {
      compositeShippingAddress = compositeBillingAddress;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedPhone,
    cleanGstin,
    compositeBillingAddress,
    compositeShippingAddress,
    openingBalancePaise,
  };
}

export function buildCustomerEntity(
  partyId: string,
  businessId: string,
  name: string,
  validation: PartyValidationResult,
  addressValues: PartyAddressInput,
  isAddressExpanded: boolean,
  parentCustomerId?: string | null
): Customer {
  const now = new Date().toISOString();
  return {
    id: partyId,
    businessId,
    name: name.trim(),
    phone: validation.normalizedPhone,
    address: validation.compositeBillingAddress,
    email: null,
    notes: null,
    parentCustomerId: parentCustomerId || null,
    buildingNumber: isAddressExpanded ? addressValues.flatBuilding?.trim() || null : null,
    areaLocality: isAddressExpanded ? addressValues.areaLocality?.trim() || null : null,
    pincode: isAddressExpanded ? addressValues.pincode?.trim() || null : null,
    city: isAddressExpanded ? addressValues.city?.trim() || null : null,
    state: isAddressExpanded ? addressValues.state?.trim() || null : null,
    shippingSameAsBilling: isAddressExpanded ? addressValues.shippingSameAsBilling !== false : true,
    shippingAddress: isAddressExpanded ? validation.compositeShippingAddress : null,
    gstin: isAddressExpanded ? validation.cleanGstin : null,
    smsLanguage: 'English',
    smsEnabled: true,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  };
}

export function buildSupplierEntity(
  partyId: string,
  businessId: string,
  name: string,
  balanceType: 'YOU_GAVE' | 'YOU_GOT',
  validation: PartyValidationResult,
  addressValues: PartyAddressInput,
  isAddressExpanded: boolean
): Supplier {
  const now = new Date().toISOString();
  return {
    id: partyId,
    businessId,
    name: name.trim(),
    phone: validation.normalizedPhone,
    address: validation.compositeBillingAddress,
    email: null,
    notes: null,
    openingBalanceMinor: validation.openingBalancePaise,
    openingBalanceType: balanceType,
    buildingNumber: isAddressExpanded ? addressValues.flatBuilding?.trim() || null : null,
    areaLocality: isAddressExpanded ? addressValues.areaLocality?.trim() || null : null,
    pincode: isAddressExpanded ? addressValues.pincode?.trim() || null : null,
    city: isAddressExpanded ? addressValues.city?.trim() || null : null,
    state: isAddressExpanded ? addressValues.state?.trim() || null : null,
    shippingSameAsBilling: isAddressExpanded ? addressValues.shippingSameAsBilling !== false : true,
    shippingAddress: isAddressExpanded ? validation.compositeShippingAddress : null,
    gstin: isAddressExpanded ? validation.cleanGstin : null,
    smsLanguage: 'English',
    smsEnabled: true,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  };
}

