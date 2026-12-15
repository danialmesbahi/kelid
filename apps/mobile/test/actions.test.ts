import { beforeEach, describe, expect, it, vi } from 'vitest';
import { showMessage } from '../src/messages';
import { Linking, Share } from 'react-native';
import { callPhone, runAction, sendSms, shareText } from '../src/actions';

const openURL = vi.hoisted(() => vi.fn<(url: string) => Promise<boolean | void>>());

vi.mock('../src/messages', () => ({ showMessage: vi.fn() }));
vi.mock('react-native', () => ({
  Linking: { canOpenURL: vi.fn(), openURL },
  Platform: { OS: 'ios' },
  Share: { share: vi.fn() },
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(Linking.canOpenURL).mockResolvedValue(true);
  openURL.mockResolvedValue(undefined);
});

describe('تماس و پیامک', () => {
  it('شماره‌های فارسی، پیش‌شمارهٔ ایران و تلفن ثابت را آماده می‌کند', async () => {
    await callPhone('+۹۸ (۹۱۲) ۱۲۳-۴۵۶۷');
    await sendSms('٠٩١٢١٢٣٤٥٦٧');
    await callPhone('021 12345678');
    expect(openURL.mock.calls).toEqual([['tel:09121234567'], ['sms:09121234567'], ['tel:02112345678']]);
    expect(showMessage).not.toHaveBeenCalled();
  });

  it.each(['', '123', '+9121234567', '09121234567#', '09121234567?body=test', '*09121234567'])('شمارهٔ نامعتبر را باز نمی‌کند (%s)', async (value) => {
    await callPhone(value);
    expect(Linking.canOpenURL).not.toHaveBeenCalled();
    expect(Linking.openURL).not.toHaveBeenCalled();
    expect(showMessage).toHaveBeenCalledOnce();
  });

  it('وقتی دستگاه امکان تماس ندارد شماره را نشان می‌دهد', async () => {
    vi.mocked(Linking.canOpenURL).mockResolvedValue(false);
    await callPhone('09121234567');
    expect(Linking.openURL).not.toHaveBeenCalled();
    expect(showMessage).toHaveBeenCalledWith('امکان تماس نیست', expect.stringContaining('۰۹۱۲۱۲۳۴۵۶۷'), undefined, 'warning');
  });

  it('خطای بررسی قابلیت دستگاه را مدیریت می‌کند', async () => {
    vi.mocked(Linking.canOpenURL).mockRejectedValue(new Error('unavailable'));
    await sendSms('09121234567');
    expect(Linking.openURL).not.toHaveBeenCalled();
    expect(showMessage).toHaveBeenCalledOnce();
  });

  it.each([callPhone, sendSms])('رد شدن درخواست یا پاسخ منفی سیستم را مدیریت می‌کند', async (open) => {
    openURL.mockRejectedValueOnce(new Error('Unable to open URL')).mockResolvedValueOnce(false);
    await open('09121234567');
    await open('09121234567');
    expect(showMessage).toHaveBeenCalledTimes(2);
  });
});

it('لغو اشتراک‌گذاری عادی است و خطای اجرا پیام دارد', async () => {
  vi.mocked(Share.share).mockResolvedValueOnce({ action: 'dismissedAction' }).mockRejectedValueOnce(new Error());
  await shareText('آزمایش');
  expect(showMessage).not.toHaveBeenCalled();
  await shareText('آزمایش');
  expect(showMessage).toHaveBeenCalledOnce();
});

it('موفقیت ثبت را فقط بعد از پایان عملیات اعلام می‌کند', async () => {
  expect(await runAction(() => Promise.resolve(), 'ثبت نشد')).toBe(true);
  expect(await runAction(() => Promise.reject(new Error()), 'ثبت نشد')).toBe(false);
  expect(
    await runAction(() => {
      throw new Error();
    }, 'ثبت نشد'),
  ).toBe(false);
  expect(showMessage).toHaveBeenCalledTimes(2);
});
