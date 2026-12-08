import { Icon } from '@kelid/ui';
import { useGoBack } from './useGoBack';

/** فرم ویرایشِ چیزی که دیگر نیست (حذف شد یا از دستگاه دیگر پاک شد): همان برگهٔ فرم، نه متنی رها روی پس‌زمینه. */
export function FormNotFound({ title, text, back }: { title: string; text: string; back: string }) {
  const goBack = useGoBack();
  return (
    <div className="lf-page">
      <div className="col lf-card">
        <header className="top lf-top">
          <button type="button" className="btn btn-back" onClick={() => goBack(back)}><Icon name="back" size="s" />برگشت</button>
        </header>
        <div className="col enter" style={{ alignItems: 'center', textAlign: 'center', gap: 8, padding: '80px 20px' }}>
          <h1 className="t2" style={{ margin: 0 }}>{title}</h1>
          <p className="mute" style={{ margin: 0 }}>{text}</p>
        </div>
      </div>
    </div>
  );
}
