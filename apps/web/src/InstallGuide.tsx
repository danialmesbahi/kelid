import { useEffect, useRef, useState } from 'react';

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const target = new URLSearchParams(location.search).get('install');
const requested = !window.kelid && (target === 'windows' || target === 'mac' || target === 'android') && !matchMedia('(display-mode: standalone)').matches;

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

  useEffect(() => {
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
  const device = target === 'mac' ? 'مک' : target === 'windows' ? 'ویندوز' : 'اندروید';
  return (
    <dialog className="card install-guide" ref={dialog} onCancel={finish} aria-labelledby="install-title">
      <div className="col">
        <h2 className="t2" id="install-title">
          نصب بوملک روی {device}
        </h2>
        <p>با نصب نسخهٔ وب، بوملک را از آیکون خودش باز می‌کنید.</p>
        {target === 'mac' && (
          <p>
            در سافاری روی مک‌اواس ۱۴ به بالا، از منوی <bdi>File</bdi> گزینهٔ <bdi>Add to Dock</bdi> را انتخاب کنید و «افزودن» را بزنید.
          </p>
        )}
        {target === 'android' ? (
          <p>در کروم، منوی سه‌نقطه را باز کنید و «افزودن به صفحهٔ اصلی» و سپس «نصب» را بزنید.</p>
        ) : (
          <p>در کروم یا اِج، از نوار نشانی یا منوی مرورگر گزینهٔ نصب برنامه را انتخاب کنید.</p>
        )}
        {install && (
          <button className="btn btn-lg btn-p" type="button" onClick={prompt}>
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
