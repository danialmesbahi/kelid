import { Mark, type Editor } from '@tiptap/core';
import { Icon } from '@kelid/ui';
import { isMagInk, magInks, type MagInk } from '@kelid/core/mag';
import { useAnchoredPopover } from '../Choice';

export const Ink = Mark.create({
  name: 'ink',
  addAttributes() {
    return { color: { default: null, parseHTML: (el) => el.dataset.ink } };
  },
  parseHTML() {
    return [{ tag: 'span[data-ink]', getAttrs: (el) => (isMagInk(el.dataset.ink) ? {} : false) }];
  },
  renderHTML({ mark }) {
    const { color } = mark.attrs;
    return ['span', isMagInk(color) ? { 'data-ink': color } : {}, 0];
  },
});

const colors = Object.keys(magInks) as MagInk[];

export function InkPicker({ editor, disabled }: { editor: Editor; disabled: boolean }) {
  const { id, trigger, menu, open } = useAnchoredPopover(192, 262);
  const active = colors.find((color) => editor.isActive('ink', { color }));
  function apply(color?: MagInk) {
    menu.current?.hidePopover();
    const action = editor.chain().focus();
    if (color) action.setMark('ink', { color }).run();
    else action.unsetMark('ink').run();
  }
  return (
    <>
      <button
        type="button"
        ref={trigger}
        className="mg-ink-trigger"
        disabled={disabled}
        title="رنگ متن"
        aria-label="رنگ متن"
        aria-expanded={open}
        aria-controls={id}
        popoverTarget={id}
        onMouseDown={(e) => e.preventDefault()}
      >
        <span data-ink={active} aria-hidden="true">
          A
        </span>
        رنگ متن
        <Icon name="down" size="s" />
      </button>
      <div id={id} ref={menu} popover="auto" role="group" className="ad-dropdown mg-ink" aria-label="انتخاب رنگ متن">
        <div className="mg-swatches">
          {colors.map((color) => (
            <button type="button" key={color} aria-pressed={active === color} onMouseDown={(e) => e.preventDefault()} onClick={() => apply(color)}>
              <span data-ink={color}>{active === color && <Icon name="check" size="s" thick />}</span>
              {magInks[color]}
            </button>
          ))}
        </div>
        <button type="button" className="mg-ink-reset" onMouseDown={(e) => e.preventDefault()} onClick={() => apply()}>
          <Icon name="x" size="s" />
          رنگ پیش‌فرض
        </button>
      </div>
    </>
  );
}
