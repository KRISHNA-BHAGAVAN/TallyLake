export interface IOtpDeliveryProvider {
  sendOtp(phone: string, otp: string): Promise<{ success: boolean; error?: string }>;
}

/**
 * Meta WhatsApp Cloud API Test Number Provider
 * STRICTLY for delivering authentication OTPs only.
 * Up to 5 approved test recipients.
 */
export class MetaWhatsAppOtpProvider implements IOtpDeliveryProvider {
  constructor(
    private phoneNumberId: string,
    private accessToken: string,
    private apiVersion: string = 'v21.0'
  ) {}

  async sendOtp(phone: string, otp: string): Promise<{ success: boolean; error?: string }> {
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
        body: `Your Tally Lake verification code is: ${otp}. It expires in 5 minutes. Do not share this code with anyone.`,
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
 * Fallback / Dev Mock OTP provider for when WhatsApp API tokens are not yet set
 */
export class DevMockOtpProvider implements IOtpDeliveryProvider {
  async sendOtp(phone: string, otp: string): Promise<{ success: boolean }> {
    // In dev mode when credentials aren't set, log to console for testing
    console.log(`[DEV OTP DELIVERY] To: ${phone} | OTP: ${otp}`);
    return { success: true };
  }
}

export function createOtpProvider(env: {
  META_WHATSAPP_PHONE_NUMBER_ID?: string;
  META_WHATSAPP_ACCESS_TOKEN?: string;
  META_WHATSAPP_API_VERSION?: string;
}): IOtpDeliveryProvider {
  if (env.META_WHATSAPP_PHONE_NUMBER_ID && env.META_WHATSAPP_ACCESS_TOKEN) {
    return new MetaWhatsAppOtpProvider(
      env.META_WHATSAPP_PHONE_NUMBER_ID,
      env.META_WHATSAPP_ACCESS_TOKEN,
      env.META_WHATSAPP_API_VERSION || 'v21.0'
    );
  }
  return new DevMockOtpProvider();
}
