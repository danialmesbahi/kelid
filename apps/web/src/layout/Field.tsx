import type { InputHTMLAttributes } from 'react';
import { Icon } from '@kelid/ui';
import { normalizePhone, toEnDigits } from '@kelid/core';

/** نشان فیلد ضروری کنار نام آن. */
export function Req() {
  return (
    <span className="req" title="ضروری" aria-hidden="true">
      *
    </span>
  );
}

/** پیام خطای خود بوملک زیر فیلد، به جای پیام انگلیسی مرورگر. */
export function FieldError({ id, text }: { id: string; text?: string }) {
  if (!text) return null;
  return (
    <span id={id} className="ferr" role="alert">
      <Icon name="warn" size="s" />
      {text}
    </span>
  );
}

/** فیلد عددی: فقط رقم (فارسی یا انگلیسی) وارد می‌شود و انگلیسی نشان داده می‌شود؛ حرف و نشانه اصلاً جا نمی‌گیرد. */
export function onlyDigits(s: string, max = 15): string {
  return toEnDigits(s).replace(/\D/g, '').slice(0, max);
}

/**
 * فیلد عدد اعشاری (مثل متراژ «۸۵٫۵»): رقم و یک ممیز. ممیز فارسی «٫»، «/»، ویرگول و نقطه همه نقطه می‌شوند
 * و بعد از ممیز حداکثر دو رقم جا می‌گیرد.
 */
export function onlyDecimal(s: string, maxInt = 6, maxFrac = 2): string {
  const t = toEnDigits(s).replace(/[٫/,،]/g, '.').replace(/[^\d.]/g, '');
  const dot = t.indexOf('.');
  if (dot < 0) return t.slice(0, maxInt);
  const int = t.slice(0, dot).slice(0, maxInt);
  return `${int || '0'}.${t.slice(dot + 1).replace(/\./g, '').slice(0, maxFrac)}`;
}

/**
 * شمارهٔ تلفن: فقط رقم، حداکثر ۱۱ تا. شماره‌ای که با ۹۸+ چسبانده شود ۰۹… می‌شود
 * و اگر کسی صفر اول را ننوشت (۹۱۲…) خودش گذاشته می‌شود.
 */
export function phoneDigits(s: string): string {
  let d = onlyDigits(s, 14);
  if (d.startsWith('0098') || (d.startsWith('98') && d.length >= 12)) d = normalizePhone(d);
  else if (d && !d.startsWith('0')) d = `0${d}`;
  return d.slice(0, 11);
}

/** نوشتار معمول شماره: موبایل «0912 345 6789»، ثابت با کد شهر «021 1234 5678». */
export function phoneText(d: string): string {
  const cut = d.startsWith('09') ? [4, 7] : d.startsWith('0') ? [3, 7] : [];
  let out = d;
  for (const at of [...cut].reverse()) if (out.length > at) out = `${out.slice(0, at)} ${out.slice(at)}`;
  return out;
}

/**
 * فیلد شماره تلفن: صفحه‌کلید شماره، رقم انگلیسی، فاصله‌های معمول همان وقت نوشتن.
 * مقدار بیرونی فقط رقم است؛ نشانگر نوشتن بعد از هر تغییر سر جای خودش می‌ماند.
 */
export function PhoneInput({ value, onChange, className = '', ...rest }: { value: string; onChange: (digits: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode'>) {
  return (
    <input
      {...rest}
      className={`fld num ${className}`}
      type="tel"
      inputMode="tel"
      autoComplete={rest.autoComplete ?? 'off'}
      placeholder={rest.placeholder ?? '0912 345 6789'}
      style={{ direction: 'ltr', textAlign: 'right', ...rest.style }}
      value={phoneText(value)}
      onChange={(e) => {
        const el = e.currentTarget;
        const raw = el.value;
        const caret = el.selectionStart ?? raw.length;
        const typed = onlyDigits(raw, 14);
        let before = onlyDigits(raw.slice(0, caret), 14).length;
        let d = phoneDigits(raw);
        // صفری که خودمان اول شماره گذاشتیم یک رقم به پیش از نشانگر اضافه می‌کند
        if (typed && typed[0] !== '0' && !typed.startsWith('98')) before += 1;
        // فقط فاصله پاک شد: رقم پیش از آن پاک شود، وگرنه دکمهٔ پاک کردن گیر می‌کند
        if (d === value && raw.length < phoneText(value).length && before > 0) {
          d = value.slice(0, before - 1) + value.slice(before);
          before -= 1;
        }
        onChange(d);
        requestAnimationFrame(() => {
          if (document.activeElement !== el) return;
          const text = phoneText(d);
          let pos = 0;
          for (let n = 0; pos < text.length && n < before; pos++) if (text[pos] !== ' ') n++;
          el.setSelectionRange(pos, pos);
        });
      }}
    />
  );
}

const groupFmt = new Intl.NumberFormat('en-US');

/** «28,000,000,000» برای فیلد مبلغ؛ در فیلدها رقم انگلیسی است، بیرون از فیلد همان فارسی. */
export const amountText = (n?: number) => (n ? groupFmt.format(n) : '');

/** مبلغ: فقط رقم، با جداکنندهٔ هزارگان همان وقت نوشتن تا صفرها اشتباه شمرده نشوند. */
export function onlyAmount(s: string): string {
  const d = toEnDigits(s).replace(/\D/g, '').replace(/^0+/, '').slice(0, 15);
  return d ? amountText(Number(d)) : '';
}
