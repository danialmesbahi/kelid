import type { KelidStore } from '@kelid/core';
import { useQuery } from './data';
import { dataUri } from './photos';

const loadCovers = (s: KelidStore) => s.coverThumbs();
// ساختن data URI از بایت‌ها گران است؛ برای هر عکس یک بار.
const uris = new Map<string, string>();

/** عکس اول فایل (بندانگشتی) برای کارت‌ها؛ نبودنش یعنی تصویر پیش‌فرض نوع ملک. */
export function useCoverUri(listingId: string): string | undefined {
  const covers = useQuery('cover-thumbs', loadCovers);
  const t = covers?.[listingId];
  if (!t) return undefined;
  let u = uris.get(t.photoId);
  if (!u) {
    u = dataUri(t.mime, t.thumb);
    uris.set(t.photoId, u);
  }
  return u;
}
