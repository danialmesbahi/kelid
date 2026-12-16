import { useRef, useState, type FormEvent } from 'react';
import { Icon, Logo } from '@kelid/ui';
import { toEnDigits, toFaDigits } from '@kelid/core';
import { api, ApiError, DEMO } from './api';
import { useAuth } from './auth';
import { AcceptInvite } from './Managers';
import { useTheme } from './theme';

function loginError(e: unknown): string {
  if (!(e instanceof ApiError)) return 'ورود انجام نشد؛ دوباره امتحان کنید.';
  if (e.code === 'bad_login') return 'شماره، رمز یا کد دومرحله‌ای درست نیست.';
  if (e.code === 'locked') return `چند بار اشتباه وارد شد؛ ${toFaDigits(Math.max(1, Math.ceil(e.retryAfter / 60)))} دقیقه دیگر دوباره امتحان کنید.`;
  if (e.code === 'too_many') return 'چند بار پشت هم امتحان شد؛ کمی بعد دوباره بزنید.';
  if (e.code === 'offline') return 'به سرور وصل نشد؛ اینترنت را بررسی کنید.';
  return 'ورود انجام نشد؛ دوباره امتحان کنید.';
}

/** شمارهٔ موبایل: فقط رقم، حداکثر ۱۱ رقم؛ «۹۱۲…» بی صفر اول، خودش صفر می‌گیرد. */
const phoneDigits = (s: string) => {
  const d = toEnDigits(s).replace(/\D/g, '');
  return (d.startsWith('9') ? `0${d}` : d).slice(0, 11);
};
const phoneOk = (s: string) => /^09\d{9}$/.test(s);

/** ورود تیم بوملک: شماره، رمز و کد شش‌رقمی برنامهٔ دومرحله‌ای. */
export function Login() {
  useTheme();
  const otp = useRef<HTMLInputElement>(null);
  const { signIn, reason } = useAuth();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [phoneBad, setPhoneBad] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (phone && !phoneOk(phone)) {
      setPhoneBad(true);
      setError('');
      return;
    }
    if (!phone || !password || code.length !== 6) {
      if (phone && password) otp.current?.focus();
      setError(code.length !== 6 && phone && password ? 'کد شش‌رقمی برنامه دومرحله‌ای را وارد کنید.' : 'شماره، رمز و کد را کامل کنید.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await signIn(phone, password, code);
    } catch (err) {
      setError(loginError(err));
      setCode('');
      otp.current?.focus();
      setBusy(false);
    }
  };

  return (
    <div className="vendor-login">
      <form className="card vendor-login-card enter" onSubmit={submit} noValidate aria-labelledby="vendor-login-title">
        <div className="rw" style={{ gap: 12 }}>
          <Logo size={44} />
          <span className="col">
            <h1 id="vendor-login-title" className="t2">
              پنل بوملک
            </h1>
            <span className="sm mute">فقط برای تیم بوملک</span>
          </span>
        </div>

        {!api ? (
          <p className="vendor-feedback bad">نشانی سرور برای این نسخه تنظیم نشده است (VITE_ADMIN_API_URL).</p>
        ) : (
          <>
            <label className="lbl">
              شماره موبایل
              <input
                className="fld num"
                type="tel"
                inputMode="numeric"
                dir="ltr"
                autoComplete="username"
                placeholder="09123456789"
                maxLength={11}
                value={phone}
                onChange={(e) => (setPhone(phoneDigits(e.target.value)), setPhoneBad(false))}
                onBlur={() => setPhoneBad(phone !== '' && !phoneOk(phone))}
                aria-invalid={phoneBad || undefined}
                aria-describedby={phoneBad ? 'ad-phone-err' : undefined}
              />
              {phoneBad && (
                <span id="ad-phone-err" className="hint ad-err" role="alert">
                  شماره موبایل ۱۱ رقم است و با ۰۹ شروع می‌شود.
                </span>
              )}
            </label>
            <label className="lbl">
              رمز
              <span className="vendor-pass">
                <input
                  className="fld"
                  type={show ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="ib ghost"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setShow((v) => !v)}
                  aria-label={show ? 'پنهان کردن رمز' : 'نمایش رمز'}
                  aria-pressed={show}
                >
                  <Icon name={show ? 'eyeOff' : 'eye'} size="s" />
                </button>
              </span>
            </label>
            <label className="lbl">
              کد دومرحله‌ای
              <input
                ref={otp}
                name="totp"
                type="text"
                aria-label="کد دومرحله‌ای"
                aria-describedby="totp-hint"
                required
                className="fld num vendor-otp"
                inputMode="numeric"
                dir="ltr"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="کد شش‌رقمی"
                value={code}
                onChange={(e) => {
                  setError('');
                  setCode(toEnDigits(e.target.value).replace(/\D/g, '').slice(0, 6));
                }}
              />
              <span id="totp-hint" className="hint">عدد شش‌رقمی برنامه Google Authenticator یا برنامه مشابه روی گوشی‌تان.</span>
            </label>
            {(error || reason) && (
              <p className={`vendor-feedback ${error ? 'bad' : ''}`} role="alert">
                <Icon name={error ? 'warn' : 'lock'} size="s" />
                {error || reason}
              </p>
            )}
            <button type="submit" className="btn btn-p btn-lg btn-w" disabled={busy} aria-busy={busy}>
              {busy ? 'لحظه‌ای صبر کنید…' : 'ورود'}
            </button>
            {!DEMO && (
              <button type="button" className="btn btn-s btn-w" onClick={() => setJoining(true)}>
                دعوت‌نامه مدیریت دارم
              </button>
            )}
            {DEMO && (
              <p className="xs mute" style={{ margin: 0, textAlign: 'center' }}>
                پیش‌نمایش: شماره <span className="num">۰۹۱۲۰۰۰۰۰۰۰</span>، رمز <span className="num">۱۲۳۴۵۶۷۸</span> و هر کد شش‌رقمی
              </p>
            )}
          </>
        )}
      </form>
      {joining && <AcceptInvite onClose={() => setJoining(false)} onDone={(number) => {
        setPhone(number);
        setPassword('');
        setCode('');
        setError('');
        setPhoneBad(false);
        setJoining(false);
      }} />}
    </div>
  );
}
