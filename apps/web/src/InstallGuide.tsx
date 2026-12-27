import { useLayoutEffect, useRef, useState } from 'react';
import { Logo } from '@kelid/ui';

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const target = new URLSearchParams(location.search).get('install');
const requested = !window.kelid && (target === 'windows' || target === 'mac' || target === 'android')
  && !matchMedia('(display-mode: standalone)').matches && !(navigator as Navigator & { standalone?: boolean }).standalone;

// A download link can be opened on a different device. Prefer the current browser.
function detectGuide() {
  const { userAgent: ua, platform, maxTouchPoints } = navigator;
  if (/iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  const os = /Windows NT/.test(ua) ? 'windows' : /Macintosh/.test(ua) ? 'mac' : target;
  if (os === 'android') return 'android';
  const browser = /Edg\//.test(ua) ? 'edge'
    : /(?:Chrome|Chromium)\//.test(ua) && !/OPR\//.test(ua) ? 'chrome'
    : os === 'mac' && /Version\/.*Safari\//.test(ua) ? 'safari' : 'other';
  return { device: os === 'mac' ? 'مک' : 'ویندوز', browser } as const;
}

type Toolbar = 'chrome' | 'safari' | 'edge';

function ToolbarIcon({ browser }: { browser: Toolbar }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {browser === 'safari' ? (
        <path d="M8 9H5a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1h-3M12 15V2m-4 4 4-4 4 4" />
      ) : browser === 'edge' ? (
        <path d="M3 3h7v7H3zM3 14h7v7H3zM14 14h7v7h-7zM14 6.5h7m-3.5-3.5v7" />
      ) : (
        <path d="M11 4H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-3M8 21h8M17 2v11m-4-4 4 4 4-4" />
      )}
    </svg>
  );
}

function ToolbarHint({ browser }: { browser: Toolbar }) {
  return (
    <div className={`install-hint install-${browser}`} aria-hidden="true">
      <svg className="install-arrow" viewBox="0 0 80 62" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 56C43 56 65 36 65 5m-12 14L65 4l11 15" />
      </svg>
      <span><ToolbarIcon browser={browser} />{browser === 'safari' ? 'اشتراک‌گذاری' : 'نصب برنامه'}</span>
    </div>
  );
}

function Steps({ guide }: { guide: ReturnType<typeof detectGuide> }) {
  if (guide === 'android') return <ol>
    <li>در کروم، منوی سه‌نقطه را باز کنید.</li>
    <li>«افزودن به صفحه اصلی» و سپس «نصب» را بزنید.</li>
  </ol>;
  if (guide === 'ios') return <ol>
    <li>این صفحه را در سافاری باز کنید و روی دکمه اشتراک‌گذاری <ToolbarIcon browser="safari" /> بزنید.</li>
    <li><bdi>Add to Home Screen</bdi> را انتخاب کنید و <bdi>Add</bdi> را بزنید.</li>
  </ol>;
  const { browser } = guide;
  if (browser === 'other') return <p>برای نصب، همین صفحه را در کروم{guide.device === 'مک' ? ' یا سافاری' : ' یا اج'} باز کنید.</p>;
  const safari = browser === 'safari';
  return (
    <>
      <ol>
        <li>
          {safari ? 'بالای سافاری روی اشتراک‌گذاری' : `در نوار آدرس ${browser === 'edge' ? 'اج' : 'کروم'} روی آیکون نصب`}
          {' '}<ToolbarIcon browser={browser} /> بزنید.
        </li>
        <li>{safari ? <><bdi>Add to Dock</bdi> را انتخاب کنید و <bdi>Add</bdi> را بزنید.</> : <>در پنجره بازشده، دکمه «نصب» (<bdi>Install</bdi>) را بزنید.</>}</li>
      </ol>
      <details>
        <summary>آیکون را نمی‌بینید؟</summary>
        <p className="sm">{safari
          ? <>در <bdi>macOS 14</bdi> و بالاتر، از منوی <bdi>File</bdi> هم می‌توانید <bdi>Add to Dock</bdi> را انتخاب کنید.</>
          : browser === 'edge'
            ? <>از منوی سه‌نقطه، بخش <bdi>Apps</bdi> را باز کنید و نصب این سایت را بزنید.</>
            : <>از منوی سه‌نقطه کروم، <bdi>Cast, save, and share</bdi> و بعد <bdi>Install page as app</bdi> را انتخاب کنید.</>}
        </p>
      </details>
    </>
  );
}

export function InstallGuide() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(requested);
  const [install, setInstall] = useState<InstallPrompt | null>(null);

  function finish() {
    setOpen(false);
    setInstall(null);
    const url = new URL(location.href);
    url.searchParams.delete('install');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node || !open) return;
    function ready(event: Event) {
      event.preventDefault();
      setInstall(event as InstallPrompt);
    }
    node.showModal();
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', finish);
    return () => {
      node.close();
      window.removeEventListener('beforeinstallprompt', ready);
      window.removeEventListener('appinstalled', finish);
    };
  }, [open]);

  async function prompt() {
    if (!install) return;
    setInstall(null);
    try {
      if ((await install.prompt()).outcome === 'accepted') finish();
    } catch {
      // اگر مرورگر درخواست مستقیم را نپذیرد، راهنمای نصب دستی همچنان در دسترس است.
    }
  }

  if (!open) return null;
  const guide = detectGuide();
  const device = guide === 'ios' ? 'آیفون یا آیپد' : guide === 'android' ? 'اندروید' : guide.device;
  const toolbar = typeof guide === 'object' && guide.browser !== 'other' ? guide.browser : null;
  return (
    <dialog className="install-guide" ref={dialog} onCancel={finish} aria-modal="true" aria-labelledby="install-title">
      {toolbar && <ToolbarHint browser={toolbar} />}
      <div className="card install-card">
        <header className="rw">
          <Logo size={42} />
          <h2 className="t2" id="install-title" tabIndex={-1}>نصب بوملک روی {device}</h2>
        </header>
        <Steps guide={guide} />
        {install && (
          <button className="btn btn-lg btn-p" type="button" onClick={prompt}>
            {toolbar && <ToolbarIcon browser={toolbar} />}
            نصب بوملک
          </button>
        )}
        <button className="btn btn-lg btn-s" type="button" onClick={finish}>
          ادامه در مرورگر
        </button>
      </div>
    </dialog>
  );
}
