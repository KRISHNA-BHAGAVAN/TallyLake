import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEntrySmsMessage,
  buildReminderMessage,
  buildWhatsAppUrl,
  buildSmsUrl,
} from '../src/reminders';

describe('Feature F47: Multilingual buildEntrySmsMessage', () => {
  const baseEntry = {
    partyName: 'Sri Krishna Foods & Beverages',
    amountMinor: 10000, // Rs 100
    entryType: 'YOU_GAVE' as const,
    entryDate: '2026-10-25T13:27:00Z',
    totalBalanceMinor: 10000,
    businessName: 'Sri Krishna Foods',
  };

  it('generates English template matching Entry_or_Transaction_view.jpeg', () => {
    const msg = buildEntrySmsMessage({
      ...baseEntry,
      language: 'English',
    });

    assert.match(msg, /^Hi\. Entry added for Rs -100 on 25 Oct\. Total dues : Rs \+100\./m);
    assert.match(msg, /Check history: https:\/\/tallylake\.com\/t\/sri-krishna-foods-beverages/);
    assert.match(msg, /Thank you/);
    assert.match(msg, /Sri Krishna Foods/);
  });

  it('generates Hindi (हिन्दी) template accurately', () => {
    const msg = buildEntrySmsMessage({
      ...baseEntry,
      language: 'Hindi',
    });

    assert.match(msg, /^नमस्ते\. 25 Oct को रु -100 की प्रविष्टि जोड़ी गई। कुल बकाया : रु \+100।/m);
    assert.match(msg, /इतिहास देखें: https:\/\/tallylake\.com\/t\/sri-krishna-foods-beverages/);
    assert.match(msg, /धन्यवाद/);
    assert.match(msg, /Sri Krishna Foods/);
  });

  it('generates Hinglish template accurately', () => {
    const msg = buildEntrySmsMessage({
      ...baseEntry,
      language: 'Hinglish',
    });

    assert.match(msg, /^Hi\. 25 Oct ko Rs -100 ki entry add hui\. Total dues : Rs \+100\./m);
    assert.match(msg, /Check history: https:\/\/tallylake\.com\/t\/sri-krishna-foods-beverages/);
    assert.match(msg, /Thank you/);
    assert.match(msg, /Sri Krishna Foods/);
  });

  it('generates Telugu (తెలుగు) template matching sms-setting-preview.jpeg', () => {
    const msg = buildEntrySmsMessage({
      ...baseEntry,
      language: 'Telugu',
    });

    assert.match(msg, /హాయ్, 25 Octన రూ\. -100కి ఎంట్రీ చేయబడింది\./);
    assert.match(msg, /పూర్తి బాకీ: రూ\. \+100\./);
    assert.match(msg, /హిస్టరీ చూడండి: https:\/\/tallylake\.com\/t\/sri-krishna-foods-beverages/);
    assert.match(msg, /ధన్యవాదాలు/);
    assert.match(msg, /Sri Krishna Foods/);
  });

  it('handles YOU_GOT entry type (positive amount sign)', () => {
    const msg = buildEntrySmsMessage({
      partyName: 'Ramesh',
      amountMinor: 50000, // Rs 500
      entryType: 'YOU_GOT',
      entryDate: '2026-11-19T10:00:00Z',
      totalBalanceMinor: -20000, // advance / credit
      businessName: 'My Store',
      language: 'English',
    });

    assert.match(msg, /^Hi\. Entry added for Rs \+500 on 19 Nov\. Total dues : Rs -200\./m);
    assert.match(msg, /Check history: https:\/\/tallylake\.com\/t\/ramesh/);
  });

  it('cleans special characters from party slug in history URL', () => {
    const msg = buildEntrySmsMessage({
      partyName: '---Special %^&* Party ###---',
      amountMinor: 10000,
      entryType: 'YOU_GAVE',
      entryDate: '2026-11-19T00:00:00Z',
      totalBalanceMinor: 10000,
      businessName: 'My Store',
    });

    assert.match(msg, /https:\/\/tallylake\.com\/t\/special-party/);
  });
});

describe('Feature F47: Payment Reminder URLs', () => {
  it('builds WhatsApp URL with normalized 91 prefix for 10-digit Indian numbers', () => {
    const url = buildWhatsAppUrl('9876543210', 'Hello payment reminder');
    assert.match(url, /^https:\/\/wa\.me\/919876543210\?text=Hello%20payment%20reminder$/);
  });

  it('builds SMS URL with standard sms: scheme', () => {
    const url = buildSmsUrl('+919876543210', 'Test message');
    assert.match(url, /^sms:\+919876543210\?body=Test%20message$/);
  });
});
