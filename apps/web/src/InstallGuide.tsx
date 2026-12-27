import { useLayoutEffect, useRef, useState } from 'react';
import { Logo } from '@kelid/ui';

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const browserApi = navigator as Navigator & { install?: () => Promise<unknown>; standalone?: boolean };
const target = new URLSearchParams(location.search).get('install');
const requested = !window.kelid && (target === 'windows' || target === 'mac' || target === 'android')
  && !matchMedia('(display-mode: standalone)').matches && !browserApi.standalone;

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

function ManualInstall({ guide }: { guide: ReturnType<typeof detectGuide> }) {
  if (guide === 'android') return <>در منوی سه‌نقطه کروم، «افزودن به صفحه اصلی» و بعد «نصب» را بزنید.</>;
  if (guide === 'ios') return <>در سافاری، از منوی اشتراک‌گذاری <bdi>Add to Home Screen</bdi> و بعد <bdi>Add</bdi> را بزنید.</>;
  switch (guide.browser) {
    case 'safari': return <>در سافاری از منوی <bdi>File</bdi> گزینه <bdi>Add to Dock</bdi> و بعد <bdi>Add</bdi> را بزنید.</>;
    case 'edge': return <>از منوی سه‌نقطه اج، <bdi>Apps</bdi> و بعد <bdi>Install this site as an app</bdi> را بزنید.</>;
    case 'chrome': return <>از منوی سه‌نقطه کروم، <bdi>Cast, save, and share</bdi> و بعد <bdi>Install page as app</bdi> را بزنید.</>;
    default: return <>برای نصب، همین صفحه را در کروم{guide.device === 'مک' ? ' یا سافاری' : ' یا اج'} باز کنید.</>;
  }
}

export function InstallGuide() {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState(requested);
  const [deferred, setDeferred] = useState<InstallPrompt | null>(null);
  const [native, setNative] = useState(() => window.isSecureContext && typeof browserApi.install === 'function'
    && !!document.querySelector('link[rel="manifest"]'));
  const [prompting, setPrompting] = useState(false);
  const [help, setHelp] = useState(false);

  function finish() {
    if (!dialog.current) return;
    setOpen(false);
    setDeferred(null);
    const url = new URL(location.href);
    url.searchParams.delete('install');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node || !open) return;
    function ready(event: Event) {
      if (typeof (event as InstallPrompt).prompt !== 'function') return;
      event.preventDefault();
      setDeferred(event as InstallPrompt);
      setHelp(false);
    }
    node.showModal();
    title.current?.focus({ preventScroll: true });
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', finish);
    return () => {
      node.close();
      window.removeEventListener('beforeinstallprompt', ready);
      window.removeEventListener('appinstalled', finish);
    };
  }, [open]);

  async function prompt() {
    if (prompting || (!native && !deferred)) return;
    setPrompting(true);
    // Both APIs require a user gesture. A deferred prompt is single use.
    try {
      if (native && browserApi.install) {
        await browserApi.install();
        finish();
      } else if (deferred) {
        setDeferred(null);
        if ((await deferred.prompt()).outcome === 'accepted') finish();
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setNative(false);
        setHelp(true);
      }
    } finally {
      setPrompting(false);
      title.current?.focus({ preventScroll: true });
    }
  }

  if (!open) return null;
  const guide = detectGuide();
  const device = guide === 'ios' ? 'آیفون یا آیپد' : guide === 'android' ? 'اندروید' : guide.device;
  const toolbar = typeof guide === 'object' && guide.browser !== 'other' ? guide.browser : null;
  const direct = native || !!deferred || prompting;
  return (
    <dialog className="install-guide" ref={dialog} onCancel={finish} aria-modal="true" aria-labelledby="install-title" aria-describedby="install-description">
      <div className="card install-card">
        <header className="rw">
          <Logo size={42} />
          <h2 className="t2" id="install-title" ref={title} tabIndex={-1}>نصب بوملک روی {device}</h2>
        </header>
        <p className="install-body" id="install-description" role="status">
          {direct ? (prompting ? 'نصب را در پنجره مرورگر تأیید کنید.' : 'دکمه زیر را بزنید و نصب را در مرورگر تأیید کنید.')
            : help ? <ManualInstall guide={guide} /> : 'برای نصب بوملک از منوی مرورگر استفاده کنید.'}
        </p>
        <div className="install-actions">
          {direct ? (
            <button className="btn btn-lg btn-p" type="button" onClick={prompt} disabled={prompting}>
              {toolbar && <ToolbarIcon browser={toolbar} />}
              نصب بوملک
            </button>
          ) : (
            <button className="btn btn-lg btn-p" type="button" onClick={() => setHelp(!help)} aria-controls="install-description" aria-expanded={help}>
              {!help && toolbar && <ToolbarIcon browser={toolbar} />}
              {help ? 'بستن راهنما' : 'راهنمای نصب'}
            </button>
          )}
          <button className="btn btn-lg btn-g" type="button" onClick={finish}>
            ادامه در مرورگر
          </button>
        </div>
      </div>
    </dialog>
  );
}
