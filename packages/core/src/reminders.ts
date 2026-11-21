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

export type SmsLanguage =
  'en' | 'English' | 'hi' | 'Hindi' | 'हिन्दी' | 'hinglish' | 'Hinglish' | 'te' | 'Telugu' | 'తెలుగు';

export interface EntrySmsData {
  partyName: string;
  amountMinor: number;
  entryType: 'YOU_GAVE' | 'YOU_GOT';
  entryDate: string;
  totalBalanceMinor: number;
  businessName: string;
  language?: SmsLanguage | string;
}

/**
 * Builds standard SMS transaction alert text matching Khatabook Entry/Transaction view
 * across English, Hindi, Hinglish, and Telugu.
 */
export function buildEntrySmsMessage(params: EntrySmsData): string {
  const {
    partyName,
    amountMinor,
    entryType,
    entryDate,
    totalBalanceMinor,
    businessName,
    language = 'English',
  } = params;
  const isGave = entryType === 'YOU_GAVE';
  const amountRupees = Math.round(amountMinor / 100);
  const totalRupees = Math.round(Math.abs(totalBalanceMinor) / 100);

  const d = new Date(entryDate);
  const day = isNaN(d.getDate()) ? new Date().getDate() : d.getDate();
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const monthName = isNaN(d.getMonth()) ? months[new Date().getMonth()] : months[d.getMonth()];
  const dateFormatted = `${day} ${monthName}`;

  const amountSign = isGave ? `-${amountRupees}` : `+${amountRupees}`;
  const totalSign = totalBalanceMinor >= 0 ? `+${totalRupees}` : `-${totalRupees}`;

  const cleanPartySlug =
    encodeURIComponent(
      partyName
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
    ).replace(/^-+|-+$/g, '') || 'party';
  const historyUrl = `https://tallylake.com/t/${cleanPartySlug}`;

  const lang = (language || 'English').toLowerCase().trim();

  if (lang === 'hi' || lang === 'hindi' || lang === 'हिन्दी') {
    return [
      `नमस्ते. ${dateFormatted} को रु ${amountSign} की प्रविष्टि जोड़ी गई। कुल बकाया : रु ${totalSign}।`,
      `इतिहास देखें: ${historyUrl}`,
      `धन्यवाद`,
      businessName,
    ].join('\n');
  }

  if (lang === 'hinglish') {
    return [
      `Hi. ${dateFormatted} ko Rs ${amountSign} ki entry add hui. Total dues : Rs ${totalSign}.`,
      `Check history: ${historyUrl}`,
      `Thank you`,
      businessName,
    ].join('\n');
  }

  if (lang === 'te' || lang === 'telugu' || lang === 'తెలుగు') {
    return [
      `హాయ్, ${dateFormatted}న రూ. ${amountSign}కి ఎంట్రీ చేయబడింది.`,
      `పూర్తి బాకీ: రూ. ${totalSign}.`,
      `హిస్టరీ చూడండి: ${historyUrl}`,
      `ధన్యవాదాలు`,
      businessName,
    ].join('\n');
  }

  // Default: English matching Entry_or_Transaction_view.jpeg
  return [
    `Hi. Entry added for Rs ${amountSign} on ${dateFormatted}. Total dues : Rs ${totalSign}.`,
    `Check history: ${historyUrl}`,
    `Thank you`,
    businessName,
  ].join('\n');
}
