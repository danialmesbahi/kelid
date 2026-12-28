import { useId, useRef, useState, useLayoutEffect } from 'react';
import { Icon } from '@kelid/ui';
import type { FilterOption } from './ui';
import './choice.css';

type Props<T extends string> = {
  label: string;
  value: T;
  options: FilterOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
};

// Position admin popovers inside the visual viewport, including the on-screen keyboard.
export function useAnchoredPopover(height: number, preferredWidth?: number) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const list = menu.current;
    const field = trigger.current;
    if (!list || !field) return;
    const place = () => {
      const rect = field.getBoundingClientRect();
      const viewport = window.visualViewport;
      const start = viewport?.offsetTop ?? 0;
      const end = start + (viewport?.height ?? window.innerHeight);
      const below = end - rect.bottom - 16;
      const above = rect.top - start - 16;
      const down = below >= height || below >= above;
      const width = preferredWidth ? Math.min(preferredWidth, window.innerWidth - 24) : rect.width;
      const left = preferredWidth ? Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12)) : rect.left;
      Object.assign(list.style, {
        width: width + 'px',
        left: left + 'px',
        maxHeight: Math.max(90, Math.min(320, down ? below : above)) + 'px',
        top: down ? rect.bottom + 6 + 'px' : 'auto',
        bottom: down ? 'auto' : window.innerHeight - rect.top + 6 + 'px',
      });
    };
    // Before the first paint, even when React batches the toggle event.
    const prepare = (e: Event) => {
      const opening = (e as ToggleEvent).newState === 'open';
      if (opening) place();
      setOpen(opening);
    };
    list.addEventListener('beforetoggle', prepare);
    if (!open) return () => list.removeEventListener('beforetoggle', prepare);
    place();
    const item = list.querySelector<HTMLElement>('[aria-selected=true], [aria-pressed=true]') ?? list.querySelector<HTMLElement>('button, a[href]');
    // A beforetoggle update can commit before the browser makes the popover focusable.
    const focus = requestAnimationFrame(() => {
      if (!item || !list.matches(':popover-open')) return;
      item.focus({ preventScroll: true });
      if (item.offsetTop + item.offsetHeight > list.clientHeight) list.scrollTop = item.offsetTop;
    });
    window.visualViewport?.addEventListener('resize', place);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      list.removeEventListener('beforetoggle', prepare);
      cancelAnimationFrame(focus);
      window.visualViewport?.removeEventListener('resize', place);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, height, preferredWidth]);
  return { id, trigger, menu, open };
}

export function Choice<T extends string>({ label, value, options, onChange, disabled }: Props<T>) {
  const { id, trigger, menu, open } = useAnchoredPopover(Math.min(options.length * 46 + 12, 320));
  const selected = options.find((o) => o.value === value);
  function close() {
    menu.current?.hidePopover();
    trigger.current?.focus({ preventScroll: true });
  }
  return (
    <div className="lbl ad-choice">
      <span id={id + '-label'}>{label}</span>
      <button
        className="fld"
        type="button"
        ref={trigger}
        popoverTarget={id}
        disabled={disabled || !options.length}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label + '، ' + (selected?.label ?? 'انتخاب کنید')}
        onKeyDown={(e) => {
          if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault();
            menu.current?.showPopover();
          }
        }}
      >
        <span>{selected?.label ?? 'انتخاب کنید'}</span>
        <Icon name="down" size="s" />
      </button>
      <div
        id={id}
        popover="auto"
        ref={menu}
        className="ad-dropdown"
        role="listbox"
        aria-labelledby={id + '-label'}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || e.key === 'Tab') {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
            }
            close();
            return;
          }
          const items = Array.from(e.currentTarget.querySelectorAll('button'));
          const pos = items.indexOf(e.target as HTMLButtonElement);
          const next: Record<string, number> = {
            ArrowDown: (pos + 1) % items.length,
            ArrowUp: (pos - 1 + items.length) % items.length,
            Home: 0,
            End: items.length - 1,
          };
          if (Object.hasOwn(next, e.key)) {
            e.preventDefault();
            items[next[e.key]!]!.focus();
          }
        }}
      >
        <div className="ad-opts">
          {options.map((o) => (
            <button
              type="button"
              role="option"
              key={o.value}
              tabIndex={-1}
              aria-selected={value === o.value}
              onClick={() => {
                onChange(o.value);
                close();
              }}
            >
              <span className="sp">{o.label}</span>
              {value === o.value && <Icon name="check" size="s" thick />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
