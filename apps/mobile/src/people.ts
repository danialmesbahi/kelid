import { dealLabel, formatToman, toFaDigits, type Client } from '@kelid/core';

/** حرف اول نام برای دایرهٔ مشتری (بدون «آقای/خانم»). */
export const initial = (name: string) => name.replace(/^(آقای|خانم|خانوادهٔ?)\s*/, '').charAt(0);

// مشتریِ فایل فروشی خریدار است؛ «فروش» برای او برعکس خوانده می‌شود.
export const needDeal: Record<Client['need']['deal'], string> = { ...dealLabel, sale: 'خرید' };

export function needSummary(c: Client): string {
  const n = c.need;
  const parts = [needDeal[n.deal]];
  if (n.bedroomsMin) parts.push(`${toFaDigits(n.bedroomsMin)} خواب`);
  if (n.neighborhoods[0]) parts.push(n.neighborhoods[0]);
  if (n.budgetMax) parts.push(`تا ${formatToman(n.budgetMax)}`);
  return parts.join(' · ');
}

// بازهٔ نیمه‌کاره («— تا —») برای کاربر معنایی ندارد؛ هر حالت جملهٔ خودش را دارد.
export function areaText(c: Client): string {
  const { areaMin: lo, areaMax: hi } = c.need;
  if (lo && hi) return `${toFaDigits(lo)} تا ${toFaDigits(hi)} متر`;
  if (lo) return `از ${toFaDigits(lo)} متر`;
  if (hi) return `تا ${toFaDigits(hi)} متر`;
  return 'فرقی ندارد';
}

export function budgetText(c: Client): string {
  const n = c.need;
  if (n.deal === 'rent' && n.rentMax) return `${n.budgetMax ? `ودیعه ${formatToman(n.budgetMax)}` : 'ودیعه —'} · اجاره ${formatToman(n.rentMax)}`;
  return n.budgetMax ? formatToman(n.budgetMax) : '—';
}
