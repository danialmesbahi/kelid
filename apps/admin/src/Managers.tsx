import { useState, type FormEvent } from 'react';
import { toEnDigits } from '@kelid/core';
import { Skeleton } from '@kelid/ui';
import { ApiError } from './api';
import { useAuth } from './auth';
import { Dialog, Phone, useLoad } from './ui';

export function message(error: unknown) {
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
        return 'کد دومرحله‌ای درست نیست. کد تازه را امتحان کنید.';
      case 'wrong':
        return 'رمز عبور فعلی درست نیست.';
      case 'same_password':
        return 'رمز جدید باید با رمز قبلی فرق داشته باشد.';
      case 'expired':
        return 'مهلت راه‌اندازی تمام شده است. از ابتدا شروع کنید.';
      case 'too_small':
        return 'برای رمز حداقل ۱۲ نویسه وارد کنید.';
    }
  }
  return 'درخواست انجام نشد. اطلاعات را بررسی و دوباره تلاش کنید.';
}

export function Factor({ code, setCode }: { code: string; setCode: (value: string) => void }) {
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

export function Submit({ busy, error, title }: { busy: boolean; error: string; title: string }) {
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
  const [temporary, setTemporary] = useState('');
  const [copied, setCopied] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!/^09\d{9}$/.test(phone)) return setError('شماره موبایل ۱۱ رقمی مدیر جدید را وارد کنید.');
    if (!password || code.length !== 6) return setError('رمز خودتان و کد شش‌رقمی تازه را وارد کنید.');
    setError('');
    setBusy(true);
    try {
      const r = await call((a, t) => a.createManager(t, { name: name.trim(), phone, password, code }));
      setTemporary(r.temporary);
      reload();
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
      await navigator.clipboard.writeText(temporary);
      setCopied(true);
      setError('');
    } catch {
      setError('رمز موقت را انتخاب و کپی کنید.');
    }
  }
  return (
    <Dialog title={temporary ? 'رمز موقت آماده است' : adding ? 'افزودن مدیر' : 'مدیران پنل'} onClose={onClose}>
      {temporary ? (
        <div className="ad-dlg-bd">
          <p className="rw"><b>{name.trim() || 'مدیر بوملک'}</b><Phone value={phone} /></p>
          <p className="sm mute">این رمز فقط همین‌جا نمایش داده می‌شود. آن را خصوصی به مدیر جدید بدهید. رمز یک‌بارمصرف است و ۱۵ دقیقه اعتبار دارد.</p>
          <input className="fld num" dir="ltr" aria-label="رمز موقت" autoComplete="off" readOnly
            onFocus={(e) => e.target.select()} value={temporary} />
          <p className="sm mute">مدیر جدید در صفحه ورود «ورود با رمز موقت» را بزند و رمز و برنامه دومرحله‌ای خودش را تنظیم کند.</p>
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
              {copied ? 'کپی شد' : 'کپی رمز موقت'}
            </button>
          </div>
        </div>
      ) : adding ? (
        <form className="ad-dlg-bd" onSubmit={submit} noValidate>
          <p className="sm mute">مدیر جدید به دفترها، اشتراک‌ها، پرداخت‌ها و پشتیبانی دسترسی دارد. هیچ لینک یا پیامکی ارسال نمی‌شود.</p>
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
            نام مدیر جدید (اختیاری)
            <input className="fld" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </label>
          <label className="lbl">
            رمز خودتان
            <input className="fld" type="password" dir="ltr" value={password} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} />
          </label>
          {data?.admins.some((a) => a.pending && a.phone === phone) && (
            <p role="status" className="vendor-feedback">با ساخت رمز تازه، رمز موقت و راه‌اندازی قبلی این شماره باطل می‌شود.</p>
          )}
          <Factor code={code} setCode={setCode} />
          <span className="hint">کد جدید خودتان را وارد کنید. کدی که با آن وارد شدید دوباره پذیرفته نمی‌شود.</span>
          <Submit busy={busy} error={error} title="ساخت رمز موقت" />
        </form>
      ) : (
        <div className="ad-dlg-bd">
          {slow && <Skeleton w="100%" h={36} />}
          {data?.admins.map((a) => (
            <div key={a.phone} className="rw">
              <b className="sp ad-ell">{a.name}</b>
              {a.pending && <span className="xs mute">در انتظار ورود</span>}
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
