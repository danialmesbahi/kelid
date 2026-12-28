import { useState, type FormEvent } from 'react';
import { normalizeDiscountCode, toFaDigits } from '@kelid/core';
import { useAuth } from '../auth/AuthContext';
import { payError } from './useBilling';

export interface AppliedCode {
  plan: string;
  code: string;
  discount: number;
  shared?: boolean;
  until: string;
}

interface Props {
  plan: string;
  applied: AppliedCode | null;
  saved: number;
  disabled: boolean;
  onChange: (code: AppliedCode | null) => void;
}

export function DiscountField({ plan, applied, saved, disabled, onChange }: Props) {
  const { withToken, api } = useAuth();
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const code = normalizeDiscountCode(input);
    if (!api || !code || busy || disabled) return;
    setBusy(true);
    setError('');
    try {
      const { discount, until, shared } = await withToken((token) => api.discount(token, plan, code));
      onChange({ plan, code, discount, until, shared });
      setInput('');
    } catch (e) {
      setError(payError(e));
    } finally {
      setBusy(false);
    }
  }

  if (applied) {
    return (
      <div className="rw pl-code" role="status">
        <span className="sm sp">
          {saved > 0
            ? `${toFaDigits(applied.discount)}٪ تخفیف ${applied.shared ? 'کد مشترک' : 'کد'} روی مبلغ پایه اعمال شد.`
            : 'تخفیف فعلی به‌صرفه‌تر یا برابر است. مبلغ تغییری نکرد.'}
        </span>
        <button type="button" className="btn btn-s" disabled={disabled} onClick={() => onChange(null)}>
          برداشتن کد
        </button>
      </div>
    );
  }

  return (
    <form className="col pl-code" onSubmit={submit}>
      <div className="rw pl-code">
        <input
          className="fld sp"
          aria-label="کد تخفیف"
          placeholder="کد تخفیف"
          dir="auto"
          autoComplete="off"
          maxLength={64}
          disabled={busy || disabled}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setError('');
          }}
        />
        <button type="submit" className="btn btn-s" disabled={busy || disabled || !input.trim()}>
          {busy ? 'در حال بررسی' : 'اعمال کد'}
        </button>
      </div>
      {error && (
        <span className="xs" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}
