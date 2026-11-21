import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  getActiveSimCards,
  sendDirectSms,
  setMockSimCards,
  setMockSendSmsResult,
  isTelephonyNativeAvailable,
  requestTelephonyPermissions,
} from '../../apps/mobile/modules/tallylake-telephony';
import {
  getSmsSettings,
  saveSmsSettings,
  syncDeviceSimCards,
  dispatchTransactionSms,
  resetMockSmsService,
  DEFAULT_SMS_SETTINGS,
} from '../../apps/mobile/src/services/sms';
import { getDemoContacts } from '../../apps/mobile/src/services/contacts';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import { initDatabase, resetDbInstance } from '../../apps/mobile/src/db/sqlite';

describe('Telephony, Multi-SIM Detection & Direct SMS Service', () => {
  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
    resetMockSmsService();
    setMockSimCards(null);
    setMockSendSmsResult(null);
  });

  describe('1. Native Telephony Module: SIM Detection & Direct SMS', () => {
    it('isTelephonyNativeAvailable returns false in test environment safely', () => {
      assert.equal(isTelephonyNativeAvailable(), false);
    });

    it('returns empty array when no mock or native SIM cards available', async () => {
      const sims = await getActiveSimCards();
      assert.deepEqual(sims, []);
    });

    it('returns active SIM cards when detected/mocked', async () => {
      setMockSimCards([
        {
          slotIndex: 0,
          subscriptionId: 1,
          carrierName: 'Jio 4G',
          displayName: 'SIM 1',
          countryIso: 'in',
        },
        {
          slotIndex: 1,
          subscriptionId: 2,
          carrierName: 'Airtel 5G',
          displayName: 'SIM 2',
          countryIso: 'in',
        },
      ]);

      const sims = await getActiveSimCards();
      assert.equal(sims.length, 2);
      assert.equal(sims[0].carrierName, 'Jio 4G');
      assert.equal(sims[0].subscriptionId, 1);
      assert.equal(sims[1].carrierName, 'Airtel 5G');
      assert.equal(sims[1].subscriptionId, 2);
    });

    it('sends direct SMS with phone and subscription ID', async () => {
      setMockSendSmsResult({ success: true });
      const res = await sendDirectSms({
        phoneNumber: '+919876543210',
        message: 'Payment received ₹500',
        subscriptionId: 1,
      });
      assert.equal(res.success, true);
    });

    it('handles direct SMS error gracefully', async () => {
      setMockSendSmsResult({ success: false, error: 'Carrier network busy' });
      const res = await sendDirectSms({
        phoneNumber: '+919876543210',
        message: 'Test message',
      });
      assert.equal(res.success, false);
      assert.equal(res.error, 'Carrier network busy');
    });

    it('handles requestTelephonyPermissions on non-android', async () => {
      const granted = await requestTelephonyPermissions();
      assert.equal(typeof granted, 'boolean');
    });
  });

  describe('2. SMS Settings Persistence with Multi-SIM SubIDs', () => {
    it('persists and retrieves sub IDs alongside carrier names', async () => {
      await saveSmsSettings({
        preferredSimSlot: 2,
        preferredSubId: 102,
        sim1Carrier: 'Sim 1 (Jio)',
        sim1SubId: 101,
        sim2Carrier: 'Sim 2 (Airtel)',
        sim2SubId: 102,
      });

      const s = await getSmsSettings();
      assert.equal(s.preferredSimSlot, 2);
      assert.equal(s.preferredSubId, 102);
      assert.equal(s.sim1Carrier, 'Sim 1 (Jio)');
      assert.equal(s.sim1SubId, 101);
      assert.equal(s.sim2Carrier, 'Sim 2 (Airtel)');
      assert.equal(s.sim2SubId, 102);
    });

    it('dispatchTransactionSms integrates with direct SMS when available', async () => {
      setMockSendSmsResult({ success: true });
      const res = await dispatchTransactionSms({
        phone: '9876543210',
        message: 'Entry update ₹100',
        simSlot: 1,
        subscriptionId: 101,
      });
      assert.equal(res.success, true);
    });
  });

  describe('3. Demo Contacts for Development Fallback', () => {
    it('getDemoContacts returns formatted contacts with valid Indian numbers', () => {
      const demos = getDemoContacts();
      assert.ok(demos.length >= 4, 'Should provide at least 4 realistic demo contacts');
      for (const d of demos) {
        assert.ok(d.id, 'Demo contact must have ID');
        assert.ok(d.name, 'Demo contact must have name');
        assert.ok(d.phoneNumber?.startsWith('+91'), 'Demo contact number must be Indian (+91)');
      }
    });
  });

  describe('4. Hardware SIM Detection & Single-SIM Sync Invariants', () => {
    it('DEFAULT_SMS_SETTINGS uses neutral names without mock brands', () => {
      assert.equal(DEFAULT_SMS_SETTINGS.sim1Carrier, 'SIM 1');
      assert.equal(DEFAULT_SMS_SETTINGS.sim2Carrier, 'SIM 2');
    });

    it('syncDeviceSimCards auto-detects single-SIM: activates Slot 1, marks Slot 2 as No SIM Card, pins preferred slot 1', async () => {
      // Simulate real user phone: only 1 SIM card present (e.g. Jio in slot 0)
      setMockSimCards([
        {
          slotIndex: 0,
          subscriptionId: 10,
          carrierName: 'Jio 4G',
          displayName: 'Jio',
          countryIso: 'in',
        },
      ]);

      const synced = await syncDeviceSimCards();
      assert.ok(synced, 'Sync should succeed');
      assert.equal(synced.sim1Carrier, 'Jio 4G');
      assert.equal(synced.sim1SubId, 10);
      assert.equal(synced.sim2Carrier, 'No SIM Card');
      assert.equal(synced.preferredSimSlot, 1);
      assert.equal(synced.preferredSubId, 10);

      // Verify persistent in SQLite local_settings table
      const retrieved = await getSmsSettings();
      assert.equal(retrieved.sim1Carrier, 'Jio 4G');
      assert.equal(retrieved.sim2Carrier, 'No SIM Card');
      assert.equal(retrieved.preferredSimSlot, 1);
    });

    it('syncDeviceSimCards auto-detects dual-SIM: activates both slots', async () => {
      setMockSimCards([
        {
          slotIndex: 0,
          subscriptionId: 21,
          carrierName: 'Jio 5G',
          displayName: 'Jio',
          countryIso: 'in',
        },
        {
          slotIndex: 1,
          subscriptionId: 22,
          carrierName: 'Airtel 5G',
          displayName: 'Airtel',
          countryIso: 'in',
        },
      ]);

      const synced = await syncDeviceSimCards();
      assert.ok(synced, 'Sync should succeed');
      assert.equal(synced.sim1Carrier, 'Jio 5G');
      assert.equal(synced.sim1SubId, 21);
      assert.equal(synced.sim2Carrier, 'Airtel 5G');
      assert.equal(synced.sim2SubId, 22);
    });

    it('syncDeviceSimCards returns null when no SIM cards present', async () => {
      setMockSimCards([]);
      const synced = await syncDeviceSimCards();
      assert.equal(synced, null);
    });
  });
});
