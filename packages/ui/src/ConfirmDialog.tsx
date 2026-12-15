import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './components';

export type ConfirmOptions = {
  title: string;
  text?: ReactNode;
  /** متن دکمهٔ انجام کار، مثل «بله، حذف شود» */
  yes: string;
  /** متن دکمهٔ ماندن؛ پیش‌فرض «انصراف» */
  no?: string;
  /** کار پاک‌کننده: نشانه و دکمهٔ قرمز */
  danger?: boolean;
};

/**
 * پرسش تأیید وسط صفحه، مثل یک هشدار.
 * Esc و کلیک بیرون = انصراف، و فوکوس اول روی انصراف است تا هیچ چیز با یک اشتباه پاک نشود.
 */
export function ConfirmDialog({ title, text, yes, no = 'انصراف', danger, onNo, onYes }: ConfirmOptions & { onNo: () => void; onYes: () => void }) {
  const noRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const noFn = useRef(onNo);
  noFn.current = onNo;

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    noRef.current?.focus();
    // روی window و پیش از همه: هر جا فوکوس باشد، Esc فقط همین پرسش را می‌بندد (نه پنل زیرین)
    // و میان‌برهایی مثل Ctrl+K زیر پنجره چیزی باز نمی‌کنند.
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        noFn.current();
      } else if (e.ctrlKey || e.metaKey || e.altKey) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      prev?.focus();
    };
  }, []);

  // فوکوس بین دکمه‌ها (و تیکی که در متن باشد) می‌چرخد و به صفحهٔ پشت پنجره نمی‌رود
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || !boxRef.current) return;
    const btns = boxRef.current.querySelectorAll<HTMLElement>('button, input');
    const first = btns[0];
    const last = btns[btns.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === boxRef.current)) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
  };

  return createPortal(
    <div
      className="overlay ld-ov"
      onMouseDown={(e) => {
        e.stopPropagation();
        onNo();
      }}
    >
      <div
        ref={boxRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="ld-title"
        aria-describedby={text ? 'ld-desc' : undefined}
        className="ld pop"
        // کلیک روی متن، فوکوس را در خود پنجره نگه می‌دارد نه روی body
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <span className={`ld-ic${danger ? ' bad' : ''}`} aria-hidden="true">
          <Icon name="warn" size="l" />
        </span>
        <h2 id="ld-title" className="t2">
          {title}
        </h2>
        {text && (
          <p id="ld-desc" className="ld-p">
            {text}
          </p>
        )}
        <div className="ld-act">
          <button type="button" className={`btn btn-lg ${danger ? 'btn-bad' : 'btn-s'}`} onClick={onYes}>
            {yes}
          </button>
          {/* در پاک کردن، انصراف دکمهٔ ساده است تا رنگ سبز «انجام بده» به نظر نرسد */}
          <button ref={noRef} type="button" className={`btn btn-lg ${danger ? 'btn-s' : 'btn-p'}`} onClick={onNo}>
            {no}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * `const [confirm, dialog] = useConfirm()`؛ `if (!(await confirm({...}))) return;` و `{dialog}` را جایی در خروجی بگذار.
 */
export function useConfirm() {
  const [req, setReq] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setReq({ ...o, resolve })), []);
  const done = (ok: boolean) => {
    req?.resolve(ok);
    setReq(null);
  };
  const dialog = req ? <ConfirmDialog {...req} onNo={() => done(false)} onYes={() => done(true)} /> : null;
  return [confirm, dialog] as const;
}
