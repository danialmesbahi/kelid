import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type SyntheticEvent } from 'react';
import { Icon, type IconName } from '@kelid/ui';
import { toFaDigits } from '@kelid/core';
import './player.css';

/** «۱:۰۵» */
function clock(sec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  return toFaDigits(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
}

const HIDE_MS = 2600;
/** گوشی و تبلت: کنترل‌ها مثل یوتیوب روی خود تصویرند و با یک ضربه می‌آیند و می‌روند */
const COMPACT = '(max-width: 600px), (pointer: coarse)';
const DOUBLE_TAP_MS = 260;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * پخش‌کنندهٔ ویدیوی ملک با ظاهر خود کلید.
 * قاب دقیقاً هم‌اندازهٔ ویدیوست (گوشه‌گرد، بی نوار سیاه) و کنترل‌ها روی خود تصویر می‌نشینند:
 * پیش از پخش یک دکمهٔ بزرگ سفید با طول ویدیو؛ هنگام پخش یک کپسول شیشه‌ای شناور پایین قاب که بعد از کمی
 * بی‌حرکتی کنار می‌رود. نوار زمان بافرشده را هم نشان می‌دهد و با نگه داشتن ماوس روی آن، زمانِ همان نقطه دیده می‌شود.
 * تا ویدیو کامل نرسیده، تصویرش با دکمهٔ پخش دیده می‌شود و اگر کسی زودتر زد، همین که رسید پخش می‌شود.
 * ورق زدن به عکس دیگر (active = false) ویدیو را نگه می‌دارد.
 */
export function VideoPlayer({ src, poster, active, className, alt, ratio }: { src: string | undefined; poster: string; active: boolean; className: string; alt: string; ratio: number }) {
  const frame = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLVideoElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dragging = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [want, setWant] = useState(false);
  const [t, setT] = useState(0);
  const [len, setLen] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [muted, setMuted] = useState(false);
  const [full, setFull] = useState(false);
  const [idle, setIdle] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  // بازخورد کوتاه وسط تصویر بعد از هر پخش/توقف؛ کلید n فقط برای از نو اجرا شدن پویانمایی است
  const [flash, setFlash] = useState<{ icon: IconName; n: number } | null>(null);
  const [compact, setCompact] = useState(() => matchMedia(COMPACT).matches);
  const [ripple, setRipple] = useState<{ side: 'back' | 'fwd'; n: number } | null>(null);
  const tap = useRef<{ timer: ReturnType<typeof setTimeout>; x: number } | null>(null);
  const click = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const m = matchMedia(COMPACT);
    const on = () => setCompact(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  useEffect(() => () => clearTimeout(tap.current?.timer), []);

  useEffect(() => {
    if (!active) ref.current?.pause();
  }, [active]);
  useEffect(() => () => {
    clearTimeout(hide.current);
    clearTimeout(click.current);
  }, []);
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === frame.current);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  // کسی پیش از رسیدن ویدیو پخش را زده بود
  useEffect(() => {
    if (want && src && active) void ref.current?.play().catch(() => undefined);
  }, [want, src, active]);

  // کنترل‌ها هنگام پخش، بعد از کمی بی‌حرکتی کنار می‌روند
  const wake = () => {
    setIdle(false);
    clearTimeout(hide.current);
    hide.current = setTimeout(() => setIdle(!!ref.current && !ref.current.paused && !dragging.current), HIDE_MS);
  };

  const toggle = () => {
    const v = ref.current;
    if (!v) return setWant(true);
    const play = v.paused || v.ended;
    if (play) void v.play().catch(() => undefined);
    else v.pause();
    if (started) setFlash((f) => ({ icon: play ? 'playFill' : 'pause', n: (f?.n ?? 0) + 1 }));
    wake();
  };
  const seek = (to: number) => {
    const v = ref.current;
    if (!v || !len) return;
    v.currentTime = Math.min(len, Math.max(0, to));
    setT(v.currentTime);
    wake();
  };
  const mute = () => {
    const v = ref.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
    wake();
  };
  const fullscreen = () => {
    const el = frame.current;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else if (el?.requestFullscreen) void el.requestFullscreen().catch(() => undefined);
    // آیفون تمام‌صفحه را فقط برای خود ویدیو می‌دهد
    else (ref.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null)?.webkitEnterFullscreen?.();
    wake();
  };

  // کامپیوتر: یک کلیک پخش/توقف، دو کلیک تمام‌صفحه یا برگشت از آن. کلیک اول کمی صبر می‌کند تا دو کلیک ویدیو را
  // اول متوقف و دوباره پخش نکند.
  const onMediaClick = (e: MouseEvent<HTMLVideoElement>) => {
    clearTimeout(click.current);
    if (e.detail > 1) return;
    click.current = setTimeout(toggle, DOUBLE_TAP_MS);
  };
  const onMediaDouble = () => {
    clearTimeout(click.current);
    fullscreen();
  };

  // ویدیوی ضبط‌شده در مرورگر گاهی طولش را در سرآیند ندارد؛ یک پرش به ته، مرورگر را وادار می‌کند حسابش کند.
  const onMeta = (e: SyntheticEvent<HTMLVideoElement>) => {
    const v = e.currentTarget;
    if (v.duration === Infinity) {
      v.addEventListener('durationchange', () => (v.currentTime = 0), { once: true });
      v.currentTime = 1e9;
    } else setLen(v.duration);
  };
  const onProgress = (e: SyntheticEvent<HTMLVideoElement>) => {
    const b = e.currentTarget.buffered;
    if (b.length && len) setBuffered(clamp01(b.end(b.length - 1) / len));
  };

  // نوار زمان چپ‌به‌راست است (مثل همهٔ پخش‌کننده‌ها): چپ اول ویدیو، راست آخرش
  const at = (e: PointerEvent) => {
    const r = track.current?.getBoundingClientRect();
    return r && r.width ? clamp01((e.clientX - r.left) / r.width) : 0;
  };
  const onTrackDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = true;
    seek(at(e) * len);
  };
  const onTrackMove = (e: PointerEvent<HTMLDivElement>) => {
    setHover(at(e));
    if (dragging.current) seek(at(e) * len);
  };
  const onTrackUp = () => {
    dragging.current = false;
    // روی گوشی ماوسی نیست که با رفتنش زمانِ بالای نوار برود
    setHover(null);
    wake();
  };

  /**
   * گوشی: یک ضربه کنترل‌ها را نشان می‌دهد یا پنهان می‌کند؛ دو ضربهٔ پشت‌سرهم سمت راست ۱۰ ثانیه جلو و سمت چپ
   * ۱۰ ثانیه عقب می‌برد (مثل یوتیوب). ضربهٔ اول کمی صبر می‌کند تا معلوم شود دومی هم می‌آید یا نه.
   */
  const onLayerTap = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const prev = tap.current;
    // دو ضربه وسط تصویر: تمام‌صفحه یا برگشت از آن
    if (prev && Math.abs(prev.x - x) < 0.34 && x >= 0.4 && x <= 0.6) {
      clearTimeout(prev.timer);
      tap.current = null;
      fullscreen();
      return;
    }
    if (prev && Math.abs(prev.x - x) < 0.34 && (x < 0.4 || x > 0.6)) {
      clearTimeout(prev.timer);
      tap.current = null;
      const fwd = x > 0.5;
      seek(t + (fwd ? 10 : -10));
      setRipple((p) => ({ side: fwd ? 'fwd' : 'back', n: (p?.n ?? 0) + 1 }));
      return;
    }
    clearTimeout(prev?.timer);
    tap.current = {
      x,
      timer: setTimeout(() => {
        tap.current = null;
        if (idle || !playing) wake();
        else {
          clearTimeout(hide.current);
          setIdle(true);
        }
      }, DOUBLE_TAP_MS),
    };
  };

  const onKey = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    const onButton = (e.target as HTMLElement).tagName === 'BUTTON';
    if ((k === ' ' && !onButton) || k === 'k') toggle();
    else if (k === 'arrowright') seek(t + 5);
    else if (k === 'arrowleft') seek(t - 5);
    else if (k === 'm') mute();
    else if (k === 'f') fullscreen();
    else return;
    // ←/→ اینجا ویدیو را جلو و عقب می‌برد، نه عکس را ورق بزند
    e.preventDefault();
    e.stopPropagation();
  };

  const pct = len ? clamp01(t / len) : 0;
  const seekBar = (
    <div
      ref={track}
      className="kp-track"
      role="slider"
      tabIndex={0}
      aria-label="جای پخش"
      aria-valuemin={0}
      aria-valuemax={Math.round(len)}
      aria-valuenow={Math.round(t)}
      aria-valuetext={`${clock(t)} از ${clock(len)}`}
      onPointerDown={onTrackDown}
      onPointerMove={onTrackMove}
      onPointerUp={onTrackUp}
      onPointerCancel={onTrackUp}
      onPointerLeave={() => setHover(null)}
    >
      <span className="kp-rail">
        <span className="kp-buf" style={{ width: `${buffered * 100}%` }} />
        <span className="kp-fill" style={{ width: `${pct * 100}%` }} />
      </span>
      <span className="kp-knob" style={{ left: `${pct * 100}%` }} />
      {hover !== null && len > 0 && (
        <span className="kp-tip num" style={{ left: `${hover * 100}%` }}>{clock(hover * len)}</span>
      )}
    </div>
  );

  const ended = started && !playing && len > 0 && t >= len - 0.25;
  return (
    <div className={`kp ${className}`} style={{ '--ar': ratio > 0 ? ratio : 16 / 9 } as CSSProperties}>
      <div
        ref={frame}
        className={`kp-frame${started ? ' on' : ''}${playing ? ' playing' : ''}${idle && playing ? ' idle' : ''}${full ? ' full' : ''}${compact ? ' compact' : ''}`}
        role="group"
        aria-label={alt}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        onPointerMove={wake}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        onKeyDown={onKey}
      >
        <img className="kp-media" src={poster} alt="" draggable={false} style={started ? { opacity: 0 } : undefined} />
        {src && (
          <video
            ref={ref}
            className="kp-media"
            src={src}
            playsInline
            preload="metadata"
            style={started ? undefined : { opacity: 0 }}
            onClick={onMediaClick}
            onDoubleClick={onMediaDouble}
            onLoadedMetadata={onMeta}
            onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setLen(e.currentTarget.duration)}
            onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
            onProgress={onProgress}
            onPlay={() => {
              setPlaying(true);
              setStarted(true);
              setWant(false);
              wake();
            }}
            onPause={() => {
              setPlaying(false);
              setIdle(false);
            }}
            onEnded={() => setPlaying(false)}
            onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
          />
        )}

        {!started && (
          <button type="button" className="kp-start" aria-label="پخش ویدیو" onClick={toggle}>
            <span className="kp-start-btn"><Icon name="playFill" size="l" /></span>
            <span className="kp-start-len num">{len ? `ویدیو · ${clock(len)}` : 'ویدیو'}</span>
          </button>
        )}
        {ended && (
          <button type="button" className="kp-start" aria-label="پخش دوباره" onClick={toggle}>
            <span className="kp-start-btn"><Icon name="playFill" size="l" /></span>
            <span className="kp-start-len">پخش دوباره</span>
          </button>
        )}
        {flash && !ended && !compact && (
          <span key={flash.n} className="kp-flash" aria-hidden="true" onAnimationEnd={() => setFlash(null)}>
            <Icon name={flash.icon} size="l" />
          </span>
        )}

        {started && compact && !ended && (
          <div className="kp-m" onClick={onLayerTap}>
            <button type="button" className="kp-m-ib kp-m-vol" aria-label={muted ? 'صدا روشن' : 'بی‌صدا'} onClick={mute}>
              <Icon name={muted ? 'volOff' : 'vol'} />
            </button>
            <div className="kp-m-mid" dir="ltr">
              <button type="button" className="kp-m-skip" aria-label="۱۰ ثانیه عقب" onClick={() => seek(t - 10)}>
                <Icon name="back10" size="l" />
                <span className="num">۱۰</span>
              </button>
              <button type="button" className="kp-m-play" aria-label={playing ? 'توقف' : 'پخش'} onClick={toggle}>
                <Icon name={playing ? 'pause' : 'playFill'} size="l" />
              </button>
              <button type="button" className="kp-m-skip" aria-label="۱۰ ثانیه جلو" onClick={() => seek(t + 10)}>
                <Icon name="fwd10" size="l" />
                <span className="num">۱۰</span>
              </button>
            </div>
            <div className="kp-m-foot" dir="ltr">
              <span className="kp-time num">{clock(t)} <span className="mute-t">/ {clock(len)}</span></span>
              <span style={{ flex: 1 }} />
              <button type="button" className="kp-m-ib" aria-label={full ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'} onClick={fullscreen}>
                <Icon name={full ? 'screenExit' : 'screenFull'} />
              </button>
            </div>
            {seekBar}
          </div>
        )}
        {started && compact && (
          // وقتی کنترل‌ها پنهان‌اند فقط یک خط نازک پیشرفت لبهٔ پایین می‌ماند
          <span className="kp-line" aria-hidden="true"><span style={{ width: `${pct * 100}%` }} /></span>
        )}
        {ripple && (
          <span key={ripple.n} className={`kp-ripple ${ripple.side}`} aria-hidden="true" onAnimationEnd={() => setRipple(null)}>
            <Icon name={ripple.side === 'fwd' ? 'fwd10' : 'back10'} size="l" />
            <span className="num">۱۰ ثانیه</span>
          </span>
        )}

        {started && !compact && (
          <div className="kp-bar" dir="ltr">
            <button type="button" className="kp-play" aria-label={playing ? 'توقف' : 'پخش'} onClick={toggle}>
              <Icon name={playing ? 'pause' : 'playFill'} size="s" />
            </button>
            <span className="kp-time num">{clock(t)}</span>
            {seekBar}
            <span className="kp-time num mute-t">{clock(len)}</span>
            <button type="button" className="kp-ib" aria-label={muted ? 'صدا روشن' : 'بی‌صدا'} onClick={mute}>
              <Icon name={muted ? 'volOff' : 'vol'} />
            </button>
            <button type="button" className="kp-ib" aria-label={full ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'} onClick={fullscreen}>
              <Icon name={full ? 'screenExit' : 'screenFull'} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
