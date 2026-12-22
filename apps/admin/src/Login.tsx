import { useRef, useState, type FormEvent } from 'react';
import { CheckBox, Icon, Logo } from '@kelid/ui';
import { phoneDigits, toEnDigits, toFaDigits } from '@kelid/core';
import { api, ApiError, DEMO, type ManagerSetup } from './api';
import { useAuth } from './auth';
import { FirstLogin } from './Security';
import { useTheme } from './theme';

function loginError(e: unknown): string {
  if (!(e instanceof ApiError)) return 'ورود انجام نشد؛ دوباره امتحان کنید.';
  if (e.code === 'bad_login') return 'شماره، رمز یا کد دومرحله‌ای درست نیست.';
  if (e.code === 'locked') return `چند بار اشتباه وارد شد؛ ${toFaDigits(Math.max(1, Math.ceil(e.retryAfter / 60)))} دقیقه دیگر دوباره امتحان کنید.`;
  if (e.code === 'too_many') return 'چند بار پشت هم امتحان شد؛ کمی بعد دوباره بزنید.';
  if (e.code === 'offline') return 'به سرور وصل نشد؛ اینترنت را بررسی کنید.';
  return 'ورود انجام نشد؛ دوباره امتحان کنید.';
}

const phoneOk = (s: string) => /^09\d{9}$/.test(s);

/** ورود تیم بوملک: شماره، رمز و کد شش‌رقمی برنامه دومرحله‌ای. */
export function Login() {
  useTheme();
  const otp = useRef<HTMLInputElement>(null);
  const { signIn, reason } = useAuth();
  const [remember, setRemember] = useState(false);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState<ManagerSetup>();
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
    if (!api || !phone || !password) {
      setError('شماره موبایل و رمز را وارد کنید.');
      return;
    }
    if ((code || DEMO) && code.length !== 6) {
      otp.current?.focus();
      setError('کد شش‌رقمی برنامه دومرحله‌ای را وارد کنید.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      // فقط سرور می‌تواند یک دعوت معتبر را تأیید کند. بدون کد هیچ نشستی صادر نمی‌شود.
      if (code) await signIn(phone, password, code, remember);
      else {
        const setup = await api.firstLogin(phone, password);
        setShow(false);
        setJoining(setup);
      }
    } catch (err) {
      const needsCode = !code && err instanceof ApiError && err.code === 'bad_login';
      setError(needsCode ? 'برای ورود با رمز شخصی، کد شش‌رقمی را هم وارد کنید. اگر رمز موقت دارید، شماره و اعتبار رمز را بررسی کنید.' : loginError(err));
      setCode('');
      otp.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  if (joining) {
    return (
      <FirstLogin
        setup={joining}
        temporary={password}
        clearTemporary={() => setPassword('')}
        onClose={() => {
          setPassword('');
          setJoining(undefined);
        }}
      />
    );
  }

  return (
    <div className="vendor-login">
      <form className="card vendor-login-card enter" onSubmit={submit} onChange={() => setError('')} noValidate aria-labelledby="vendor-login-title">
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
                maxLength={30}
                value={phone}
                readOnly={busy}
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
                  readOnly={busy}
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
                required={DEMO}
                className="fld num vendor-otp"
                inputMode="numeric"
                dir="ltr"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="کد شش‌رقمی"
                value={code}
                readOnly={busy}
                onChange={(e) => {
                  setCode(toEnDigits(e.target.value).replace(/\D/g, '').slice(0, 6));
                }}
              />
              <span id="totp-hint" className="hint">
                کد شش‌رقمی برنامه Google Authenticator یا برنامه مشابه.
                {!DEMO && ' اگر رمز موقت دارید، این فیلد را خالی بگذارید.'}
              </span>
            </label>
            {(DEMO || location.origin.startsWith('https://admin.')) && (
              <label className="chk sm">
                <CheckBox label="۳۰ روز در این دستگاه شخصی وارد بمانم" checked={remember} disabled={busy} onChange={setRemember} />
                ۳۰ روز در این دستگاه شخصی وارد بمانم
              </label>
            )}
            {(error || reason) && (
              <p className={`vendor-feedback ${error ? 'bad' : ''}`} role="alert">
                <Icon name={error ? 'warn' : 'lock'} size="s" />
                {error || reason}
              </p>
            )}
            <button type="submit" className="btn btn-p btn-lg btn-w" disabled={busy} aria-busy={busy}>
              {busy ? 'لحظه‌ای صبر کنید…' : 'ورود'}
            </button>
            {DEMO && (
              <p className="xs mute" style={{ margin: 0, textAlign: 'center' }}>
                پیش‌نمایش: شماره <span className="num">۰۹۱۲۰۰۰۰۰۰۰</span>، رمز <span className="num">۱۲۳۴۵۶۷۸</span> و هر کد شش‌رقمی
              </p>
            )}
          </>
        )}
      </form>
    </div>
  );
}
