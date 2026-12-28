import { useEffect, useRef, useState } from 'react';
import { type Editor } from '@tiptap/react';
import { CheckBox, Icon } from '@kelid/ui';
import { toFaDigits } from '@kelid/core';
import { magVideoLimit, safeLink } from '@kelid/core/mag';
import { Dialog } from '../ui';
import { InkPicker } from './Ink';

async function resize(src: string, edge: number, quality: number) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', quality);
}

// A missing preview should never prevent the article from being saved.
export async function coverThumbnail(cover: string) {
  if (!cover) return;
  const data = await resize(cover, 192, 0.73).catch(() => '');
  return data.startsWith('data:image/webp;base64,') && data.length < 32000 ? data : undefined;
}

export async function picture(file: File) {
  if (!['image/jpeg', 'image/webp', 'image/png', 'image/avif'].includes(file.type) || file.size > 15000000)
    throw Error('عکس JPG، WebP، AVIF یا PNG تا ۱۵ مگابایت انتخاب کنید.');
  const url = URL.createObjectURL(file);
  try {
    const data = await resize(url, 1680, 0.86);
    if (!data.startsWith('data:image/webp;') || data.length > 2000000) throw Error();
    return data;
  } catch {
    throw Error('این عکس قابل پردازش نیست. یک عکس سبک‌تر انتخاب کنید.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Dimension({ label, value, update, max }: { label: string; value: number; update: (n: number) => void; max: number }) {
  return (
    <div className="mg-dim">
      <span>{label}</span>
      <div>
        <button type="button" aria-label={'افزایش ' + label} disabled={value >= max} onClick={() => update(value + 1)}>
          <Icon name="plus" size="s" />
        </button>
        <output>{toFaDigits(value)}</output>
        <button type="button" aria-label={'کاهش ' + label} disabled={value <= 1} onClick={() => update(value - 1)}>
          <Icon name="minus" size="s" />
        </button>
      </div>
    </div>
  );
}

export function Toolbar({
  editor,
  disabled,
  onBusy,
  fail,
  addVideo,
}: {
  addVideo: (file: File, title: string) => void;
  editor: Editor;
  disabled: boolean;
  onBusy: (v: boolean) => void;
  fail: (msg: string) => void;
}) {
  const [dialog, open] = useState<'link' | 'image' | 'video' | 'table' | 'caption'>();
  const [title, setTitle] = useState('');
  const [clip, setClip] = useState<File>();
  const videoInput = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [header, setHeader] = useState(true);
  const inTable = editor.isActive('table');
  const media = editor.isActive('image') ? 'image' : editor.isActive('video') ? 'video' : undefined;
  const captions = { link: 'افزودن پیوند', image: 'عکس داخل مطلب', video: 'ویدیو داخل مطلب', table: 'افزودن جدول', caption: 'ویرایش توضیحات' };
  function close() {
    open(undefined);
    setClip(undefined);
    setUrl('');
    warn('');
  }
  const [url, setUrl] = useState('');
  useEffect(
    () => () => {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    },
    [url],
  );
  const [label, setLabel] = useState('');
  const [issue, warn] = useState('');
  const uploader = useRef<HTMLInputElement>(null);
  const items: [string, string, () => void, boolean?][] = [
    ['برگشت', '↶', () => editor.chain().focus().undo().run()],
    ['تکرار', '↷', () => editor.chain().focus().redo().run()],
    ['تیتر اصلی متن', 'H2', () => editor.chain().focus().toggleHeading({ level: 2 }).run(), editor.isActive('heading', { level: 2 })],
    ['زیرتیتر', 'H3', () => editor.chain().focus().toggleHeading({ level: 3 }).run(), editor.isActive('heading', { level: 3 })],
    ['پررنگ', 'B', () => editor.chain().focus().toggleBold().run(), editor.isActive('bold')],
    ['مورب', 'I', () => editor.chain().focus().toggleItalic().run(), editor.isActive('italic')],
    ['زیرخط', 'U', () => editor.chain().focus().toggleUnderline().run(), editor.isActive('underline')],
    ['نقل قول', '❞', () => editor.chain().focus().toggleBlockquote().run(), editor.isActive('blockquote')],
    ['فهرست', '• فهرست', () => editor.chain().focus().toggleBulletList().run(), editor.isActive('bulletList')],
    ['شماره‌گذاری', '۱. فهرست', () => editor.chain().focus().toggleOrderedList().run(), editor.isActive('orderedList')],
  ];
  const selection = editor.state.selection;
  return (
    <div className="mg-toolbar" role="group" aria-label="قالب‌بندی متن">
      <div className="mg-type">
        {items.map(([name, caption, run, active]) => (
          <button
            type="button"
            disabled={disabled}
            key={name}
            title={name}
            aria-label={name}
            aria-pressed={active}
            onMouseDown={(e) => e.preventDefault()}
            onClick={run}
          >
            {caption}
          </button>
        ))}
        <InkPicker editor={editor} disabled={disabled || !!media} />
        <button
          type="button"
          disabled={disabled}
          aria-pressed={editor.isActive('link')}
          onClick={() => {
            warn('');
            setUrl(editor.getAttributes('link').href ?? '');
            setLabel(editor.state.doc.textBetween(selection.from, selection.to, ' '));
            open('link');
          }}
        >
          پیوند
        </button>
        <button type="button" disabled={disabled || inTable} onClick={() => editor.chain().focus().setHorizontalRule().run()}>
          جداکننده
        </button>
      </div>
      <div className="mg-insert">
        <button type="button" disabled={disabled || inTable} onClick={() => uploader.current?.click()}>
          <Icon name="cam" size="s" />
          عکس
        </button>
        <button type="button" disabled={disabled || inTable} onClick={() => videoInput.current?.click()}>
          <Icon name="play" size="s" />
          ویدیو
        </button>
        <button type="button" disabled={disabled || inTable} onClick={() => open('table')}>
          <Icon name="grid" size="s" />
          جدول
        </button>
      </div>
      {inTable && (
        <div className="mg-table-actions">
          <button type="button" disabled={disabled} onClick={() => editor.chain().focus().addRowAfter().run()}>
            افزودن ردیف
          </button>
          <button type="button" disabled={disabled} onClick={() => editor.chain().focus().addColumnAfter().run()}>
            افزودن ستون
          </button>
          <button type="button" disabled={disabled} onClick={() => editor.chain().focus().toggleHeaderRow().run()}>
            عنوان ستون‌ها
          </button>
          <button type="button" disabled={disabled} onClick={() => editor.chain().focus().deleteRow().run()}>
            حذف ردیف
          </button>
          <button type="button" disabled={disabled} onClick={() => editor.chain().focus().deleteColumn().run()}>
            حذف ستون
          </button>
          <button type="button" disabled={disabled} className="mg-remove" onClick={() => editor.chain().focus().deleteTable().run()}>
            حذف جدول
          </button>
        </div>
      )}
      {media && (
        <div className="mg-table-actions">
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              const attrs = editor.getAttributes(media);
              setLabel(attrs.alt ?? '');
              setTitle(attrs.title ?? '');
              open('caption');
            }}
          >
            ویرایش توضیحات
          </button>
          <button type="button" disabled={disabled} className="mg-remove" onClick={() => editor.chain().focus().deleteSelection().run()}>
            حذف {media === 'image' ? 'عکس' : 'ویدیو'}
          </button>
        </div>
      )}
      <input
        ref={videoInput}
        type="file"
        accept="video/mp4,video/webm"
        hidden
        aria-label="ویدیو داخل مطلب"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          fail('');
          warn('');
          if (!['video/mp4', 'video/webm'].includes(file.type) || file.size > magVideoLimit || file.size === 0)
            return fail('ویدیوی MP4 یا WebM تا ۴۰ مگابایت انتخاب کنید.');
          setTitle('');
          setClip(file);
          setUrl(URL.createObjectURL(file));
          open('video');
        }}
      />
      <input
        ref={uploader}
        type="file"
        hidden
        accept="image/png,image/webp,image/jpeg,image/avif"
        aria-label="عکس داخل مطلب"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          onBusy(true);
          warn('');
          fail('');
          try {
            setUrl(await picture(file));
            setTitle('');
            setLabel('');
            open('image');
          } catch (error) {
            fail((error as Error).message);
          } finally {
            onBusy(false);
          }
        }}
      />
      {dialog && (
        <Dialog title={captions[dialog]} onClose={close} small>
          <form
            className="ad-dlg-bd mg-fields"
            onSubmit={(e) => {
              e.preventDefault();
              if (dialog === 'link') {
                const href = safeLink(url.trim());
                if (!href) return warn('نشانی کامل با https یا http وارد کنید.');
                const action = editor.chain().focus();
                if (!selection.empty || editor.isActive('link')) action.extendMarkRange('link').setLink({ href }).run();
                else action.insertContent({ type: 'text', text: label.trim() || href, marks: [{ type: 'link', attrs: { href } }] }).run();
              } else if (dialog === 'table') {
                editor.chain().focus().insertTable({ rows, cols, withHeaderRow: header }).run();
              } else if (dialog === 'caption' && media) {
                editor
                  .chain()
                  .focus()
                  .updateAttributes(media, { title: title.trim(), ...(media === 'image' ? { alt: label.trim() } : {}) })
                  .run();
              } else if (dialog === 'video' && clip) {
                if (issue) return;
                addVideo(clip, title.trim());
              } else if (dialog === 'image') editor.chain().focus().setImage({ src: url, alt: label.trim(), title: title.trim() }).run();
              close();
            }}
          >
            {dialog === 'table' && (
              <>
                <div className="mg-table-dims">
                  <Dimension label="ردیف" value={rows} update={setRows} max={30} />
                  <Dimension label="ستون" value={cols} update={setCols} max={12} />
                </div>
                <label className="chk">
                  <CheckBox checked={header} onChange={setHeader} label="ردیف اول عنوان جدول باشد" />
                  ردیف اول عنوان جدول باشد
                </label>
              </>
            )}
            {dialog === 'image' && <img className="mg-thumb" src={url} alt="" />}
            {dialog === 'video' && url && (
              <video controls playsInline className="mg-thumb" src={url} onError={() => warn('این ویدیو قابل پخش نیست. فایل دیگری انتخاب کنید.')} />
            )}
            {dialog === 'link' && (
              <label className="lbl">
                نشانی پیوند
                <input className="fld" type="url" required dir="ltr" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
              </label>
            )}
            {(dialog === 'image' || (dialog === 'caption' && media === 'image') || (dialog === 'link' && selection.empty && !editor.isActive('link'))) && (
              <label className="lbl">
                {dialog === 'link' ? 'متن پیوند' : 'توضیح عکس'}
                <input className="fld" maxLength={180} value={label} onChange={(e) => setLabel(e.target.value)} />
              </label>
            )}
            {['video', 'image', 'caption'].includes(dialog) && (
              <label className="lbl">
                زیرنویس (اختیاری)
                <input className="fld" maxLength={180} value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>
            )}
            {dialog === 'video' && <span className="xs mute">مجموع ویدیوهای هر مطلب تا ۴۰ مگابایت</span>}
            {issue && <p role="alert">{issue}</p>}
            <div className="ad-dlg-ft">
              {dialog === 'link' && editor.isActive('link') && (
                <button
                  type="button"
                  className="btn btn-g"
                  onClick={() => {
                    editor.chain().focus().extendMarkRange('link').unsetLink().run();
                    open(undefined);
                  }}
                >
                  حذف پیوند
                </button>
              )}
              <button type="submit" disabled={dialog === 'video' && (!url || !!issue)} className="btn btn-p">
                تأیید
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
