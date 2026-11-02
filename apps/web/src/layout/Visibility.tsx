import { Icon, type IconName } from '@kelid/ui';
import { useAuth } from '../auth/AuthContext';

/** عمومی یا خصوصی؛ فهرست فایل‌ها و مشتری‌ها با همین دو بخش می‌شوند. */
export type Scope = 'public' | 'private';
export const inScope = (r: { private?: boolean }, scope: Scope) => (scope === 'private') === !!r.private;

const OPTIONS: Array<{ value: boolean; icon: IconName; label: string; hint: string }> = [
  { value: false, icon: 'users', label: 'عمومی', hint: 'همهٔ همکاران دفتر می‌بینند' },
  { value: true, icon: 'lock', label: 'خصوصی', hint: 'فقط خودتان می‌بینید' },
];

/**
 * فقط ثبت‌کننده خصوصی/عمومی‌اش می‌کند (سرور هم همین را می‌پذیرد). رکورد تازه مال خود شماست؛
 * رکوردهای قدیمیِ بی‌ثبت‌کننده فقط در برنامهٔ بی‌حساب (تک‌دستگاهی) قابل تغییرند و در دفتر عمومی می‌مانند.
 */
export function useCanSetPrivate(): (r?: { createdBy?: string }) => boolean {
  const { session } = useAuth();
  const me = session?.user.id;
  return (r) => !r || (r.createdBy ? r.createdBy === me : !me);
}

export function useMyId(): string | undefined {
  return useAuth().session?.user.id;
}

export function VisibilityPick({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <div className="dealpick vispick" role="group" aria-label={label}>
      {OPTIONS.map((o) => (
        <button key={o.label} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className="dealopt v">
          <span className="dealopt-ic"><Icon name={o.icon} /></span>
          <span className="col" style={{ gap: 2, minWidth: 0 }}>
            <span className="b" style={{ fontSize: 16 }}>{o.label}</span>
            <span className="xs mute">{o.hint}</span>
          </span>
          {value === o.value && <span className="dealopt-ok pop-in" aria-hidden="true"><Icon name="check" size="s" thick /></span>}
        </button>
      ))}
    </div>
  );
}
