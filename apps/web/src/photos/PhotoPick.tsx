import { useEffect, useRef, useState } from 'react';
import { Icon } from '@kelid/ui';
import { toFaDigits } from '@kelid/core';
import { isImage } from './photos';

/**
 * عکس‌های اختیاری فایل تازه، پیش از ثبت: گرفتن با دوربین گوشی یا انتخاب از گالری.
 * عکس‌ها تا ثبت فقط در حافظه‌اند؛ بعد از ثبت فایل، در صفحهٔ همان فایل ذخیره می‌شوند.
 */
export function PhotoPick({ files, onChange }: { files: File[]; onChange: (f: File[]) => void }) {
  const pickRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const [touch] = useState(() => matchMedia('(pointer: coarse)').matches);
  const [urls, setUrls] = useState<string[]>([]);

  // آدرس موقت پیش‌نمایش؛ با عوض شدن عکس‌ها آزاد می‌شود تا حافظه پر نشود
  useEffect(() => {
    const u = files.map((f) => URL.createObjectURL(f));
    setUrls(u);
    return () => u.forEach((x) => URL.revokeObjectURL(x));
  }, [files]);

  const add = (list: FileList | null) => {
    const more = Array.from(list ?? []).filter(isImage);
    if (more.length) onChange([...files, ...more]);
  };

  return (
    <div className="col" style={{ gap: 12 }}>
      <span className="sm mute">اگر خواستید عکس خانه یا ملک را بگذارید؛ بعداً هم از صفحهٔ همین فایل می‌شود.</span>
      <div className="rw" style={{ gap: 8, flexWrap: 'wrap' }}>
        {touch && (
          <button type="button" className="btn btn-s btn-lg" onClick={() => camRef.current?.click()}>
            <Icon name="cam" size="s" />
            گرفتن عکس
          </button>
        )}
        <button type="button" className="btn btn-s btn-lg" onClick={() => pickRef.current?.click()}>
          <Icon name="up" size="s" />
          {touch ? 'از گالری' : 'انتخاب عکس'}
        </button>
        {files.length > 0 && <span className="xs mute num" style={{ alignSelf: 'center' }}>{toFaDigits(files.length)} عکس</span>}
      </div>
      <input ref={pickRef} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      {urls.length > 0 && (
        <div className="lf-pics">
          {urls.map((u, i) => (
            <span key={u} className="lf-pic pop-in">
              <img src={u} alt={`عکس ${toFaDigits(i + 1)}`} />
              {i === 0 && <span className="lf-pic-cover">کاور</span>}
              <button type="button" className="lf-pic-x" aria-label={`حذف عکس ${toFaDigits(i + 1)}`} onClick={() => onChange(files.filter((_, j) => j !== i))}>
                <Icon name="x" size="s" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
