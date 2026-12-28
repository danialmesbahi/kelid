import { useEffect, useRef, useState, type FormEvent } from 'react';
import { formatDate, formatTime, normalizeForSearch, phoneDigits, toFaDigits } from '@kelid/core';
import { canEditManager, magRoles, vendorSections, type VendorRole } from '@kelid/core/vendorAccess';
import { CheckBox, Icon, Skeleton, useConfirm, type IconName } from '@kelid/ui';
import { ApiError, type Manager } from './api';
import { useAuth } from './auth';
import { message, Submit } from './Managers';
import { Choice } from './Choice';
import { Dialog, Phone, useLoad, useToast } from './ui';

const roles: Record<VendorRole, { label: string; icon: IconName }> = {
  offices: { label: 'دفترها', icon: 'files' },
  payments: { label: 'پرداخت‌ها', icon: 'receipt' },
  plans: { label: 'پلن‌ها و قیمت‌ها', icon: 'gem' },
  tickets: { label: 'پشتیبانی', icon: 'msg' },
  beta: { label: 'نظرها و خطاها', icon: 'warn' },
  magWriter: { label: 'نویسنده بومگ', icon: 'edit' },
  magManager: { label: 'مدیر بومگ', icon: 'shield' },
  all: { label: 'مدیریت کل', icon: 'shield' },
};
function roleSummary(m: Manager) {
  if (m.canInvite) return 'مدیر اصلی';
  const [first] = m.roles;
  return first && m.roles.length === 1 ? roles[first].label : `${toFaDigits(m.roles.length)} بخش`;
}

type Task = { action: 'create' } | { action: 'update' | 'remove' | 'restore'; manager: Manager };
function status(m: Manager) {
  if (m.disabled) return m.removed ? 'حذف شده' : 'غیرفعال';
  if (!m.pending) return 'فعال';
  if (m.expired) return 'رمز منقضی شده';
  return m.settingUp ? 'در حال تکمیل ورود' : 'در انتظار ورود';
}

export function Managers() {
  const { admin } = useAuth();
  const { data, slow, error, reload } = useLoad('managers', (a, t) => a.managers(t));
  const [revision, setDetails] = useState<string | null>(null);
  const details = data?.admins.find((m) => m.revision === revision);
  const [task, setTask] = useState<Task | null>(null);
  const [confirm, confirmation] = useConfirm();
  const [search, setSearch] = useState('');
  const [archived, setArchived] = useState(false);
  const query = normalizeForSearch(search.trim());
  const rows = data?.admins.filter(
    (m) => m.disabled === archived && (normalizeForSearch(m.name).includes(query) || normalizeForSearch(m.phone).includes(query.replace(/\s/g, ''))),
  );
  const disabledCount = data?.admins.filter((m) => m.disabled).length ?? 0;
  async function remove(manager: Manager) {
    if (
      await confirm({
        title: 'این عضو حذف شود؟',
        text: (
          <>
            {toFaDigits(manager.name)} با شماره <Phone value={manager.phone} /> دیگر به پنل دسترسی نخواهد داشت. سوابق او باقی می‌ماند.
          </>
        ),
        danger: true,
        yes: 'ادامه حذف',
      })
    )
      setTask({ action: 'remove', manager });
  }
  return (
    <>
      <header className="hd ad-managers-title">
        <div className="col">
          <span className="eb">تیم بوملک</span>
          <h1 className="t1">اعضا</h1>
        </div>
        <button type="button" className="btn btn-p" onClick={() => setTask({ action: 'create' })}>
          <Icon name="plus" size="s" />
          افزودن عضو
        </button>
      </header>
      <div className="bd">
        <section className="col manager-list" aria-label="فهرست اعضا">
          <div className="ad-tools">
            <div className="ad-search">
              <Icon name="search" size="s" />
              <input
                className="fld"
                type="search"
                aria-label="جستجوی اعضا"
                placeholder="جستجوی نام یا شماره موبایل"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {admin?.canInvite && (disabledCount > 0 || archived) && (
              <div className="seg" role="group" aria-label="نمایش اعضا">
                <button type="button" aria-pressed={!archived} onClick={() => setArchived(false)}>
                  اعضا
                </button>
                <button type="button" aria-pressed={archived} onClick={() => setArchived(true)}>
                  غیرفعال‌ها ({toFaDigits(disabledCount)})
                </button>
              </div>
            )}
          </div>
          {!!error && (
            <div role="alert" className="ad-note">
              فهرست اعضا به‌روز نشد.
              <button className="btn btn-s" onClick={reload}>
                تلاش دوباره
              </button>
            </div>
          )}
          {slow && <Skeleton w="100%" h={88} />}
          {rows &&
            (rows.length === 0 ? (
              <div className="card ad-empty">عضوی با این مشخصات پیدا نشد.</div>
            ) : (
              <div className="card ad-table">
                <div className="ad-row ad-head manager-line" aria-hidden="true">
                  <span>نام و شماره موبایل</span>
                  <span>دسترسی</span>
                  <span>وضعیت</span>
                  <span />
                </div>
                <ul className="manager-rows">
                  {rows.map((m) => (
                    <li key={m.revision}>
                      <button
                        type="button"
                        className="manager-line manager-open"
                        aria-haspopup="dialog"
                        onClick={() => {
                          setDetails(m.revision);
                          if (m.pending) reload();
                        }}
                      >
                        <span className="col ad-identity">
                          <span className="sm ad-ell">
                            <b>{toFaDigits(m.name)}</b>
                            {m.phone === admin?.phone && <span className="xs mute"> (شما)</span>}
                          </span>
                          <span className="xs mute">
                            <Phone value={m.phone} />
                          </span>
                        </span>
                        <span className="sm manager-summary">{roleSummary(m)}</span>
                        <span className={`sm manager-status ${m.disabled ? '' : m.pending ? 'ad-warn' : 'ad-ok'}`}>{status(m)}</span>
                        <Icon name="more" size="s" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
        </section>
      </div>
      {details && admin && (
        <Dialog title="مشخصات عضو" small onClose={() => setDetails(null)}>
          <div className="ad-dlg-bd">
            <div className="rw">
              <span className="col ad-identity sp">
                <b className="manager-name">{toFaDigits(details.name)}</b>
                <span className="sm mute">
                  <Phone value={details.phone} />
                </span>
              </span>
              <span className="sm mute">{status(details)}</span>
            </div>
            {details.pending && !details.disabled && !details.expired && !details.settingUp && details.temporaryUntil && (
              <PendingPassword key={details.revision} revision={details.revision} until={details.temporaryUntil} reload={reload} />
            )}
            {details.pending && !details.disabled && details.expired && canEditManager(admin, details) && (
              <span className="sm mute">برای ساخت رمز موقت تازه، «ویرایش» را بزنید.</span>
            )}
            <div className="col manager-permissions">
              <b className="sm">{details.canInvite || details.roles.includes('all') ? roleSummary(details) : 'بخش‌های مجاز'}</b>
              {details.canInvite || details.roles.includes('all') ? (
                <span className="sm mute">{details.canInvite ? 'همه بخش‌ها و مدیریت کامل تیم' : 'همه بخش‌ها، افزودن عضو و ویرایش اعضای بخش‌ها'}</span>
              ) : (
                details.roles.map((r) => (
                  <span className="rw sm" key={r}>
                    <Icon name={roles[r].icon} size="s" />
                    {roles[r].label}
                  </span>
                ))
              )}
            </div>
            {canEditManager(admin, details) && !details.disabled && (
              <div className="ad-dlg-ft">
                {admin.canInvite && (
                  <button
                    type="button"
                    className="btn btn-g ad-bad"
                    onClick={() => {
                      setDetails(null);
                      void remove(details);
                    }}
                  >
                    <Icon name="trash" size="s" />
                    حذف عضو
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-p"
                  onClick={() => {
                    setDetails(null);
                    setTask({ action: 'update', manager: details });
                  }}
                >
                  <Icon name="edit" size="s" />
                  ویرایش
                </button>
              </div>
            )}
            {admin.canInvite && details.removed && (
              <button
                type="button"
                className="btn btn-p"
                onClick={() => {
                  setDetails(null);
                  setTask({ action: 'restore', manager: details });
                }}
              >
                بازگردانی عضو
              </button>
            )}
          </div>
        </Dialog>
      )}
      {task && (
        <ManagerDialog
          task={task}
          members={data?.admins ?? []}
          close={() => setTask(null)}
          reload={reload}
          showNewMember={() => {
            setSearch('');
            setArchived(false);
          }}
          undo={(manager) => setTask({ action: 'restore', manager })}
        />
      )}
      {confirmation}
    </>
  );
}

type PasswordProps = { revision: string; until: string; reload: () => void };

function PendingPassword(props: PasswordProps) {
  const [value, show] = useState('');
  return <TemporaryPassword {...props} value={value} show={show} />;
}

function TemporaryPassword({ revision, until, reload, value, show }: PasswordProps & { value: string; show: (value: string) => void }) {
  const { call } = useAuth();
  const field = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [expired, setExpired] = useState(() => Date.parse(until) <= Date.now());
  useEffect(() => {
    const timer = setTimeout(() => {
      show('');
      setExpired(true);
      reload();
    }, Math.max(0, Date.parse(until) - Date.now()));
    return () => clearTimeout(timer);
  }, [until, reload, show]);
  useEffect(() => {
    if (!value) return;
    const timer = setTimeout(() => show(''), 30_000);
    return () => clearTimeout(timer);
  }, [value, show]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  async function read(copy: boolean) {
    if (busy) return;
    setBusy(true);
    setCopied(false);
    setError('');
    // حتی برای کپی رمز نمایان، مصرف شدن یا لغو آن را دوباره بررسی می‌کنیم.
    const request = call((a, t) => a.readTemporary(t, revision)).then((result) => {
      if (!field.current || Date.parse(result.temporaryUntil) <= Date.now()) throw new ApiError('stale');
      return result.temporary;
    });
    try {
      if (!copy) {
        show(await request);
        return;
      }
      try {
        // سافاری باید درخواست کپی را در همان رویداد کلیک دریافت کند.
        if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
          const text = request.then((secret) => new Blob([secret], { type: 'text/plain' }));
          const write = async () => navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })]);
          await Promise.all([text, write()]);
        } else {
          const secret = await request;
          await navigator.clipboard.writeText(secret);
        }
        setCopied(true);
      } catch {
        const secret = await request;
        if (!field.current) return;
        show(secret);
        setError('کپی خودکار انجام نشد. رمز را انتخاب و کپی کنید.');
      }
    } catch (err) {
      if (!field.current) return;
      show('');
      if (err instanceof ApiError && err.code === 'stale') {
        setError('رمز دیگر قابل نمایش نیست. برای ساخت رمز تازه از «ویرایش» استفاده کنید.');
        reload();
      } else setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  if (expired) return <span className="sm mute">اعتبار رمز موقت تمام شده است.</span>;
  return (
    <div className="col manager-temporary">
      <div className="rw">
        <b className="sm sp">رمز موقت</b>
        <button type="button" className="btn btn-s" disabled={busy} onClick={() => void read(true)} aria-live="polite">
          {copied ? 'کپی شد' : 'کپی رمز موقت'}
        </button>
      </div>
      <div className="vendor-pass">
        <input
          ref={field}
          className="fld num"
          dir="ltr"
          aria-label="رمز موقت"
          autoComplete="off"
          readOnly
          onFocus={(e) => e.target.select()}
          value={value}
          placeholder="••••••••••••••••"
        />
        <button
          type="button"
          className="ib ghost"
          aria-label={value ? 'پنهان کردن رمز موقت' : 'نمایش رمز موقت'}
          aria-pressed={!!value}
          disabled={busy}
          onClick={() => (value ? show('') : void read(false))}
        >
          <Icon name={value ? 'eyeOff' : 'eye'} size="s" />
        </button>
      </div>
      <span className="xs mute">معتبر تا {formatDate(new Date(until))}، ساعت {formatTime(until)}</span>
      {error && (
        <span className="sm ad-bad" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

function RolePicker({ selected, select, disabled }: { selected: VendorRole[]; select: (r: VendorRole[]) => void; disabled: boolean }) {
  const all = selected.includes('all');
  const options: VendorRole[] = ['all', ...vendorSections];
  function toggle(role: VendorRole, on: boolean) {
    if (role === 'all') {
      select(on ? [...selected, 'all'] : selected.filter((r) => r !== 'all'));
    } else if (!all) {
      select(on ? [...selected, role] : selected.filter((r) => r !== role));
    }
  }
  return (
    <fieldset className="ad-fs" disabled={disabled}>
      <legend className="lbl">سطح دسترسی</legend>
      <p className="xs mute">{all ? 'همه بخش‌ها و مدیریت تیم به‌جز اختیارات مدیر اصلی' : 'یک یا چند بخش را انتخاب کنید.'}</p>
      <div className="manager-choices">
        {options.map((r) => {
          const locked = all && r !== 'all';
          return (
            <label key={r} className="chk manager-choice">
              <CheckBox
                size={22}
                label={roles[r].label}
                checked={!locked && selected.includes(r)}
                disabled={locked}
                onChange={(checked) => toggle(r, checked)}
              />
              {roles[r].label}
            </label>
          );
        })}
      </div>
      {!all && <div className="col mag-role">
        <Choice label="دسترسی بومگ" value={magRoles.find(r => selected.includes(r)) ?? ''} disabled={disabled}
          options={[{ value: '', label: 'بدون دسترسی' }, ...magRoles.map(r => ({ value: r, label: roles[r].label }))]}
          onChange={value => {
            const rest = selected.filter(r => !magRoles.some(m => m === r));
            const role = magRoles.find(r => r === value);
            select(role ? [...rest, role] : rest);
          }} />
        <span className="xs mute">نویسنده فقط مطالب خودش را می‌بیند و ویرایش می‌کند. مدیر می‌تواند بنویسد و همه مطالب را ببیند، ویرایش و منتشر کند.</span>
      </div>}
      {all && <p className="xs mute">حذف و بازگردانی عضو، تغییر شماره و ویرایش مدیر کل فقط با مدیر اصلی است.</p>}
    </fieldset>
  );
}

function duplicateMessage(member: Manager) {
  if (member.removed) return 'این عضو حذف شده است. او را از بخش «غیرفعال‌ها» بازگردانید.';
  if (member.temporaryUntil) return 'این عضو در انتظار ورود است. برای کپی رمز موقت روی نام عضو بزنید.';
  if (member.pending) return 'این عضو قبلاً اضافه شده است. برای ساخت رمز تازه، در مشخصات عضو «ویرایش» را بزنید.';
  return 'این شماره قبلاً در فهرست اعضا ثبت شده است.';
}

function ManagerDialog({ task, members, close, reload, showNewMember, undo }: {
  task: Task;
  members: Manager[];
  close: () => void;
  reload: () => void;
  showNewMember: () => void;
  undo: (m: Manager) => void;
}) {
  const { call, admin } = useAuth();
  const toast = useToast();
  const { action } = task;
  const manager = task.action === 'create' ? null : task.manager;
  const editing = action === 'create' || action === 'update';
  const [name, setName] = useState(manager?.name ?? '');
  const [phone, setPhone] = useState(manager?.phone ?? '');
  const [choices, select] = useState<VendorRole[]>(manager?.roles ?? []);
  const selected: VendorRole[] = choices.includes('all') ? ['all'] : choices;
  const passwordField = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [temporary, setTemporary] = useState<{ revision: string; until: string }>();
  const [issuedPassword, showIssuedPassword] = useState('');
  const [mobile] = useState(() => matchMedia('(max-width: 767px)').matches);
  const [review, setReview] = useState(false);
  const details = mobile && editing && !review;
  const title = { create: 'افزودن عضو', update: 'ویرایش عضو', remove: 'تأیید حذف عضو', restore: 'بازگردانی عضو' }[action];
  const newPassword = action === 'create' || (manager?.pending && action !== 'remove');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (!/^09\d{9}$/.test(phone)) return setError('شماره موبایل ۱۱ رقمی عضو را وارد کنید.');
    if (action === 'create') {
      const existing = members.find((m) => m.phone === phone);
      if (existing) return setError(duplicateMessage(existing));
    }
    if (!selected.length) return setError('حداقل یک نقش انتخاب کنید.');
    if (details) {
      setError('');
      setReview(true);
      return;
    }
    // تکمیل خودکار مرورگر همیشه رویداد تغییر فیلد را نمی‌فرستد.
    const field = passwordField.current;
    const password = field?.value;
    if (!password) {
      field?.focus();
      return setError('رمز عبور خودتان را وارد کنید.');
    }
    setError('');
    setBusy(true);
    try {
      const fields = { name: name.trim(), phone, roles: selected, password };
      const result = await call((a, t) =>
        task.action === 'create'
          ? a.createManager(t, fields)
          : task.action === 'update'
            ? a.updateManager(t, { ...fields, revision: task.manager.revision })
            : a.changeManager(t, task.action, { password, revision: task.manager.revision }),
      );
      reload();
      if (result.temporary && result.temporaryUntil) {
        if (action === 'create') showNewMember();
        showIssuedPassword(result.temporary);
        setTemporary({ revision: result.revision, until: result.temporaryUntil });
        return;
      }
      if (newPassword) {
        setError('رمز موقت دریافت نشد. فهرست اعضا را بررسی کنید و از «ویرایش» رمز تازه بسازید.');
        return;
      }
      close();
      if (action === 'remove' && manager)
        toast('دسترسی عضو قطع شد.', { action: { label: 'برگرداندن', run: () => undo({ ...manager, revision: result.revision }) } });
      else toast(action === 'restore' ? 'دسترسی عضو بازگردانده شد.' : 'تغییرات عضو ذخیره شد.');
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'stale' || err.code === 'already')) reload();
      setError(err instanceof ApiError && err.code === 'bad_login' ? 'رمز عبور شما درست نیست.' : message(err));
    } finally {
      if (field) field.value = '';
      setBusy(false);
    }
  }
  return (
    <Dialog
      key={temporary ? 'result' : 'form'}
      dismissOnBackdrop={!temporary}
      title={temporary ? 'رمز موقت آماده است' : title}
      onClose={() => {
        if (busy) return;
        if (review && !temporary) {
          setError('');
          setReview(false);
        } else close();
      }}
      small={!editing || !!temporary}
    >
      {temporary ? (
        <div className="ad-dlg-bd">
          <div className="rw manager-recipient">
            <b className="ad-ell">{toFaDigits(name.trim()) || 'عضو بوملک'}</b>
            <Phone value={phone} />
          </div>
          <TemporaryPassword {...temporary} reload={reload} value={issuedPassword} show={showIssuedPassword} />
          <p className="sm mute">این رمز تا ۲۴ ساعت و فقط برای اولین ورود معتبر است. آن را فقط به خود عضو بدهید.</p>
          <p className="sm mute">عضو جدید شماره و این رمز را وارد می‌کند، کد دومرحله‌ای را خالی می‌گذارد و «ورود» را می‌زند. سپس رمز شخصی و تأیید دومرحله‌ای خودش را تنظیم می‌کند.</p>
          <div className="ad-dlg-ft">
            <button type="button" className="btn btn-s" onClick={close}>
              بستن
            </button>
          </div>
        </div>
      ) : (
        <form className="manager-form" onSubmit={submit} onChange={() => setError('')} noValidate>
          <div className="ad-dlg-bd manager-body">
            {editing && !review ? (
              <>
                <div className="manager-fields">
                  <label className="lbl">
                    شماره موبایل
                    <input
                      className="fld num"
                      type="tel"
                      dir="ltr"
                      inputMode="numeric"
                      readOnly={busy || (!!manager && !admin?.canInvite)}
                      maxLength={30}
                      value={phone}
                      onChange={(e) => setPhone(phoneDigits(e.target.value))}
                      autoComplete="off"
                    />
                  </label>
                  <label className="lbl">
                    نام عضو (اختیاری)
                    <input className="fld" maxLength={100} readOnly={busy} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
                  </label>
                </div>
                <RolePicker selected={choices} select={select} disabled={busy} />
                {action === 'update' && (
                  <p className="sm mute">
                    {newPassword ? 'با ذخیره، رمز موقت قبلی باطل و رمز تازه صادر می‌شود.' : 'پس از ذخیره، عضو باید دوباره وارد پنل شود.'}
                  </p>
                )}
              </>
            ) : (
              <div className="col">
                <div className="rw manager-recipient">
                  <b className="ad-ell">{toFaDigits(name.trim()) || 'عضو بوملک'}</b>
                  <Phone value={phone} />
                </div>
                <span className="sm mute">{selected.map((r) => roles[r].label).join('، ')}</span>
                {newPassword && <span className="sm mute">برای این عضو رمز موقت تازه صادر می‌شود.</span>}
              </div>
            )}
            {!details && (
              <label className="lbl">
                رمز خودتان
                <input ref={passwordField} className="fld" type="password" dir="ltr" autoComplete="current-password" readOnly={busy} />
              </label>
            )}
          </div>
          <div className="manager-actions">
            <Submit
              busy={busy}
              error={error}
              title={
                details ? 'ادامه' : newPassword ? 'ساخت رمز موقت' : action === 'remove' ? 'حذف عضو' : action === 'restore' ? 'بازگردانی عضو' : 'ذخیره تغییرات'
              }
              danger={action === 'remove'}
            />
          </div>
        </form>
      )}
    </Dialog>
  );
}
