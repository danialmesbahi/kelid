import { useRef, useState, type FormEvent, type Ref } from 'react';
import { Icon, Logo, useConfirm } from '@kelid/ui';
import { api, ApiError, type ManagerSetup } from './api';
import { useAuth } from './auth';
import { Factor, message, Submit } from './Managers';
import { Dialog } from './ui';

function Password({
  label,
  value,
  set,
  fresh = false,
  inputRef,
}: {
  inputRef?: Ref<HTMLInputElement>;
  label: string;
  value: string;
  set: (value: string) => void;
  fresh?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="lbl">
      {label}
      <span className="vendor-pass">
        <input
          className="fld"
          ref={inputRef}
          aria-label={label}
          type={visible ? 'text' : 'password'}
          dir="ltr"
          autoComplete={fresh ? 'new-password' : 'current-password'}
          maxLength={128}
          value={value}
          onChange={(e) => set(e.target.value)}
        />
        <button
          type="button"
          className="ib ghost"
          aria-label={visible ? 'پنهان کردن ' + label : 'نمایش ' + label}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          <Icon name={visible ? 'eyeOff' : 'eye'} size="s" />
        </button>
      </span>
    </label>
  );
}

function NewPassword({ first, save }: { first: boolean; save: (current: string, password: string) => Promise<void> }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const repeatInput = useRef<HTMLInputElement>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!first && !current) return setError('رمز عبور فعلی را وارد کنید.');
    if (password.trim().length < 12) return setError('رمز عبور جدید باید حداقل ۱۲ نویسه باشد.');
    if (password !== repeat) {
      repeatInput.current?.focus();
      return setError('رمز عبور و تکرارش یکسان نیستند.');
    }
    setBusy(true);
    try {
      await save(current, password);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="vendor-dlg-bd" onSubmit={submit} onChange={() => setError('')} noValidate>
      <p className="sm mute">
        {first
          ? 'رمز شخصی خود را با حداقل ۱۲ نویسه انتخاب کنید. برای تکمیل ورود ۱۰ دقیقه فرصت دارید.'
          : 'رمز جدید حداقل ۱۲ نویسه باشد. پس از ذخیره، در همه دستگاه‌ها دوباره وارد شوید.'}
      </p>
      {!first && <Password label="رمز عبور فعلی" value={current} set={setCurrent} />}
      <Password label="رمز عبور جدید" value={password} set={setPassword} fresh />
      <Password inputRef={repeatInput} label="تکرار رمز عبور جدید" value={repeat} set={setRepeat} fresh />
      <Submit busy={busy} error={error} title={first ? 'ادامه و تنظیم ورود دومرحله‌ای' : 'ذخیره رمز'} />
    </form>
  );
}

function Enroll({ setup, confirm, first }: { setup: ManagerSetup; confirm: (code: string) => Promise<void>; first: boolean }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (code.length !== 6) return setError('کد شش‌رقمی برنامه را وارد کنید.');
    setBusy(true);
    try {
      await confirm(code);
    } catch (err) {
      setCode('');
      setError(err instanceof ApiError && err.code === 'expired' && first ? 'مهلت راه‌اندازی تمام شد. از مدیر اصلی رمز موقت جدید بگیرید.' : message(err));
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(setup.secret);
      setCopied(true);
    } catch {
      setError('کلید را انتخاب و کپی کنید.');
    }
  }
  return (
    <form className="vendor-dlg-bd" onSubmit={submit} noValidate>
      <p className="sm mute">در Google Authenticator، گزینه «وارد کردن کلید راه‌اندازی» را بزنید. نام حساب را بوملک و نوع کلید را زمان‌دار بگذارید.</p>
      <label className="lbl">
        کلید شخصی شما
        <input className="fld num vendor-secret" dir="ltr" value={setup.secret} readOnly autoComplete="off" onFocus={(e) => e.target.select()} />
      </label>
      <button type="button" className="btn btn-s" onClick={copy}>
        {copied ? 'کپی شد' : 'کپی کلید'}
      </button>
      <span className="hint">کلید را به کسی ندهید. کد شش‌رقمی حساب تازه را اینجا وارد کنید.</span>
      <Factor
        code={code}
        setCode={(v) => {
          setCode(v);
          setError('');
        }}
      />
      <Submit busy={busy} error={error} title={first ? 'تأیید و ورود به پنل' : 'تأیید و جایگزینی برنامه'} />
    </form>
  );
}

export function FirstLogin({ setup, temporary, clearTemporary, onClose }: {
  setup: ManagerSetup;
  temporary: string;
  clearTemporary: () => void;
  onClose: () => void;
}) {
  const { startSession } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, confirmation] = useConfirm();
  async function cancel() {
    if (await confirm({
      title: 'از راه‌اندازی خارج می‌شوید؟',
      text: 'رمز موقت مصرف شده است. برای شروع دوباره باید از مدیر پنل رمز تازه بگیرید.',
      yes: 'خروج از راه‌اندازی',
      danger: true,
    })) onClose();
  }
  return (
    <div className="vendor-login">
      <section className="card vendor-login-card vendor-setup enter" aria-labelledby="setup-title">
        <div className="rw">
          <Logo size={44} />
          <div className="col" aria-live="polite">
            <span className="xs mute">اولین ورود به پنل بوملک</span>
            <h1 className="t2" id="setup-title">{password ? 'تنظیم ورود دومرحله‌ای' : 'تغییر رمز عبور'}</h1>
          </div>
        </div>
        {!password ? (
          <NewPassword
            first
            save={async (_, value) => {
              if (value.normalize('NFKC') === temporary.normalize('NFKC')) throw new ApiError('same_password');
              clearTemporary();
              setPassword(value);
            }}
          />
        ) : (
          <Enroll
            setup={setup}
            first
            confirm={async (code) => {
              if (!api) throw new ApiError('offline');
              startSession(await api.activateManager({ ticket: setup.ticket, password, code }));
            }}
          />
        )}
        <button type="button" className="btn btn-g btn-w" onClick={cancel}>بازگشت به ورود</button>
      </section>
      {confirmation}
    </div>
  );
}

export function Security({ onClose }: { onClose: () => void }) {
  const { call, signOut } = useAuth();
  const [view, setView] = useState<'menu' | 'password' | 'factor'>('menu');
  const [setup, setSetup] = useState<ManagerSetup>();
  const [current, setCurrent] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function rotate(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!current || code.length !== 6) return setError('رمز و کد شش‌رقمی فعلی را وارد کنید.');
    setBusy(true);
    try {
      setSetup(await call((a, t) => a.setupFactor(t, current, code)));
    } catch (err) {
      setError(message(err));
    } finally {
      setCurrent('');
      setCode('');
      setBusy(false);
    }
  }
  return (
    <Dialog title={view === 'menu' ? 'تنظیمات امنیتی' : view === 'password' ? 'تغییر رمز عبور' : 'ورود دومرحله‌ای'} onClose={onClose}>
      {view === 'menu' ? (
        <div className="vendor-dlg-bd">
          <button type="button" className="btn btn-s" onClick={() => setView('password')}>
            <Icon name="key" size="s" />
            تغییر رمز عبور
          </button>
          <button type="button" className="btn btn-s" onClick={() => setView('factor')}>
            <Icon name="lock" size="s" />
            ورود دومرحله‌ای
          </button>
        </div>
      ) : view === 'password' ? (
        <NewPassword
          first={false}
          save={async (old, password) => {
            await call((a, t) => a.changePassword(t, old, password));
            signOut('رمز عبور تغییر کرد. با رمز جدید وارد شوید.');
          }}
        />
      ) : !setup ? (
        <form className="vendor-dlg-bd" onSubmit={rotate} noValidate>
          <p className="sm mute">
            ورود دومرحله‌ای فعال است. برای تغییر برنامه، رمز و یک کد تازه از برنامه قبلی را وارد کنید. تا تأیید کلید جدید، برنامه قبلی فعال می‌ماند.
          </p>
          <Password label="رمز عبور فعلی" value={current} set={setCurrent} />
          <Factor code={code} setCode={setCode} />
          <Submit busy={busy} error={error} title="دریافت کلید جدید" />
        </form>
      ) : (
        <Enroll
          setup={setup}
          first={false}
          confirm={async (v) => {
            await call((a, t) => a.confirmFactor(t, setup.ticket, v));
            signOut('برنامه دومرحله‌ای تغییر کرد. با کد بعدی برنامه جدید وارد شوید.');
          }}
        />
      )}
    </Dialog>
  );
}
