import { Share } from 'react-native';
import {
  dealLabel,
  floorLabel,
  formatArea,
  formatPlaque,
  hasBedrooms,
  headlinePrice,
  listingTitle,
  secondaryPrice,
  toFaDigits,
  type Listing,
} from '@kelid/core';

/** متن کوتاه فایل برای مشتری (بدون اطلاعات مالک)؛ همان متن وب (FileDetail.tsx). */
export function listingShareText(l: Listing, officeName: string): string {
  const facts = [`${formatArea(l.area)} متر`];
  if (hasBedrooms(l) && l.bedrooms > 0) facts.push(`${toFaDigits(l.bedrooms)} خواب`);
  if (l.floor !== undefined) facts.push(`طبقه ${floorLabel(l)}`);
  const second = secondaryPrice(l);
  return [
    `${listingTitle(l)} — ${dealLabel[l.deal]}`,
    `${l.neighborhood}${l.street ? `، ${l.street}` : ''}`,
    facts.join(' · '),
    `${headlinePrice(l)} تومان${second ? ` · ${second}` : ''}${l.negotiable ? ' · قابل مذاکره' : ''}`,
    l.features.length ? `امکانات: ${l.features.join('، ')}` : '',
    `کد فایل: ${formatPlaque(l.plaque)}`,
    officeName.trim(),
  ]
    .filter(Boolean)
    .join('\n');
}

/** پنجرهٔ اشتراک خود آیفون (پیام‌رسان، پیامک، تلگرام…). */
export function shareListing(l: Listing, officeName: string) {
  return Share.share({ message: listingShareText(l, officeName) }).catch(() => undefined);
}
