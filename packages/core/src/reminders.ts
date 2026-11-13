import { formatINR } from './currency';

export interface ReminderData {
  businessName: string;
  customerName: string;
  amountMinor: number;
  dueDate?: string | null;
  upiId?: string | null;
  locale?: 'en' | 'te';
}

/**
 * Generates customer payment reminder text in English or Telugu.
 */
export function buildReminderMessage(data: ReminderData): string {
  const { businessName, customerName, amountMinor, dueDate, upiId, locale = 'en' } = data;

  const formattedAmount = formatINR(amountMinor);

  if (locale === 'te') {
    // Telugu template
    let msg = `నమస్కారం ${customerName} గారు,\n\n`;
    msg += `${businessName} వద్ద మీ చెల్లించవలసిన బకాయి మొత్తం: ${formattedAmount}.\n`;
    if (dueDate) {
      msg += `గడువు తేదీ: ${dueDate}.\n`;
    }
    if (upiId) {
      msg += `మీరు UPI ద్వారా చెల్లించవచ్చు: ${upiId}\n`;
    }
    msg += `దయచేసి వీలైనంత త్వరగా చెల్లించగలరు.\nధన్యవాదాలు!`;
    return msg;
  }

  // English template
  let msg = `Dear ${customerName},\n\n`;
  msg += `Your outstanding payment due to ${businessName} is ${formattedAmount}.\n`;
  if (dueDate) {
    msg += `Due Date: ${dueDate}.\n`;
  }
  if (upiId) {
    msg += `You can pay via UPI: ${upiId}\n`;
  }
  msg += `Please make the payment at your earliest convenience.\nThank you!`;
  return msg;
}

/**
 * Creates a WhatsApp deep link URL to open customer's chat with prefilled text.
 */
export function buildWhatsAppUrl(phone: string, message: string): string {
  // Strip non-numeric chars except leading +
  const cleanPhone = phone.replace(/[^0-9]/g, '');
  // If Indian number without country code (10 digits), prepend 91
  const fullPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
  const encodedText = encodeURIComponent(message);
  return `https://wa.me/${fullPhone}?text=${encodedText}`;
}

/**
 * Creates an SMS intent URI.
 */
export function buildSmsUrl(phone: string, message: string): string {
  const cleanPhone = phone.replace(/[^0-9+]/g, '');
  const encodedBody = encodeURIComponent(message);
  // Compatible with Android SMS intent
  return `sms:${cleanPhone}?body=${encodedBody}`;
}
