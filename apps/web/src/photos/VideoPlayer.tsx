import { useEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react';
import { Icon } from '@kelid/ui';
import { toFaDigits } from '@kelid/core';
import './player.css';

/** «۱:۰۵» */
function clock(sec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  return toFaDigits(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
}

const HIDE_MS = 2500;

/**
 * پخش‌کنندهٔ ویدیوی ملک با ظاهر خود کلید: دکمهٔ پخش بزرگ وسط، و نوار پایین (پخش، زمان، جلو و عقب، صدا، تمام‌صفحه)
 * که هنگام پخش کنار می‌رود و با حرکت ماوس یا لمس برمی‌گردد. تا ویدیو کامل نرسیده، تصویرش با دکمهٔ پخش دیده می‌شود
 * و اگر کسی زودتر زد، همین که رسید پخش می‌شود. ورق زدن به عکس دیگر (active = false) ویدیو را نگه می‌دارد.
 */
export function VideoPlayer({ src, poster, active, className, alt }: { src: string | undefined; poster: string; active: boolean; className: string; alt: string }) {
  const box = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLVideoElement>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [want, setWant] = useState(false);
  const [t, setT] = useState(0);
  const [len, setLen] = useState(0);
  const [muted, setMuted] = useState(false);
  const [full, setFull] = useState(false);
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    if (!active) ref.current?.pause();
  }, [active]);
  useEffect(() => () => clearTimeout(hide.current), []);
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === box.current);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  // کسی پیش از رسیدن ویدیو پخش را زده بود
  useEffect(() => {
    if (want && src && active) void ref.current?.play().catch(() => undefined);
  }, [want, src, active]);

  // نوار پایین هنگام پخش، بعد از کمی بی‌حرکتی کنار می‌رود
  const wake = () => {
    setIdle(false);
    clearTimeout(hide.current);
    hide.current = setTimeout(() => setIdle(!!ref.current && !ref.current.paused), HIDE_MS);
  };

  const toggle = () => {
    const v = ref.current;
    if (!v) return setWant(true);
    if (v.paused || v.ended) void v.play().catch(() => undefined);
    else v.pause();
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
    const el = box.current;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else if (el?.requestFullscreen) void el.requestFullscreen().catch(() => undefined);
    // آیفون تمام‌صفحه را فقط برای خود ویدیو می‌دهد
    else (ref.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null)?.webkitEnterFullscreen?.();
    wake();
  };

  // ویدیوی ضبط‌شده در مرورگر گاهی طولش را در سرآیند ندارد؛ یک پرش به ته، مرورگر را وادار می‌کند حسابش کند.
  const onMeta = (e: SyntheticEvent<HTMLVideoElement>) => {
    const v = e.currentTarget;
    if (v.duration === Infinity) {
      v.addEventListener('durationchange', () => (v.currentTime = 0), { once: true });
      v.currentTime = 1e9;
    } else setLen(v.duration);
  };

  const onKey = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    const onButton = (e.target as HTMLElement).tagName === 'BUTTON';
    if ((k === ' ' && !onButton) || k === 'k') toggle();
    // نوار زمان چپ‌به‌راست است: راست یعنی جلو
    else if (k === 'arrowright') seek(t + 5);
    else if (k === 'arrowleft') seek(t - 5);
    else if (k === 'm') mute();
    else if (k === 'f') fullscreen();
    else return;
    // ←/→ اینجا ویدیو را جلو و عقب می‌برد، نه عکس را ورق بزند
    e.preventDefault();
    e.stopPropagation();
  };

  const pct = len ? (t / len) * 100 : 0;
  const showBig = !playing;
  return (
    <div
      ref={box}
      className={`kp ${className}${idle && playing ? ' idle' : ''}${full ? ' full' : ''}`}
      role="group"
      aria-label={alt}
      onClick={(e) => e.stopPropagation()}
      onPointerMove={wake}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onKeyDown={onKey}
    >
      {!started && <img className="kp-media" src={poster} alt="" draggable={false} />}
      {src && (
        <video
          ref={ref}
          className="kp-media"
          src={src}
          poster={poster}
          playsInline
          preload="metadata"
          style={started ? undefined : { opacity: 0 }}
          onClick={toggle}
          onLoadedMetadata={onMeta}
          onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setLen(e.currentTarget.duration)}
          onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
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
      {showBig && (
        <button type="button" className="kp-big" aria-label={t > 0 && t >= len - 0.25 ? 'پخش دوباره' : 'پخش ویدیو'} onClick={toggle}>
          <Icon name="playFill" size="l" />
        </button>
      )}
      {started && (
        <div className="kp-bar" dir="ltr">
          <button type="button" className="kp-ib" aria-label={playing ? 'توقف' : 'پخش'} onClick={toggle}>
            <Icon name={playing ? 'pause' : 'playFill'} />
          </button>
          <span className="kp-time num">{clock(t)}</span>
          <input
            className="kp-seek"
            type="range"
            min={0}
            max={len || 1}
            step={0.1}
            value={Math.min(t, len || 1)}
            aria-label="جای پخش"
            aria-valuetext={`${clock(t)} از ${clock(len)}`}
            style={{ ['--p' as string]: `${pct}%` }}
            onChange={(e) => seek(Number(e.target.value))}
          />
          <span className="kp-time num">{clock(len)}</span>
          <button type="button" className="kp-ib" aria-label={muted ? 'صدا روشن' : 'بی‌صدا'} onClick={mute}>
            <Icon name={muted ? 'volOff' : 'vol'} />
          </button>
          <button type="button" className="kp-ib" aria-label={full ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'} onClick={fullscreen}>
            <Icon name={full ? 'shrink' : 'expand'} />
          </button>
        </div>
      )}
    </div>
  );
}
