import type { CSSProperties, ReactNode } from 'react';
import type { DealType, PropertyKind } from '@kelid/core';
import { formatPlaque } from '@kelid/core';
import { iconPaths, type IconName } from './icons';
import logoUrl from './logo.svg';
import { CoverArt } from './art';

/** نشانی فایل نشان بوملک؛ برای جاهایی که باید روی بوم کشیده شود (کارت تصویری فایل). */
export const logoSrc: string = logoUrl;

export function Icon({ name, size = 'm', thick = false, className = '' }: { name: IconName; size?: 's' | 'm' | 'l'; thick?: boolean; className?: string }) {
  const cls = ['ic', size === 's' ? 's' : size === 'l' ? 'l' : '', thick ? 'th' : '', className].filter(Boolean).join(' ');
  // مسیرها ثابت‌های خود برنامه‌اند، نه ورودی کاربر.
  return <svg className={cls} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconPaths[name] }} />;
}

/** نشان «بوملک» (جغد و خانه). با word نام «بوملک» کنارش می‌آید و تصویر فقط تزئینی می‌شود. */
export function Logo({ size = 32, word = false, className = '' }: { size?: number; word?: boolean; className?: string }) {
  return (
    <span className={['logo', className].filter(Boolean).join(' ')} style={word ? { fontSize: Math.round(size * 0.6) } : undefined}>
      <img src={logoUrl} width={size} height={size} alt={word ? '' : 'بوملک'} draggable={false} />
      {word && <b>بوملک</b>}
    </span>
  );
}

const dealClass: Record<DealType, string> = { sale: '', rent: 'r', full: 'f' };

/** پلاک فایل — تنها رمز رنگی برنامه: سبز فروش، خردلی اجاره، آبی رهن کامل. */
export function Plaque({ value, deal, size = 'm', className = '' }: { value: number | null; deal: DealType; size?: 's' | 'm' | 'l' | 'xl'; className?: string }) {
  const sz = size === 'm' ? '' : size;
  return <span className={['plq', dealClass[deal], sz, className].filter(Boolean).join(' ')}>{formatPlaque(value)}</span>;
}

/** عکس ملک؛ تا وقتی کاربر عکسی نگذاشته، عکس پیش‌فرضِ نوع ملک (ماکت ساده، نه عکس واقعی) جای آن نمایش داده می‌شود.
 * `sizes` پهنای نمایش است تا برای بندانگشتی فایل کوچک و برای تمام‌صفحه فایل بزرگ بار شود. */
export function Cover({ kind, src, alt = '', sizes = '120px', eager = false, className = '', style, children }: { kind: PropertyKind; src?: string; alt?: string; sizes?: string; eager?: boolean; className?: string; style?: CSSProperties; children?: ReactNode }) {
  return (
    <span className={`ph ${className}`} style={style}>
      {src ? <img className="photo" src={src} alt={alt} draggable={false} decoding="async" /> : <CoverArt kind={kind} sizes={sizes} eager={eager} />}
      {children}
    </span>
  );
}

export function Segmented<T extends string | number>({ label, value, options, onChange, className }: { label: string; value: T; options: Array<{ value: T; label: ReactNode }>; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={className ? `seg ${className}` : 'seg'} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" className="sw" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <span className="kbd">{children}</span>;
}

/** بلوک اسکلت لودینگ؛ فقط اگر بارگذاری بیش از ~۱۲۰ میلی‌ثانیه طول بکشد دیده می‌شود. */
export function Skeleton({ w = '100%', h = 16, r = 10, style }: { w?: number | string; h?: number | string; r?: number; style?: CSSProperties }) {
  return <span className="skel" aria-hidden="true" style={{ width: w, height: h, borderRadius: r, ...style }} />;
}

/**
 * تیک اختصاصی بوملک؛ همهٔ چک‌باکس‌های برنامه همین‌اند (خواست مهدی).
 * خود input واقعی و نامرئی روی جعبه است تا کیبورد، صفحه‌خوان و کلیک روی متنِ <label> دور آن مثل قبل کار کند.
 */
export function CheckBox({ checked, onChange, disabled, label, size }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string; size?: number }) {
  return (
    <span className="cbx" style={size ? { width: size, height: size } : undefined}>
      <input type="checkbox" checked={checked} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <span className="cbx-box" aria-hidden="true">
        <Icon name="check" size="s" thick />
      </span>
    </span>
  );
}

/** آیکون هر پلن از تعداد نفراتش؛ ثبت‌نام، صفحهٔ اشتراک و پنل فروشنده همه همین را نشان می‌دهند. */
export function planIcon(seats: number): IconName {
  return seats <= 1 ? 'user' : seats <= 5 ? 'users' : 'kindOffice';
}
