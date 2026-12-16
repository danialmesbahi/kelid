import type { Config } from '../config';

/** هر سرویس پیامکی پشت همین رابط است؛ عوض کردنش به مسیرها دست نمی‌زند. */
export interface SmsSender {
  sendOtp(phone: string, code: string): Promise<void>;
}

export function smsSender(config: Config['sms'], fetchFn: typeof fetch = fetch): SmsSender {
  switch (config.provider) {
    case 'faraz':
      return new FarazSms(config, fetchFn);
    case 'kavenegar':
      return new KavenegarSms(config.apiKey, config.template, fetchFn);
    case 'disabled':
      return { sendOtp: async () => { throw new Error('sms disabled'); } };
  }
}

/** فراز شناسهٔ الگو را در code و کد ورود را در متغیر %code% می‌گیرد. */
export class FarazSms implements SmsSender {
  constructor(
    private readonly config: Extract<Config['sms'], { provider: 'faraz' }>,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async sendOtp(phone: string, code: string) {
    const { apiKey, patternCode, lineNumber } = this.config;
    let response: Response;
    try {
      response = await this.fetchFn('https://api.iranpayamak.com/ws/v1/sms/pattern', {
        method: 'POST',
        redirect: 'error',
        headers: { 'Api-Key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ code: patternCode, recipient: phone, attributes: { code }, line_number: lineNumber, number_format: 'english' }),
        signal: AbortSignal.timeout(8_000),
      });
    } catch {
      // متن خطا یا پاسخ سرویس ممکن است حاوی اطلاعات احراز هویت باشد.
      throw new Error('faraz: network error');
    }
    if (!response.ok) throw new Error(`faraz: HTTP ${response.status}`);
    const result: unknown = await response.json().catch(() => null);
    if (!result || typeof result !== 'object' || !('status' in result) || result.status !== 'success') throw new Error('faraz: SMS not accepted');
  }
}

/** کاوه‌نگار، با قالب تأییدشدهٔ «verify/lookup» (سریع‌ترین مسیر و بدون محدودیت متن تبلیغاتی). */
export class KavenegarSms implements SmsSender {
  constructor(
    private readonly apiKey: string,
    private readonly template: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async sendOtp(phone: string, code: string) {
    const url = `https://api.kavenegar.com/v1/${encodeURIComponent(this.apiKey)}/verify/lookup.json`;
    const res = await this.fetchFn(url, {
      method: 'POST',
      redirect: 'error',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ receptor: phone, token: code, template: this.template }),
      signal: AbortSignal.timeout(8_000),
    }).catch(() => { throw new Error('kavenegar: network error'); });
    // پیام خطا کلید API را در آدرس دارد؛ فقط کد وضعیت گزارش می‌شود.
    if (!res.ok) throw new Error(`kavenegar: HTTP ${res.status}`);
    const result = await res.json().catch(() => null) as { return?: { status?: number } } | null;
    if (result?.return?.status !== 200) throw new Error('kavenegar: SMS not accepted');
  }
}
