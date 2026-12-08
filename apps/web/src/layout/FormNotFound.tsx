import { useNavigate } from 'react-router';
import { Icon } from '@kelid/ui';

/**
 * فرم ویرایشِ چیزی که دیگر نیست (حذف شد یا از دستگاه دیگر پاک شد): همان برگهٔ فرم، نه متنی رها روی پس‌زمینه.
 * دکمه مستقیم به فهرست می‌رود (با replace)؛ «برگشت» ممکن بود دوباره به صفحهٔ همان چیزِ حذف‌شده برگردد.
 */
export function FormNotFound({ title, text, to, label }: { title: string; text: string; to: string; label: string }) {
  const navigate = useNavigate();
  return (
    <div className="lf-page">
      <div className="col lf-card">
        <header className="top lf-top">
          <button type="button" className="btn btn-back" onClick={() => navigate(to, { replace: true, viewTransition: true })}>
            <Icon name="back" size="s" />
            {label}
          </button>
        </header>
        <div className="col enter" style={{ alignItems: 'center', textAlign: 'center', gap: 8, padding: '80px 20px' }}>
          <h1 className="t2" style={{ margin: 0 }}>{title}</h1>
          <p className="mute" style={{ margin: 0 }}>{text}</p>
        </div>
      </div>
    </div>
  );
}
