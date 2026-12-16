import { toEnDigits } from '@kelid/core';
import { ApiError } from './api';

export function message(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'offline':
        return 'اتصال به سرور برقرار نشد. دوباره امتحان کنید.';
      case 'locked':
      case 'too_many':
        return 'تعداد تلاش‌ها زیاد است. کمی بعد دوباره امتحان کنید.';
      case 'stale':
        return 'اطلاعات این عضو تغییر کرده است. پنجره را ببندید و دوباره انتخاب کنید.';
      case 'forbidden':
        return 'اجازه این تغییر را ندارید.';
      case 'already':
        return 'این شماره قبلاً برای عضو دیگری ثبت شده است.';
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

export function Submit({ busy, error, title, danger }: { busy: boolean; error: string; title: string; danger?: boolean }) {
  return (
    <>
      {error && (
        <p className="vendor-feedback bad" role="alert">
          {error}
        </p>
      )}
      <div className="vendor-dlg-ft">
        <button className={`btn ${danger ? 'vendor-btn-bad' : 'btn-p'} btn-lg btn-w`} type="submit" disabled={busy} aria-busy={busy}>
          {busy ? 'در حال بررسی…' : title}
        </button>
      </div>
    </>
  );
}
