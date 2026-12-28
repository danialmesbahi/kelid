import { folderLimitMessage, toFaDigits } from '@kelid/core';
import { useCallback } from 'react';
import { ReadOnlyError } from '../billing/readOnly';
import { useToast } from './Toasts';

// متن خام SQLite و مسیر فایل ممکن است اطلاعات کاربر را داشته باشد.
export function writeError(error: unknown): string {
  if (error instanceof ReadOnlyError && error.folders) return folderLimitMessage(error.folders);
  if (error instanceof ReadOnlyError && error.proOnly) return 'برای این قابلیت به اشتراک پرو نیاز دارید.';
  if (error instanceof ReadOnlyError && error.fileLimit) return `اشتراک شما تا ${toFaDigits(error.fileLimit)} ثبت فایل دارد. برای ثبت بیشتر، اشتراک را ارتقا دهید.`;
  if (error instanceof ReadOnlyError) return 'اشتراک دفتر در حالت فقط خواندنی است.';
  if (error instanceof Error && /^(فایل|معامله|قرار|مشتری) پیدا نشد$/.test(error.message)) return error.message;
  return 'تغییرات ذخیره نشد. فضای خالی دستگاه را بررسی کنید و دوباره امتحان کنید.';
}

/** اعلان موفقیت و بستن فرم فقط پس از ثبت تغییر. پیام پایان اشتراک را خود برنامه می‌دهد. */
export function useWrite() {
  const toast = useToast();
  return useCallback(
    async (run: () => Promise<unknown>) => {
      try {
        await run();
        return true;
      } catch (error) {
        if (!(error instanceof ReadOnlyError)) toast(writeError(error), undefined, 'warn');
        return false;
      }
    },
    [toast],
  );
}
