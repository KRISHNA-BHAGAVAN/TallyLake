import type { OtpPurpose } from '@tally-lake/contracts';
import { getAuthChannel } from './auth-config';

export interface OtpMessageOptions {
  purpose?: OtpPurpose;
  expiresInMinutes?: number;
}

export interface IOtpDeliveryProvider {
  readonly channel: 'WHATSAPP' | 'EMAIL' | 'DEV';
  sendOtp(
    recipient: string,
    otp: string,
    options?: OtpMessageOptions
  ): Promise<{ success: boolean; error?: string; isMock?: boolean }>;
}

/** Human-readable action for the message body, per OTP purpose. */
export function describeOtpPurpose(purpose: OtpPurpose | undefined): string {
  return purpose === 'RESET_PASSWORD'
    ? 'reset your Tally Lake password'
    : 'verify your Tally Lake account';
}

/**
 * Meta WhatsApp Cloud API Provider
 * STRICTLY for delivering authentication OTPs only.
 */
export class MetaWhatsAppOtpProvider implements IOtpDeliveryProvider {
  readonly channel = 'WHATSAPP';

  constructor(
    private phoneNumberId: string,
    private accessToken: string,
    private apiVersion: string = 'v21.0'
  ) {}

  async sendOtp(
    phone: string,
    otp: string,
    options: OtpMessageOptions = {}
  ): Promise<{ success: boolean; error?: string }> {
    const minutes = options.expiresInMinutes ?? 5;
    // Clean recipient phone
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    const recipient = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

    const url = `https://graph.facebook.com/${this.apiVersion}/${this.phoneNumberId}/messages`;

    const body = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipient,
      type: 'text',
      text: {
        preview_url: false,
        body: `${otp} is your code to ${describeOtpPurpose(options.purpose)}. It expires in ${minutes} minutes. Do not share this code with anyone.`,
      },
    };

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const errorData = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        return {
          success: false,
          error: `Meta WhatsApp API error: ${JSON.stringify(errorData)}`,
        };
      }

      return { success: true };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to reach Meta WhatsApp API',
      };
    }
  }
}

/**
 * Brevo Transactional Email Provider
 * Delivers authentication OTPs via official Brevo REST API.
 */
export class BrevoEmailOtpProvider implements IOtpDeliveryProvider {
  readonly channel = 'EMAIL';

  constructor(
    private apiKey: string,
    private senderEmail: string = 'krishkarri35@gmail.com',
    private senderName: string = 'TallyLake'
  ) {}

  async sendOtp(
    email: string,
    otp: string,
    options: OtpMessageOptions = {}
  ): Promise<{ success: boolean; error?: string }> {
    const minutes = options.expiresInMinutes ?? 5;
    const action = describeOtpPurpose(options.purpose);
    const url = 'https://api.brevo.com/v3/smtp/email';
    const body = {
      sender: {
        name: this.senderName,
        email: this.senderEmail,
      },
      to: [{ email: email.trim() }],
      subject:
        options.purpose === 'RESET_PASSWORD'
          ? `Reset your Tally Lake password: ${otp}`
          : `Your Tally Lake verification code: ${otp}`,
      htmlContent: `<!DOCTYPE html>
<html>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
  <div style="background-color: #1e3a8a; padding: 20px; text-align: center; border-radius: 8px 8px 0 0;">
    <h1 style="color: white; margin: 0; font-size: 24px;">Tally Lake</h1>
  </div>
  <div style="padding: 24px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px;">
    <h2 style="color: #1e293b; margin-top: 0;">Verification Code</h2>
    <p>Use the following 6-digit code to ${action}:</p>
    <div style="background-color: #f1f5f9; padding: 16px; border-radius: 8px; text-align: center; margin: 24px 0;">
      <span style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #1e3a8a;">${otp}</span>
    </div>
    <p style="font-size: 14px; color: #64748b;">This code expires in ${minutes} minutes. If you did not request this code, you can safely ignore this email.</p>
    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
    <p style="font-size: 12px; color: #94a3b8; text-align: center;">Tally Lake &bull; Cloud Ledger & Business Books</p>
  </div>
</body>
</html>`,
    };

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'api-key': this.apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const errorData = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        return {
          success: false,
          error: `Brevo API error (${res.status}): ${JSON.stringify(errorData)}`,
        };
      }

      return { success: true };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to reach Brevo Email API',
      };
    }
  }
}

/**
 * Fallback / Dev Mock OTP provider
 */
export class DevMockOtpProvider implements IOtpDeliveryProvider {
  readonly channel = 'DEV';

  async sendOtp(
    recipient: string,
    otp: string,
    options: OtpMessageOptions = {}
  ): Promise<{ success: boolean; isMock?: boolean }> {
    console.log(
      `[DEV OTP DELIVERY] To: ${recipient} | Purpose: ${options.purpose ?? 'SIGNUP'} | OTP: ${otp}`
    );
    return { success: true, isMock: true };
  }
}

export function createOtpProvider(env: {
  AUTH_OTP_CHANNEL?: string;
  BREVO_API_KEY?: string;
  BREVO_SENDER_EMAIL?: string;
  BREVO_SENDER_NAME?: string;
  META_WHATSAPP_PHONE_NUMBER_ID?: string;
  META_WHATSAPP_ACCESS_TOKEN?: string;
  META_WHATSAPP_API_VERSION?: string;
}): IOtpDeliveryProvider {
  const channel = getAuthChannel(env);

  if (channel === 'EMAIL' && env.BREVO_API_KEY) {
    return new BrevoEmailOtpProvider(
      env.BREVO_API_KEY,
      env.BREVO_SENDER_EMAIL,
      env.BREVO_SENDER_NAME
    );
  }

  if (env.META_WHATSAPP_PHONE_NUMBER_ID && env.META_WHATSAPP_ACCESS_TOKEN) {
    return new MetaWhatsAppOtpProvider(
      env.META_WHATSAPP_PHONE_NUMBER_ID,
      env.META_WHATSAPP_ACCESS_TOKEN,
      env.META_WHATSAPP_API_VERSION || 'v21.0'
    );
  }

  return new DevMockOtpProvider();
}
