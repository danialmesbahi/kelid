import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@kelid/ui';
import { normalizeForSearch, toFaDigits } from '@kelid/core';
import { usePhone } from './usePhone';
import './picker.css';
import { useBackClose } from './useBackClose';

export type SelectOption<T extends string> = { value: T; label: string; hint?: string; lead?: ReactNode };

type Place = { top: number; left: number; width: number; up: boolean; max: number };

/** جای فهرست زیر فیلد (یا بالای آن اگر پایین جا نیست)؛ بیرون از پنجره رندر می‌شود تا بریده نشود. */
export function usePopoverPlace(open: boolean, anchor: React.RefObject<HTMLElement | null>, minWidth = 0, need = 260): Place | null {
  const [place, setPlace] = useState<Place | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      // صفحه‌کلید گوشی پایین صفحه را می‌پوشاند؛ جای واقعی همان بخش دیده‌شده (visualViewport) است
      const vv = window.visualViewport;
      const top0 = vv?.offsetTop ?? 0;
      const below = (vv ? top0 + vv.height : innerHeight) - r.bottom - 12;
      const above = r.top - top0 - 12;
      const up = below < need && above > below;
      const width = Math.max(r.width, minWidth);
      // راست‌به‌چپ: لبهٔ راست فهرست با لبهٔ راست فیلد یکی است و از صفحه بیرون نمی‌زند
      const left = Math.min(Math.max(8, r.right - width), innerWidth - width - 8);
      // max = همهٔ جای خالی؛ هر فهرست سقف خودش را جدا می‌گذارد تا هیچ‌وقت از صفحه بیرون نزند
      setPlace({ top: up ? r.top - 6 : r.bottom + 6, left, width, up, max: Math.max(120, (up ? above : below) - 6) });
    };
    update();
    addEventListener('resize', update);
    addEventListener('scroll', update, true);
    visualViewport?.addEventListener('resize', update);
    return () => {
      removeEventListener('resize', update);
      removeEventListener('scroll', update, true);
      visualViewport?.removeEventListener('resize', update);
    };
  }, [open, anchor, minWidth, need]);
  return open ? place : null;
}

/** بخشی از صفحه که واقعاً دیده می‌شود (بالای صفحه‌کلید گوشی)؛ برگهٔ پایین همیشه درست بالای صفحه‌کلید می‌نشیند. */
// top: چقدر از بالای صفحه بیرون از دید است؛ below: چقدر از پایین زیر صفحه‌کلید پنهان است
const readBox = () => {
  const vv = visualViewport;
  const full = document.documentElement.clientHeight;
  const top = vv?.offsetTop ?? 0;
  return { top, below: Math.max(0, full - top - (vv?.height ?? full)) };
};
function useVisibleBox() {
  const [box, setBox] = useState(readBox);
  useLayoutEffect(() => {
    const vv = visualViewport;
    if (!vv) return;
    // یک بار در هر فریم، و فقط وقتی واقعاً عوض شده؛ به‌روزرسانی پشت‌سرهم وسط حرکت صفحه برگه را می‌لرزاند
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const n = readBox();
        setBox((o) => (Math.abs(o.top - n.top) < 2 && Math.abs(o.below - n.below) < 2 ? o : n));
      });
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    // تا برگه باز است صفحهٔ زیرین تکان نخورد؛ iOS با فوکوس جعبهٔ نوشتن صفحه را جابه‌جا می‌کند.
    // جای اسکرول صفحه و هر قاب اسکرول‌خور دور فیلد را نگه می‌داریم و بعد از بستن همان‌جا برمی‌گردانیم.
    const winY = scrollY;
    const opener = document.activeElement;
    const frames: Array<[Element, number]> = [];
    for (let el = opener?.parentElement; el; el = el.parentElement) if (el.scrollTop > 0) frames.push([el, el.scrollTop]);
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      const back = () => {
        scrollTo({ top: winY, behavior: 'instant' });
        for (const [el, top] of frames) el.scrollTop = top;
      };
      back();
      // بعد از بسته شدن کیبورد iOS فقط تا وقتی فوکوس به فیلد دیگری نرفته، جای قبلی را برگردان.
      const restoreIfIdle = () => {
        if (document.activeElement === opener || document.activeElement === document.body) back();
      };
      requestAnimationFrame(restoreIfIdle);
      setTimeout(restoreIfIdle, 350);
    };
  }, []);
  return box;
}

/**
 * برگهٔ پایین گوشی برای فهرست‌ها، به سبک iOS.
 * «tall» برای فهرست‌های جستجودار: قد برگه ثابت است و با تایپ کوتاه و بلند نمی‌شود، و همیشه بالای صفحه‌کلید می‌ماند.
 */
export function PhoneSheet({ label, tall, typing, onClose, onKeyDown, action, children }: { label: string; tall?: boolean; /** جعبهٔ نوشتن همان اول فوکوس می‌گیرد */ typing?: boolean; onClose: () => void; onKeyDown?: (e: KeyboardEvent) => void; action?: ReactNode; children: ReactNode }) {
  const box = useVisibleBox();
  useBackClose(onClose);
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  // useModalScrollLock locks the page. Keep the tabs painted behind the sheet but out of the tab order.
  useLayoutEffect(() => {
    const tabs = document.querySelector<HTMLElement>('.shell > .mtab');
    if (!tabs || tabs.inert) return;
    tabs.inert = true;
    return () => { tabs.inert = false; };
  }, []);
  // صفحه‌خوان و صفحه‌کلید: فوکوس با باز شدن داخل برگه می‌رود و بعد از بستن به دکمه‌ای که آن را باز کرد برمی‌گردد
  useEffect(() => {
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!typing) sheet.current?.focus({ preventScroll: true });
    return () => { if (prev?.isConnected) prev.focus({ preventScroll: true }); };
  }, [typing]);
  // Tab از برگه بیرون نمی‌رود (پنجرهٔ مودال)
  const keepFocus = (e: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    if (e.key !== 'Tab' || !sheet.current) return;
    const all = [...sheet.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), textarea, select, [tabindex]:not([tabindex="-1"])')];
    const first = all[0], last = all[all.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && (document.activeElement === first || document.activeElement === sheet.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  // کشیدن برگه به پایین با انگشت (از دستگیره یا عنوان)، مثل برگه‌های iOS؛ کمی که پایین برود یا تند کشیده شود بسته می‌شود
  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    drag.current = { y: e.clientY, t: e.timeStamp, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (sheet.current) sheet.current.style.transition = 'none';
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !sheet.current) return;
    d.dy = Math.max(0, e.clientY - d.y);
    sheet.current.style.transform = `translateY(${d.dy}px)`;
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    const el = sheet.current;
    if (!d || !el) return;
    const fast = d.dy / Math.max(1, e.timeStamp - d.t) > 0.6;
    el.style.transition = 'transform 220ms var(--ease-out)';
    if (d.dy > 110 || (fast && d.dy > 30)) {
      el.style.transform = 'translateY(100%)';
      setTimeout(onClose, 200);
    } else el.style.transform = '';
  };
  return createPortal(
    // لایهٔ تیره همهٔ صفحه را می‌پوشاند؛ خود برگه تا زیر صفحه‌کلید ادامه دارد (پشت صفحه‌کلید هم رنگ برگه است، نه صفحهٔ زیرین)
    // و فقط محتوایش با padding بالای صفحه‌کلید می‌ماند
    <div className="kp-ov" onClick={onClose}>
      <div
        ref={sheet}
        className={`kp-sheet${tall ? ' tall' : ''}${typing ? ' typing' : ''}`}
        style={{ paddingBottom: box.below ? box.below : undefined, height: tall ? `calc(100% - ${box.top + 10}px - env(safe-area-inset-top))` : undefined }}
        role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onClick={(e) => e.stopPropagation()} onKeyDown={keepFocus}
        // مثل فهرست‌های iOS: با کشیدن فهرست صفحه‌کلید پایین می‌رود؛ وگرنه iOS کل صفحه را زیر برگه جابه‌جا می‌کند و برگه می‌پرد
        onTouchMove={(e) => {
          const a = document.activeElement;
          if (a instanceof HTMLInputElement && sheet.current?.contains(a) && !(e.target as Element).closest('.kp-search, .ps-search')) a.blur();
        }}>
        <div className="kp-drag" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <span className="kp-grab" aria-hidden="true" />
          <div className="kp-sheet-top">
            <b className="kp-sheet-t">{label}</b>
            {action ?? <button type="button" className="kp-x" onClick={onClose} aria-label="بستن"><Icon name="x" size="s" /></button>}
          </div>
        </div>
        {children}
      </div>
    </div>,
    document.getElementById('root') ?? document.body,
  );
}

/**
 * فهرست کشویی با ظاهر خود بوملک، به جای <select> که در هر ویندوز و گوشی شکل دیگری دارد.
 * با صفحه‌کلید کامل کار می‌کند: Enter/Space/↓ باز، ↑/↓ حرکت، Enter انتخاب، Esc بستن (فقط فهرست، نه پنجرهٔ دور آن).
 * بیشتر از ۷ گزینه که باشد، بالای فهرست جستجو دارد.
 */
export function Select<T extends string>({ value, options, onChange, label, placeholder, popClass = '', disabled, className = '' }: { value: T; options: Array<SelectOption<T>>; onChange: (v: T) => void; label: string; placeholder?: string; /** فهرست بالای لایه‌های بالاتر (مثل صفحهٔ ثبت‌نام) */ popClass?: string; disabled?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const id = useId();
  // روی گوشی فهرست برگه‌ای از پایین است، نه کشوی زیر فیلد: با باز شدن صفحه‌کلید جابه‌جا نمی‌شود و زیر انگشت می‌ماند
  const phone = usePhone();
  const place = usePopoverPlace(open && !phone, btn, 240);
  const cur = options.find((o) => o.value === value);
  const searchable = options.length > 7;
  const nq = normalizeForSearch(q);
  const shown = nq ? options.filter((o) => normalizeForSearch(`${o.label} ${o.hint ?? ''}`).includes(nq)) : options;

  const show = () => {
    setQ('');
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const close = (focus = true) => {
    setOpen(false);
    if (focus) btn.current?.focus({ preventScroll: true });
  };
  const choose = (o: SelectOption<T>) => {
    onChange(o.value);
    close();
  };

  const ready = phone ? open : !!place;
  useEffect(() => {
    if (!ready) return;
    // جستجو خودش فوکوس نمی‌گیرد (خواست مالک): اول فهرست دیده شود و صفحه‌کلید گوشی بی‌خواسته باز نشود
    list.current?.focus({ preventScroll: true });
    if (phone) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!list.current?.parentElement?.contains(t) && !btn.current?.contains(t)) close(false);
    };
    addEventListener('pointerdown', away, true);
    return () => removeEventListener('pointerdown', away, true);
  }, [ready, searchable, phone]);

  // گزینهٔ فعال همیشه در دید بماند
  useEffect(() => {
    const box = list.current;
    if (!box || box.scrollHeight <= box.clientHeight) return;
    box.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, ready]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(shown.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const o = shown[active];
      if (o) choose(o);
    } else if (e.key === 'Tab') close(false);
    // با صفحه‌کلید: نوشتن روی فهرست یکراست به جعبهٔ جستجو می‌رود
    else if (searchable && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && document.activeElement !== search.current) search.current?.focus();
  };

  const searchBox = searchable && (
    <div className="kp-search">
      <Icon name="search" size="s" />
      <input ref={search} value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} placeholder="جستجو…" aria-label={`جستجو در ${label}`} aria-controls={id} aria-activedescendant={shown[active] ? `${id}-${active}` : undefined} />
    </div>
  );
  const listBox = (
    <div ref={list} id={id} role="listbox" aria-label={label} tabIndex={-1} className="kp-list" aria-activedescendant={shown[active] ? `${id}-${active}` : undefined}>
      {shown.map((o, i) => (
        <div
          key={o.value}
          id={`${id}-${i}`}
          data-i={i}
          role="option"
          aria-selected={o.value === value}
          className={`kp-opt${i === active ? ' on' : ''}`}
          onPointerMove={() => i !== active && setActive(i)}
          onClick={() => choose(o)}
        >
          {o.lead}
          <span className="col" style={{ minWidth: 0, flex: 1 }}>
            <span className="kp-ol">{o.label}</span>
            {o.hint && <span className="xs mute kp-ol">{o.hint}</span>}
          </span>
          {o.value === value && <Icon name="check" size="s" thick />}
        </div>
      ))}
      {shown.length === 0 && <div className="kp-none xs mute">چیزی با «{toFaDigits(q)}» پیدا نشد.</div>}
    </div>
  );

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`fld kp-trigger ${className}`}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${cur?.label ?? placeholder ?? ''}`}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (open) onKey(e);
          else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            show();
          }
        }}
      >
        {cur?.lead}
        <span className={`kp-val${cur ? '' : ' faint'}`}>{cur?.label ?? placeholder}</span>
        <span className={`kp-chev${open ? ' up' : ''}`} aria-hidden="true"><Icon name="down" size="s" /></span>
      </button>
      {open && phone && (
        <PhoneSheet label={label} tall={searchable} onClose={() => close()} onKeyDown={onKey}>
          {searchBox}
          {listBox}
        </PhoneSheet>
      )}
      {open && !phone && place && createPortal(
        <div className={`kp-pop${place.up ? ' up' : ''} ${popClass}`} style={{ top: place.top, left: place.left, width: place.width, maxHeight: Math.min(place.max, searchable ? 410 : 362) }} onKeyDown={onKey}>
          {searchBox}
          {listBox}
        </div>,
        document.getElementById('root') ?? document.body,
      )}
    </>
  );
}
