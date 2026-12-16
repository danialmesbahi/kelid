import { useState, type FormEvent } from 'react';
import { toEnDigits } from '@kelid/core';
import { Skeleton } from '@kelid/ui';
import { api, ApiError, type ManagerSetup } from './api';
import { useAuth } from './auth';
import { Dialog, Phone, useLoad } from './ui';

function message(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'offline':
        return 'اتصال به سرور برقرار نشد. دوباره امتحان کنید.';
      case 'locked':
      case 'too_many':
        return 'تعداد تلاش‌ها زیاد است. کمی بعد دوباره امتحان کنید.';
      case 'already':
        return 'این شماره قبلاً برای مدیر دیگری ثبت شده است.';
      case 'bad_login':
        return 'رمز خودتان و کد جدید دومرحله‌ای را بررسی کنید.';
      case 'bad_code':
        return 'دعوت‌نامه یا کد دومرحله‌ای معتبر نیست. مهلت دعوت را هم بررسی کنید.';
      case 'too_small':
        return 'برای رمز حداقل ۱۲ نویسه وارد کنید.';
    }
  }
  return 'درخواست انجام نشد. اطلاعات را بررسی و دوباره تلاش کنید.';
}

function Factor({ code, setCode }: { code: string; setCode: (value: string) => void }) {
  return (
    <label className="lbl">
      کد دومرحله‌ای
      <input
        className="fld num vendor-otp"
        type="text"
        inputMode="numeric"
        dir="ltr"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder="کد شش‌رقمی"
        value={code}
        onChange={(e) => setCode(toEnDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
      />
    </label>
  );
}

function Submit({ busy, error, title }: { busy: boolean; error: string; title: string }) {
  return (
    <>
      {error && (
        <p className="vendor-feedback bad" role="alert">
          {error}
        </p>
      )}
      <div className="ad-dlg-ft">
        <button className="btn btn-p btn-lg btn-w" type="submit" disabled={busy} aria-busy={busy}>
          {busy ? 'در حال بررسی…' : title}
        </button>
      </div>
    </>
  );
}

export function Managers({ onClose }: { onClose: () => void }) {
  const { call } = useAuth();
  const { data, slow, error: loadError, reload } = useLoad('managers', (a, t) => a.managers(t));
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState('');
  const [copied, setCopied] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!name.trim() || !/^09\d{9}$/.test(phone)) return setError('نام و شماره موبایل ۱۱ رقمی مدیر جدید را وارد کنید.');
    if (!password || code.length !== 6) return setError('رمز خودتان و کد شش‌رقمی تازه را وارد کنید.');
    setError('');
    setBusy(true);
    try {
      const r = await call((a, t) => a.inviteManager(t, { name: name.trim(), phone, password, code }));
      setInvite(r.invite);
    } catch (err) {
      setError(message(err));
    } finally {
      setCode('');
      setPassword('');
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(invite);
      setCopied(true);
      setError('');
    } catch {
      setError('متن دعوت‌نامه را انتخاب و کپی کنید.');
    }
  }
  return (
    <Dialog title={invite ? 'دعوت‌نامه آماده است' : adding ? 'افزودن مدیر' : 'مدیران پنل'} onClose={onClose}>
      {invite ? (
        <div className="ad-dlg-bd">
          <p>
            دعوت‌نامه را فقط از راهی امن به <b>{name}</b> بدهید. هرکس آن را داشته باشد تا ۱۵ دقیقه می‌تواند این حساب مدیریتی را فعال کند.
          </p>
          <p className="sm mute">مدیر جدید در صفحه ورود پنل، «دعوت‌نامه مدیریت دارم» را انتخاب کند و رمز و برنامه دومرحله‌ای خودش را تنظیم کند.</p>
          <textarea
            className="fld"
            rows={3}
            dir="ltr"
            aria-label="دعوت‌نامه یک‌بارمصرف"
            spellCheck={false}
            readOnly
            onFocus={(e) => e.target.select()}
            value={invite}
          />
          {error && (
            <p role="alert" className="vendor-feedback bad">
              {error}
            </p>
          )}
          <div className="ad-dlg-ft">
            <button type="button" className="btn btn-s" onClick={onClose}>
              بستن
            </button>
            <button type="button" className="btn btn-p" onClick={copy}>
              {copied ? 'کپی شد' : 'کپی دعوت‌نامه'}
            </button>
          </div>
        </div>
      ) : adding ? (
        <form className="ad-dlg-bd" onSubmit={submit} noValidate>
          <p className="sm mute">مدیر جدید به دفترها، اشتراک‌ها، پرداخت‌ها و پشتیبانی دسترسی دارد. فقط مدیر اصلی می‌تواند مدیر دیگری اضافه کند.</p>
          <label className="lbl">
            نام مدیر جدید
            <input className="fld" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </label>
          <label className="lbl">
            موبایل مدیر جدید
            <input
              className="fld num"
              type="tel"
              dir="ltr"
              inputMode="numeric"
              maxLength={11}
              value={phone}
              onChange={(e) => setPhone(toEnDigits(e.target.value).replace(/\D/g, ''))}
              autoComplete="off"
            />
          </label>
          <label className="lbl">
            رمز خودتان
            <input className="fld" type="password" dir="ltr" value={password} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} />
          </label>
          <Factor code={code} setCode={setCode} />
          <span className="hint">کد جدید خودتان را وارد کنید. کدی که با آن وارد شدید دوباره پذیرفته نمی‌شود.</span>
          <Submit busy={busy} error={error} title="ساخت دعوت‌نامه" />
        </form>
      ) : (
        <div className="ad-dlg-bd">
          {slow && <Skeleton w="100%" h={36} />}
          {data?.admins.map((a) => (
            <div key={a.phone} className="rw">
              <b className="sp ad-ell">{a.name}</b>
              <Phone value={a.phone} />
            </div>
          ))}
          {!!loadError && (
            <button type="button" className="btn btn-s" onClick={() => reload()}>
              تلاش دوباره برای دریافت مدیران
            </button>
          )}
          <div className="ad-dlg-ft">
            <button type="button" className="btn btn-p btn-w" onClick={() => setAdding(true)}>
              افزودن مدیر
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

export function AcceptInvite({ onClose, onDone }: { onClose: () => void; onDone: (phone: string) => void }) {
  const [invite, setInvite] = useState('');
  const [setup, setSetup] = useState<ManagerSetup>();
  const [done, setDone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!api || busy) return;
    if (!invite.trim()) return setError('متن دعوت‌نامه را وارد کنید.');
    if (setup && (password.trim().length < 12 || code.length !== 6)) return setError('رمز حداقل ۱۲ نویسه و کد دومرحله‌ای شش رقم است.');
    setBusy(true);
    setError('');
    try {
      if (!setup) setSetup(await api.setupManager(invite.trim()));
      else {
        await api.activateManager({ invite: invite.trim(), nonce: setup.nonce, password, code });
        setDone(setup.phone);
        setSetup(undefined);
        setPassword('');
        setInvite('');
      }
    } catch (err) {
      setError(message(err));
    } finally {
      setCode('');
      setBusy(false);
    }
  }
  return (
    <Dialog title="فعال‌سازی حساب مدیر" onClose={onClose}>
      {done ? (
        <div className="ad-dlg-bd">
          <p role="status">حساب فعال شد. برای ورود صبر کنید تا کد جدید در برنامه دومرحله‌ای نمایش داده شود.</p>
          <button type="button" className="btn btn-p" onClick={() => onDone(done)}>
            رفتن به ورود
          </button>
        </div>
      ) : (
        <form className="ad-dlg-bd" onSubmit={submit} noValidate>
          {setup ? (
            <>
              <p>
                <b>{setup.name}</b> · <Phone value={setup.phone} />
              </p>
              <p className="sm mute">در برنامه دومرحله‌ای یک حساب زمان‌دار بسازید. این کلید را فقط آنجا وارد کنید و به کسی ندهید.</p>
              <input aria-label="کلید راه‌اندازی دومرحله‌ای" className="fld num" dir="ltr" readOnly value={setup.secret} onFocus={(e) => e.target.select()} />
              <label className="lbl">
                رمز جدید، حداقل ۱۲ نویسه
                <input
                  type="password"
                  dir="ltr"
                  className="fld"
                  autoComplete="new-password"
                  value={password}
                  maxLength={128}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <Factor code={code} setCode={setCode} />
            </>
          ) : (
            <label className="lbl">
              دعوت‌نامه مدیریت
              <textarea
                rows={4}
                className="fld"
                value={invite}
                dir="ltr"
                autoComplete="off"
                disabled={busy}
                spellCheck={false}
                maxLength={2048}
                onChange={(e) => setInvite(e.target.value)}
              />
            </label>
          )}
          <Submit busy={busy} error={error} title={setup ? 'فعال‌سازی حساب' : 'بررسی دعوت‌نامه'} />
        </form>
      )}
    </Dialog>
  );
}
