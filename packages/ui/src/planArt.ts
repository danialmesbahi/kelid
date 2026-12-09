// تصویر سه‌بعدی هر پلن (تک‌نفره، دفتر، دفتر بزرگ) که Codex کشید؛ رشتهٔ SVG خالص تا هم برنامه و هم سایت ایستا
// (بی جاوااسکریپت) همان یک نسخه را نشان دهند. رنگ‌ها از توکن‌ها می‌آیند تا حالت تیره هم درست باشد.

export type PlanArtKind = 'solo' | 'office' | 'large';

export function planArtKind(seats: number): PlanArtKind {
  return seats <= 1 ? 'solo' : seats <= 5 ? 'office' : 'large';
}

// آدمک: سایهٔ جابه‌جاشده زیر هر شکل، و یک خط روشن برای برجستگی
function bust(face: string, transform: string): string {
  const shoulders = 'M-16 23c0-8 7-13 16-13s16 5 16 13v1q0 3-4 3h-24q-4 0-4-3Z';
  return (
    `<g transform="${transform}">` +
    `<path d="${shoulders}" transform="translate(1.5 2)" fill="var(--line2)"/>` +
    `<path d="${shoulders}" fill="${face}"/>` +
    '<path d="M-12 21q1-6 9-8" fill="none" stroke="var(--paper)" stroke-width="2" opacity=".42"/>' +
    '<circle cx="1.2" cy="1.5" r="8.5" fill="var(--line2)"/>' +
    `<circle r="8.5" fill="${face}"/>` +
    '<path d="M-5.5-1.5q.8-4 5-4.5" fill="none" stroke="var(--paper)" stroke-width="1.8" opacity=".5"/>' +
    '</g>'
  );
}

/** محتوای داخل <svg viewBox="0 0 64 64">؛ id برای یکتا کردن گرادیان‌ها وقتی چند تصویر در یک صفحه‌اند. */
export function planArtInner(seats: number, id: string): string {
  const kind = planArtKind(seats);
  const p = `plan-${kind}-${id.replace(/[^\w-]/g, '')}`;
  const face = `url(#${p}-face)`;
  const defs =
    '<defs>' +
    `<linearGradient id="${p}-face" x1="15%" y1="0%" x2="85%" y2="100%"><stop offset="0%" style="stop-color:var(--pri)"/><stop offset="100%" style="stop-color:var(--full)"/></linearGradient>` +
    `<radialGradient id="${p}-shadow"><stop offset="0%" style="stop-color:var(--ink)" stop-opacity=".19"/><stop offset="100%" style="stop-color:var(--ink)" stop-opacity="0"/></radialGradient>` +
    '</defs>' +
    `<ellipse cx="32" cy="54" rx="25" ry="5" fill="url(#${p}-shadow)"/>`;

  if (kind === 'solo') {
    return (
      defs +
      bust(face, 'translate(31 20) scale(1.13)') +
      // لبهٔ روشن، نشان برنجی را از روی لباس جدا می‌کند
      '<path d="m41 36 6 2v4q0 4-6 7-6-3-6-7v-4Z" fill="var(--brass)" stroke="var(--paper2)" stroke-width="1.5"/>' +
      '<path d="m38.5 42 1.8 1.8 3.3-3.6" fill="none" stroke="var(--paper)" stroke-width="2"/>'
    );
  }
  if (kind === 'office') {
    // سرهای کناری بیرون از شانه‌های نفر جلو می‌مانند تا هر سه نفر دیده شوند
    return defs + bust('var(--brass)', 'translate(15 21) scale(.7)') + bust('var(--full)', 'translate(48 21) scale(.7)') + bust(face, 'translate(32 26)');
  }
  return (
    defs +
    '<path d="m11 15 15-7 26 6-15 7Z" fill="var(--paper2)" stroke="var(--line2)" stroke-width="1.5"/>' +
    '<path d="m37 21 15-7v33l-15 7Z" fill="var(--pri)"/>' +
    '<path d="m37 21 15-7v33l-15 7Z" fill="var(--ink)" opacity=".16"/>' +
    // پنجره‌ها و در با شیب نما رسم می‌شوند تا عمق ساختمان در اندازهٔ کوچک هم پیدا باشد
    '<g transform="matrix(1 .23 0 1 11 15)">' +
    `<rect width="26" height="33" fill="${face}"/>` +
    '<path d="M3 3h19" stroke="var(--paper)" stroke-width="2" opacity=".45"/>' +
    '<g fill="var(--brass)"><rect x="4" y="7" width="7" height="5" rx="1"/><rect x="15" y="7" width="7" height="5" rx="1"/><rect x="4" y="16" width="7" height="5" rx="1"/><rect x="15" y="16" width="7" height="5" rx="1"/></g>' +
    '<path d="M9 33v-7q0-1 1-1h6q1 0 1 1v7Z" fill="var(--paper2)"/>' +
    '</g>' +
    '<path d="m41 25 7-3v5l-7 3Zm0 9 7-3v5l-7 3Z" fill="var(--brass)"/>' +
    bust('var(--pri-text)', 'translate(50 41) scale(.47)')
  );
}

/** همان تصویر به‌صورت یک <svg> کامل، برای صفحه‌های ایستا (سایت معرفی). */
export function planArtSvg(seats: number, id: string, cls = 'plan-art'): string {
  return `<svg class="${cls}" viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true" focusable="false" stroke-linecap="round" stroke-linejoin="round">${planArtInner(seats, id)}</svg>`;
}
