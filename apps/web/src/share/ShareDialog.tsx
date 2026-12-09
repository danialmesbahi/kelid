import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { listingShareText, listingTitle, type Listing } from '@kelid/core';
import { Icon, Segmented, Skeleton } from '@kelid/ui';
import { useSlow, useStore } from '../data';
import { useToast } from '../layout/Toasts';
import { useBackClose } from '../layout/useBackClose';
import { renderShareImage, type ShareImage } from './shareImage';
import './share.css';

type Kind = 'image' | 'text';
const KINDS: Array<{ value: Kind; label: string }> = [
  { value: 'image', label: 'تصویر' },
  { value: 'text', label: 'متن' },
];
const KIND_KEY = 'kelid.shareKind';

/** گوشی: پنجرهٔ اشتراک خود سیستم (پیام‌رسان، پیامک…). کامپیوتر: کپی و ذخیره. */
const canShare = () => !!navigator.share && matchMedia('(pointer: coarse)').matches;

/**
 * ارسال فایل برای مشتری به دو شکل: کارت تصویری (کاور، مشخصات اصلی، نشان بوملک) یا متن کامل دسته‌بندی‌شده.
 * هیچ‌کدام نشانی کامل و شمارهٔ واحد را ندارند؛ شمارهٔ مالک فقط در متن هست.
 */
export function ShareDialog({ listing: l, office, officeCity, onClose }: { listing: Listing; office: string; officeCity: string; onClose: () => void }) {
  useBackClose(onClose);
  const store = useStore();
  const toast = useToast();
  const [kind, setKind] = useState<Kind>(() => (localStorage.getItem(KIND_KEY) === 'text' ? 'text' : 'image'));
  const [image, setImage] = useState<ShareImage | null>(null);
  const [failed, setFailed] = useState(false);
  const slow = useSlow(kind === 'image' && !image && !failed);
  const dialogRef = useRef<HTMLDivElement>(null);
  const text = listingShareText(l, office, officeCity);
  const share = canShare();

  useEffect(() => {
    let alive = true;
    let made: ShareImage | null = null;
    renderShareImage(store, l, office, officeCity).then(
      (img) => {
        made = img;
        if (alive) setImage(img);
        else URL.revokeObjectURL(img.url);
      },
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made.url);
    };
  }, [store, l, office, officeCity]);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => prev?.focus();
  }, []);

  const pick = (k: Kind) => {
    setKind(k);
    localStorage.setItem(KIND_KEY, k);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== 'Tab' || !dialogRef.current) return;
    const items = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled])')];
    const first = items[0];
    const last = items.at(-1);
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
  };

  const sendText = async () => {
    if (share) {
      try {
        await navigator.share({ title: listingTitle(l), text });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    copy();
  };

  const copy = () => void copyText(text).then((ok) => toast(ok ? 'متن فایل کپی شد؛ در پیام‌رسان یا پیامک بچسبانید' : 'کپی نشد؛ دوباره امتحان کنید'));

  const sendImage = async () => {
    if (!image) return;
    const file = new File([image.jpeg], image.name, { type: 'image/jpeg' });
    if (share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: listingTitle(l) });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': image.png })]);
      toast('تصویر کپی شد؛ در پیام‌رسان بچسبانید');
    } catch {
      save();
    }
  };

  const save = () => {
    if (!image) return;
    // دانلود فایل است، نه رفتن به صفحهٔ دیگر
    const a = document.createElement('a');
    a.href = image.url;
    a.download = image.name;
    a.click();
    toast('تصویر فایل ذخیره شد');
  };

  return createPortal(
    <div className="overlay vd-ov" onMouseDown={(e) => { e.stopPropagation(); onClose(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="sh-title" tabIndex={-1} className="vd sh pop" onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
        <div className="vd-hd rw" style={{ gap: 10 }}>
          <h2 id="sh-title" className="t2 sp">ارسال فایل برای مشتری</h2>
          <button type="button" className="ib ghost" aria-label="بستن" onClick={onClose}><Icon name="x" /></button>
        </div>
        <div className="vd-bd col">
          <div className="vd-fill">
            <Segmented<Kind> label="شکل ارسال" value={kind} onChange={pick} options={KINDS} />
          </div>
          {kind === 'image' ? (
            <div className="sh-pic">
              {image ? (
                <img src={image.url} alt={`کارت تصویری ${listingTitle(l)}`} className="enter" />
              ) : failed ? (
                <span className="mute sm">تصویر ساخته نشد؛ می‌توانید متن را بفرستید.</span>
              ) : slow ? (
                <Skeleton w="100%" h="100%" r={14} />
              ) : null}
            </div>
          ) : (
            <pre className="sh-text">{text}</pre>
          )}
          <span className="rw xs mute" style={{ gap: 6 }}>
            <Icon name="lock" size="s" />
            {kind === 'image' ? 'عکس کاور، مشخصات اصلی و نشان بوملک؛ بدون شماره مالک و نشانی دقیق.' : 'همهٔ مشخصات، دسته‌بندی‌شده، با شماره مالک؛ بدون نشانی دقیق.'}
          </span>
        </div>
        <div className="vd-ft rw">
          {kind === 'image' ? (
            <>
              <button type="button" className="btn btn-p" style={{ flex: 1 }} disabled={!image} onClick={() => void sendImage()}>
                <Icon name={share ? 'send' : 'doc'} size="s" />
                {share ? 'ارسال تصویر' : 'کپی تصویر'}
              </button>
              <button type="button" className="btn btn-s" disabled={!image} onClick={save}><Icon name="download" size="s" />ذخیره</button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-p" style={{ flex: 1 }} onClick={() => void sendText()}>
                <Icon name={share ? 'send' : 'doc'} size="s" />
                {share ? 'ارسال متن' : 'کپی متن'}
              </button>
              {share && <button type="button" className="btn btn-s" onClick={copy}><Icon name="doc" size="s" />کپی</button>}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** کپی متن؛ روی نشانی بی‌https (مثل آزمایش گوشی در شبکهٔ دفتر) navigator.clipboard و share وجود ندارند، پس راه قدیمی هم هست. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* می‌رویم سراغ راه قدیمی */
  }
  const prev = document.activeElement as HTMLElement | null;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  document.body.append(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  try {
    return document.execCommand('doc');
  } catch {
    return false;
  } finally {
    ta.remove();
    prev?.focus();
  }
}
