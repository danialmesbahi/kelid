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
  const [over, setOver] = useState(false);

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
      {/* روی کامپیوتر عکس‌ها را می‌شود از پوشه مستقیم روی همین کادر انداخت */}
      <div
        className={`lf-drop${over ? ' on' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
      >
        <span className="lf-drop-ic"><Icon name="cam" size="l" /></span>
        <span className="col" style={{ gap: 4, alignItems: 'center' }}>
          <span className="b">{touch ? 'از ملک عکس بگیرید یا از گالری بگذارید' : 'عکس‌های ملک را اینجا بیندازید'}</span>
          <span className="sm mute">عکس اول کاور فایل می‌شود؛ بعداً هم از صفحه همین فایل می‌شود عکس گذاشت.</span>
        </span>
        <span className="rw" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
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
        </span>
        {files.length > 0 && <span className="xs mute num">{toFaDigits(files.length)} عکس انتخاب شد</span>}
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
