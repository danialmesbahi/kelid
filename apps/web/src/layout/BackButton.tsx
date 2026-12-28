import type { CSSProperties } from 'react';
import { Icon } from '@kelid/ui';
import { useCanGoBack, useGoBack } from './useGoBack';

/**
 * «برگشت» فقط وقتی کاربر از جای دیگری در خود برنامه به این صفحه آمده؛
 * صفحه‌ای که مستقیم با نشانی باز شده قبلی ندارد و دکمه هم نمی‌گیرد (خواست مهدی).
 */
export function BackButton({ fallback, style, className = 'btn btn-back' }: { fallback: string; style?: CSSProperties; className?: string }) {
  const can = useCanGoBack();
  const goBack = useGoBack();
  if (!can) return null;
  return (
    <button type="button" className={className} onClick={() => goBack(fallback)} style={style}>
      <Icon name="back" size="s" />
      برگشت
    </button>
  );
}

/** فرم‌های تمام‌صفحه راه بیرون لازم دارند: با تاریخچه «برگشت»، بی آن «بستن» که به `fallback` می‌رود. */
export function FormExit({ fallback }: { fallback: string }) {
  const can = useCanGoBack();
  const goBack = useGoBack();
  return (
    <button type="button" className="btn btn-back" onClick={() => goBack(fallback)}>
      <Icon name={can ? 'back' : 'x'} size="s" />
      {can ? 'برگشت' : 'بستن'}
    </button>
  );
}
