import { Linking, Platform, Share } from 'react-native';
import { showMessage } from './messages';
import { folderLimitMessage, ReadOnlyError, normalizePhone, toEnDigits, toFaDigits } from '@kelid/core';

export function showFailure(error: unknown, title: string, detail = 'دوباره امتحان کنید.') {
  if (error instanceof ReadOnlyError) {
    notice('ثبت انجام نشد', error.folders ? folderLimitMessage(error.folders) : error.proOnly ? 'برای این قابلیت به اشتراک پرو نیاز دارید.' : error.fileLimit
      ? 'سقف ' + toFaDigits(error.fileLimit) + ' فایل تکمیل شده است. برای ثبت بیشتر اشتراک را ارتقا دهید.'
      : 'ثبت و ویرایش در دسترس نیست. وضعیت اشتراک دفتر را بررسی کنید.');
    return;
  }
  // متن خطای بومی ممکن است شماره یا اطلاعات فایل را داشته باشد.
  if (typeof __DEV__ !== 'undefined' && __DEV__) console.info(title, error instanceof Error ? error.name : '');
  notice(title, detail);
}

function notice(title: string, detail: string) {
  showMessage(title, detail, undefined, 'warning');
}

/** فقط بعد از موفقیت، فرم بسته شود یا پیام موفقیت بیاید. */
export async function runAction(work: () => unknown, failure: string, detail = 'دوباره امتحان کنید.'): Promise<boolean> {
  try {
    await work();
    return true;
  } catch (error) {
    showFailure(error, failure, detail);
    return false;
  }
}

async function contact(scheme: 'tel' | 'sms', phone: string) {
  const raw = toEnDigits(phone).trim();
  const number = normalizePhone(raw);
  if ((raw.startsWith('+') && !raw.startsWith('+98')) || !/^\+?[\d\s()-]+$/.test(raw) || !/^0\d{10}$/.test(number)) {
    notice('شماره درست نیست', 'شماره تلفن ثبت‌شده را بررسی کنید.');
    return;
  }

  const url = `${scheme}:${number}`;
  const title = scheme === 'tel' ? 'امکان تماس نیست' : 'پیامک باز نشد';
  const detail = `شماره را می‌توانید در گوشی وارد کنید.\n${toFaDigits(number)}`;
  try {
    // روی شبیه‌ساز آیفون باز کردن مستقیم تماس حتی با مدیریت خطا هشدار می‌دهد.
    if (Platform.OS === 'ios' && !(await Linking.canOpenURL(url))) {
      notice(title, detail);
      return;
    }
    // مقدار بازگشتی در تعریف تایپ void است، ولی پیاده‌سازی بومی گاهی false برمی‌گرداند.
    const opened: unknown = await Linking.openURL(url);
    if (opened === false) notice(title, detail);
  } catch (error) {
    showFailure(error, title, detail);
  }
}

export const callPhone = (phone: string) => contact('tel', phone);
export const sendSms = (phone: string) => contact('sms', phone);
export const shareText = (message: string, title?: string) => runAction(() => Share.share({ message, title }), 'پنجره اشتراک‌گذاری باز نشد');
