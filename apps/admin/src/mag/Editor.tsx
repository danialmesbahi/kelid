import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useBlocker } from 'react-router';
import { EditorContent, useEditor } from '@tiptap/react';
import { TableKit } from '@tiptap/extension-table';
import { Video, useClips } from './Video';
import { Ink } from './Ink';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { Choice } from '../Choice';
import { CheckBox, Icon, useConfirm, ConfirmDialog } from '@kelid/ui';
import { toFaDigits } from '@kelid/core';
import { storyHtml, magazineTime, magSlug, suggestMagSlug, topics, type MagPost, type MagSave, type Topic } from '@kelid/core/mag';
import { magAccess } from '@kelid/core/vendorAccess';
import { ApiError } from '../api';
import { useAuth } from '../auth';
import { errorText, useToast } from '../ui';
import { coverThumbnail, picture, Toolbar } from './Composer';

const extensions = [
  StarterKit.configure({ heading: { levels: [2, 3] }, codeBlock: false, code: false, link: { openOnClick: false, autolink: false, linkOnPaste: false } }),
  TableKit.configure({ table: { renderWrapper: true } }),
  Video,
  Ink,
  Image.configure({ allowBase64: true }),
];
function tehranLocal(value: string) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return parts.format(new Date(value)).replace(' ', 'T');
}
export default function Composer({ post }: { post?: MagPost }) {
  const { admin, call } = useAuth();
  const canPublish = magAccess(admin!) === 'magManager';
  const live = !!post?.publishAt && Date.parse(post.publishAt) <= Date.now();
  const editOnly = !!post?.publishAt && !canPublish;
  const [confirm, confirmation] = useConfirm();
  const toast = useToast(),
    navigate = useNavigate();
  const { search } = useLocation();
  const [title, setTitle] = useState(post?.title ?? '');
  const [summary, setSummary] = useState(post?.summary ?? '');
  const [slug, setSlug] = useState(post?.slug ?? '');
  const [category, setTopic] = useState<Topic>(post?.category ?? 'home');
  const [cover, setCover] = useState(post?.cover ?? '');
  const [coverAlt, setAlt] = useState(post?.coverAlt ?? '');
  const [seoTitle, setSeoTitle] = useState(post?.seoTitle ?? '');
  const [seoDescription, setDescription] = useState(post?.seoDescription ?? '');
  const [schedule, setSchedule] = useState(post?.publishAt && !live ? tehranLocal(post.publishAt) : '');
  const [scheduled, setScheduled] = useState(!!schedule);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [error, fail] = useState('');
  const dirty = useRef(false);
  const uploader = useRef<HTMLInputElement>(null);
  const block = useBlocker(() => dirty.current);
  useEffect(() => {
    function before(e: BeforeUnloadEvent) {
      if (dirty.current) e.preventDefault();
    }
    window.addEventListener('beforeunload', before);
    return () => window.removeEventListener('beforeunload', before);
  }, []);
  const editor = useEditor({
    extensions,
    content: post?.content,
    shouldRerenderOnTransaction: true,
    onUpdate: () => {
      dirty.current = true;
    },
    editorProps: {
      attributes: { class: 'bm-prose', dir: 'rtl', 'aria-label': 'متن مقاله', role: 'textbox', 'aria-multiline': 'true' },
      // Embedded images are converted and size-checked only by the upload control.
      transformPastedHTML: (html) => html.replace(/<img\b[^>]*>/gi, ''),
      handleDrop: (_v, e) => !!e.dataTransfer?.files.length,
    },
  });
  const clips = useClips(editor, post?.id, fail);
  const suggestion = suggestMagSlug(title);
  const cleanSlug = slug.trim() ? magSlug(slug) : suggestion;
  const when = scheduled && schedule ? new Date(schedule + ':00+03:30') : null;
  const words = editor?.getText().trim().split(/\s+/).filter(Boolean).length ?? 0;
  async function save(action: MagSave['action']) {
    if (!editor || busy) return;
    if (!title.trim()) return fail('عنوان مطلب را وارد کنید.');
    if (!cleanSlug) return fail('برای نشانی از حروف یا عدد استفاده کنید.');
    if (action !== 'draft' && (!summary.trim() || !words || !cover)) return fail('برای انتشار، خلاصه، متن و تصویر شاخص را کامل کنید.');
    if (action === 'schedule' && (!when || !(when.getTime() > Date.now()))) return fail('زمان انتشار باید در آینده باشد.');
    if (
      action === 'draft' &&
      post?.publishAt &&
      !(await confirm({ title: live ? 'مطلب از سایت برداشته شود؟' : 'زمان‌بندی لغو شود؟', text: 'مطلب در پیش‌نویس‌ها می‌ماند.', yes: 'تبدیل به پیش‌نویس' }))
    )
      return;
    if (
      action === 'publish' &&
      !live &&
      !(await confirm({ title: 'این مطلب منتشر شود؟', text: 'متن، عکس‌ها و ویدیوهای مطلب در بومگ نمایش داده می‌شوند.', yes: 'انتشار در سایت' }))
    )
      return;
    const rename = live && post.slug !== cleanSlug;
    if (
      rename &&
      !(await confirm({
        title: 'نشانی مطلب تغییر کند؟',
        text: 'لینک‌های قبلی بعد از انتشار به نشانی جدید هدایت می‌شوند.',
        yes: 'تغییر نشانی',
      }))
    )
      return;
    const input: MagSave = {
      rename,
      id: post?.id,
      revision: post?.revision,
      title,
      summary,
      slug: cleanSlug,
      category,
      cover,
      coverAlt,
      content: editor.getJSON(),
      seoTitle,
      seoDescription,
      action,
      schedule: action === 'schedule' ? when!.toISOString() : undefined,
    };
    const files = clips.uploads(input.content);
    if (!files) return fail('مجموع حجم ویدیوهای هر مطلب باید حداکثر ۴۰ مگابایت باشد.');
    if (new Blob([JSON.stringify(input)]).size > 6900000) return fail('حجم مطلب زیاد است. عکس‌های سبک‌تری انتخاب کنید.');
    setBusy(true);
    fail('');
    editor.setEditable(false, false);
    try {
      input.thumbnail = await coverThumbnail(cover);
      await call((a, t) => a.magSave(t, input, files));
      dirty.current = false;
      const success = {
        draft: 'پیش‌نویس ذخیره شد.',
        schedule: 'زمان انتشار ثبت شد.',
        update: 'مطلب به‌روز شد.',
        publish: live ? 'مطلب به‌روز شد.' : 'مطلب منتشر شد.',
      };
      toast(success[action]);
      void navigate('/mag' + search, { replace: true });
    } catch (e) {
      const messages: Record<string, string> = {
        duplicate_slug: 'این نشانی قبلا استفاده شده. یک نشانی دیگر انتخاب کنید.',
        stale: 'این مطلب هم‌زمان تغییر کرده. قبل از ادامه، نسخه تازه را بررسی کنید.',
        bad_time: 'زمان انتشار باید در آینده باشد.',
        invalid: 'متن، عکس‌ها و نشانی پیوندها را بررسی کنید.',
        bad_file: 'عکس یا ویدیو قابل پردازش نیست. فایل را بررسی کنید.',
        too_big: 'حجم فایل‌ها یا اندازه جدول بیش از حد مجاز است.',
        locked_slug: 'نشانی مقاله تغییر کرده. صفحه را دوباره باز کنید.',
      };
      fail(e instanceof ApiError ? (messages[e.code] ?? errorText(e)) : errorText(e));
      editor.setEditable(true, false);
      setBusy(false);
    }
  }
  const toggle = () => {
    setPreview(!preview);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  return (
    <>
      <header className="hd mag-hd">
        <Link to={'/mag' + search} className="btn btn-back">
          <Icon name="chr" size="s" />
          بومگ
        </Link>
        <h1 className="t1 sp">{post ? 'ویرایش مطلب' : 'مطلب جدید'}</h1>
        <button className="btn btn-s" onClick={toggle} disabled={busy}>
          <Icon name={preview ? 'edit' : 'eye'} size="s" />
          {preview ? 'ادامه ویرایش' : 'پیش‌نمایش'}
        </button>
      </header>
      <div className="bd">
        {preview && (
          <article className="card mg-preview">
            <span className="eb">
              {topics[category]} · {toFaDigits(Math.max(1, Math.ceil(words / 190)))} دقیقه مطالعه
            </span>
            <h1>{title || 'بدون عنوان'}</h1>
            <p>{summary}</p>
            {cover && <img src={cover} alt={coverAlt || title} />}
            <div className="bm-prose" dangerouslySetInnerHTML={{ __html: editor ? storyHtml(editor.getJSON()) : '' }} />
          </article>
        )}
        <div hidden={preview}>
          <div
            className="mg-layout"
            onChange={() => {
              dirty.current = true;
            }}
          >
            <div className="mg-fields">
              <label className="lbl">
                عنوان مطلب
                <input
                  className="fld mg-title"
                  maxLength={150}
                  disabled={busy}
                  placeholder="عنوان مطلب را بنویسید"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label className="lbl">
                خلاصه مطلب
                <textarea
                  className="fld"
                  maxLength={400}
                  rows={3}
                  disabled={busy}
                  placeholder="خواننده در این مطلب چه چیزی یاد می‌گیرد؟"
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                />
              </label>
              <div className="mg-article">
                <div className="rw">
                  <b className="sm sp">توضیحات و متن مقاله</b>
                  <span className="xs mute">{toFaDigits(words)} کلمه</span>
                </div>
                <div className="card mg-composer">
                  {editor && <Toolbar addVideo={clips.add} editor={editor} disabled={busy} onBusy={setBusy} fail={fail} />}
                  <EditorContent editor={editor} />
                </div>
              </div>
            </div>
            <div className="mg-fields">
              <div className="card mg-fields mg-options">
                <Choice
                  label="موضوع"
                  value={category}
                  disabled={busy}
                  options={Object.entries(topics).map(([v, label]) => ({ value: v as Topic, label }))}
                  onChange={(v) => {
                    dirty.current = true;
                    setTopic(v);
                  }}
                />
                <div className="mg-url">
                  <div className="rw">
                    <label className="lbl sp" htmlFor="mg-slug">
                      نشانی مطلب
                    </label>
                    {!editOnly && suggestion && cleanSlug !== suggestion && (
                      <button
                        className="mg-suggest"
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setSlug('');
                          dirty.current = true;
                        }}
                      >
                        پیشنهاد از عنوان
                      </button>
                    )}
                  </div>
                  <input
                    id="mg-slug"
                    className="fld"
                    dir="auto"
                    disabled={busy || editOnly}
                    maxLength={78}
                    value={slug}
                    placeholder={suggestion || 'از عنوان ساخته می‌شود'}
                    aria-describedby="mg-url-preview"
                    onChange={(e) => setSlug(e.target.value)}
                  />
                  <small id="mg-url-preview" className="mute" dir="ltr">
                    boomelk.ir/mag/<bdi>{cleanSlug || '…'}</bdi>/
                  </small>
                </div>
                <div className="col">
                  <b className="sm">تصویر شاخص</b>
                  <input
                    type="file"
                    ref={uploader}
                    aria-label="بارگذاری تصویر شاخص"
                    accept="image/png,image/webp,image/jpeg,image/avif"
                    hidden
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setBusy(true);
                      fail('');
                      try {
                        setCover(await picture(file));
                        dirty.current = true;
                      } catch (error) {
                        fail((error as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  />
                  <button className="mg-upload" type="button" disabled={busy} onClick={() => uploader.current?.click()}>
                    {cover && <img src={cover} alt={coverAlt} />}
                    <span>
                      <Icon name="cam" />
                      {cover ? 'تغییر عکس' : 'انتخاب از دستگاه'}
                    </span>
                  </button>
                </div>
                {cover && (
                  <label className="lbl">
                    توضیح تصویر
                    <input className="fld" maxLength={180} placeholder="برای خواننده‌های صفحه" value={coverAlt} onChange={(e) => setAlt(e.target.value)} />
                  </label>
                )}
              </div>
              <details className="card mg-options">
                <summary>تنظیمات سئو</summary>
                <div className="mg-fields">
                  <label className="lbl">
                    عنوان در گوگل
                    <input className="fld" value={seoTitle} maxLength={100} placeholder={title || 'عنوان مطلب'} onChange={(e) => setSeoTitle(e.target.value)} />
                  </label>
                  <label className="lbl">
                    توضیحات جستجو
                    <textarea
                      className="fld"
                      value={seoDescription}
                      rows={3}
                      maxLength={200}
                      placeholder={summary || 'خلاصه مطلب'}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </label>
                  <div className="mg-snippet">
                    <small dir="ltr">
                      boomelk.ir/mag/<bdi>{cleanSlug}</bdi>/
                    </small>
                    <b>{seoTitle || title || 'عنوان مطلب'} | بومگ</b>
                    <p>{seoDescription || summary}</p>
                  </div>
                </div>
              </details>
              {canPublish && !live && (
                <div className="card mg-options mg-fields">
                  <label className="chk">
                    <CheckBox label="زمان‌بندی انتشار" checked={scheduled} onChange={setScheduled} disabled={busy} />
                    زمان‌بندی انتشار
                  </label>
                  {scheduled ? (
                    <label className="lbl">
                      تاریخ و ساعت به وقت تهران
                      <input className="fld" type="datetime-local" value={schedule} onChange={(e) => setSchedule(e.target.value)} />
                      {when && Number.isFinite(when.getTime()) && <span className="xs mute">{magazineTime(when.toISOString(), true)}</span>}
                    </label>
                  ) : (
                    <span className="xs mute">تاریخ و ساعت انتشار خودکار ثبت می‌شود.</span>
                  )}
                </div>
              )}
              {post && <span className="xs mute">آخرین ویرایش · {magazineTime(post.updatedAt, true)}</span>}
            </div>
          </div>
        </div>
        <div className="mg-save">
          {editOnly && !busy && !error && (
            <span className="sm mute">{live ? 'با ذخیره، تغییرات در سایت نمایش داده می‌شود.' : 'زمان انتشار تغییر نمی‌کند.'}</span>
          )}
          {busy && (
            <span className="sm mute" role="status">
              در حال پردازش و ذخیره…
            </span>
          )}
          {error && <span role="alert">{error}</span>}
          <div className="rw">
            {editOnly ? (
              <button type="button" className="btn btn-p" disabled={busy} onClick={() => void save('update')}>
                <Icon name="check" size="s" />
                ذخیره تغییرات
              </button>
            ) : (
              <button type="button" className="btn btn-s" disabled={busy} onClick={() => void save('draft')}>
                {post?.publishAt ? 'تبدیل به پیش‌نویس' : 'ذخیره پیش‌نویس'}
              </button>
            )}
            {canPublish && (
              <button type="button" className="btn btn-p" disabled={busy} onClick={() => void save(scheduled ? 'schedule' : 'publish')}>
                <Icon name={scheduled ? 'cal' : 'check'} size="s" />
                {scheduled ? 'ثبت زمان انتشار' : live ? 'ذخیره تغییرات' : 'انتشار مطلب'}
              </button>
            )}
          </div>
        </div>
      </div>
      {confirmation}
      {block.state === 'blocked' && (
        <ConfirmDialog
          title="از ویرایش بیرون می‌روید؟"
          text="تغییرات ذخیره نشده از دست می‌روند."
          yes="خروج بدون ذخیره"
          danger
          onNo={block.reset}
          onYes={block.proceed}
        />
      )}
    </>
  );
}
