import { useEffect, useRef, useState } from 'react';
import { Icon } from '@kelid/ui';
import { toFaDigits } from '@kelid/core';
import { isMedia } from './photos';
import { clock, isVideoFile, tooHeavy, VIDEO_MAX_MB, VIDEO_MAX_SEC, videoDuration } from './video';

/** «۳ عکس و ۱ ویدیو» */
function countLabel(files: File[]): string {
  const v = files.filter(isVideoFile).length;
  const p = files.length - v;
  return [p && `${toFaDigits(p)} عکس`, v && `${toFaDigits(v)} ویدیو`].filter(Boolean).join(' و ');
}

/**
 * عکس و ویدیوهای اختیاری فایل تازه، پیش از ثبت: گرفتن با دوربین گوشی یا انتخاب از گالری.
 * تا ثبت فقط در حافظه‌اند؛ بعد از ثبت فایل، در صفحهٔ همان فایل ذخیره می‌شوند.
 */
export function PhotoPick({ files, onChange }: { files: File[]; onChange: (f: File[]) => void }) {
  const pickRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const filmRef = useRef<HTMLInputElement>(null);
  const [touch] = useState(() => matchMedia('(pointer: coarse)').matches);
  const [urls, setUrls] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  // طول هر ویدیو برای برچسب روی پیش‌نمایشش
  const [lens, setLens] = useState(() => new Map<File, number>());

  // آدرس موقت پیش‌نمایش؛ با عوض شدن فایل‌ها آزاد می‌شود تا حافظه پر نشود
  useEffect(() => {
    const u = files.map((f) => URL.createObjectURL(f));
    setUrls(u);
    return () => u.forEach((x) => URL.revokeObjectURL(x));
  }, [files]);

  const add = async (list: FileList | null) => {
    const picked = Array.from(list ?? []).filter(isMedia);
    // ویدیوی بلندتر از ۲ دقیقه یا سنگین‌تر از سقف همین‌جا گفته می‌شود، نه بعد از ثبت
    const ok: File[] = [];
    let long = 0;
    let heavy = 0;
    const found = new Map<File, number>();
    for (const f of picked) {
      if (isVideoFile(f) && tooHeavy(f)) {
        heavy++;
        continue;
      }
      const d = isVideoFile(f) ? await videoDuration(f) : undefined;
      if (d !== undefined && d > VIDEO_MAX_SEC + 1) long++;
      else {
        ok.push(f);
        if (d !== undefined) found.set(f, d);
      }
    }
    if (found.size) setLens((m) => new Map([...m, ...found]));
    // هر خطا پیام کوتاه خودش را دارد
    const n = (k: number) => (k > 1 ? `${toFaDigits(k)} ویدیو` : 'ویدیو');
    setNotes(
      [
        long && `${n(long)} بیشتر از ۲ دقیقه بود و اضافه نشد`,
        heavy && `${n(heavy)} بیشتر از ${toFaDigits(VIDEO_MAX_MB)} مگابایت بود و اضافه نشد`,
      ].filter((x): x is string => !!x),
    );
    if (ok.length) onChange([...files, ...ok]);
  };

  return (
    <div className="col" style={{ gap: 12 }}>
      {/* روی کامپیوتر عکس و ویدیو را می‌شود از پوشه مستقیم روی همین کادر انداخت */}
      <div
        className={`lf-drop${over ? ' on' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files); }}
      >
        <span className="lf-drop-ic"><Icon name="cam" size="l" /></span>
        <span className="col" style={{ gap: 4, alignItems: 'center' }}>
          <span className="b">{touch ? 'از ملک عکس و فیلم بگیرید یا از گالری بگذارید' : 'عکس و ویدیوی ملک را اینجا بیندازید'}</span>
          <span className="sm mute">ویدیو تا ۲ دقیقه و {toFaDigits(VIDEO_MAX_MB)} مگابایت. اولی کاور فایل می‌شود؛ بعداً هم از صفحه همین فایل می‌شود اضافه کرد.</span>
        </span>
        <span className="rw" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          {touch && (
            <>
              <button type="button" className="btn btn-s btn-lg" onClick={() => camRef.current?.click()}>
                <Icon name="cam" size="s" />
                گرفتن عکس
              </button>
              <button type="button" className="btn btn-s btn-lg" onClick={() => filmRef.current?.click()}>
                <Icon name="play" size="s" />
                گرفتن فیلم
              </button>
            </>
          )}
          <button type="button" className="btn btn-s btn-lg" onClick={() => pickRef.current?.click()}>
            <Icon name="up" size="s" />
            {touch ? 'از گالری' : 'انتخاب عکس یا ویدیو'}
          </button>
        </span>
        {files.length > 0 && <span className="xs mute num">{countLabel(files)} انتخاب شد</span>}
        {notes.length > 0 && (
          <span role="alert" className="col" style={{ gap: 6, alignItems: 'center' }}>
            {notes.map((x) => <span key={x} className="tag bad">{x}</span>)}
          </span>
        )}
      </div>
      <input ref={pickRef} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      <input ref={filmRef} type="file" accept="video/*" capture="environment" hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      {urls.length > 0 && (
        <div className="lf-pics">
          {urls.map((u, i) => {
            const video = !!files[i] && isVideoFile(files[i]);
            const name = `${video ? 'ویدیو' : 'عکس'} ${toFaDigits(i + 1)}`;
            return (
              <span key={u} className="lf-pic pop-in">
                {video ? <video src={u} muted playsInline preload="metadata" aria-label={name} /> : <img src={u} alt={name} />}
                {video && (
                  <span className="lf-pic-len num" aria-hidden="true">
                    <Icon name="playFill" size="s" />
                    {lens.has(files[i]!) ? clock(lens.get(files[i]!)!) : 'ویدیو'}
                  </span>
                )}
                {i === 0 && <span className="lf-pic-cover">کاور</span>}
                <button type="button" className="lf-pic-x" aria-label={`حذف ${name}`} onClick={() => onChange(files.filter((_, j) => j !== i))}>
                  <Icon name="x" size="s" />
                </button>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
