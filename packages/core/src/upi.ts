import { paiseToRupees } from './currency';

export interface UpiIntentParams {
  upiId: string;
  payeeName: string;
  amountMinor?: number;
  transactionNote?: string;
  referenceId?: string;
}

/**
 * Builds standard NPCI UPI intent URI (e.g. upi://pay?pa=...)
 * which can be rendered as a QR code or opened by UPI apps.
 */
export function buildUpiUri(params: UpiIntentParams): string {
  const { upiId, payeeName, amountMinor, transactionNote, referenceId } = params;

  const url = new URL('upi://pay');
  url.searchParams.set('pa', upiId.trim());
  url.searchParams.set('pn', payeeName.trim());
  url.searchParams.set('cu', 'INR');

  if (amountMinor && amountMinor > 0) {
    const rupees = paiseToRupees(amountMinor).toFixed(2);
    url.searchParams.set('am', rupees);
  }

  if (transactionNote) {
    url.searchParams.set('tn', transactionNote.slice(0, 80));
  }

  if (referenceId) {
    url.searchParams.set('tr', referenceId.slice(0, 35));
  }

  return url.toString();
}
