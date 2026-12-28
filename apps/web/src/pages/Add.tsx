import { Link, useNavigate } from 'react-router';
import { formatPlaque, toFaDigits } from '@kelid/core';
import { savePhotoFiles } from '../photos/photos';
import { isVideoFile } from '../photos/video';
import { useLicense } from '../billing/license';
import { useQuery, useStore } from '../data';
import { useToast } from '../layout/Toasts';
import { useMyId } from '../layout/Visibility';
import { ListingForm } from './ListingForm';

export function AddPage() {
  const store = useStore();
  const navigate = useNavigate();
  const toast = useToast();
  const me = useMyId();
  const lic = useLicense();
  const limit = lic?.fileLimit ?? lic?.freeLimits?.files;
  const count = useQuery('registered-files', s => s.registeredFiles());
  if (limit && Math.max(count ?? 0, lic?.used?.files ?? 0) >= limit) {
    return (
      <div className="ro-page">
        <section className="pl-result card enter" role="alert">
          <h1 className="t2">سقف {toFaDigits(limit)} فایل تکمیل شده</h1>
          <p className="mute">فایل‌های قبلی در دسترس‌اند. برای ثبت فایل جدید، اشتراک را ارتقا دهید. بایگانی فایل، سهمیه را برنمی‌گرداند.</p>
          <div className="pl-acts">
            <Link className="btn btn-p btn-lg" to="/plans" viewTransition>ارتقای اشتراک</Link>
            <Link className="btn btn-s btn-lg" to="/files" viewTransition>دیدن فایل‌ها</Link>
          </div>
        </section>
      </div>
    );
  }
  return (
    <ListingForm
      title="فایل جدید"
      submitLabel="ثبت فایل"
      cancelTo="/files"
      onSubmit={async (fields, _edited, photos) => {
        const listing = await store.addListing({ ...fields, createdBy: me, cover: (['f', 'g', 'i', 'j'] as const)[Math.floor(Math.random() * 4)]!, photoCount: 0 });
        navigate(`/files/${listing.id}`, { replace: true, viewTransition: true });
        toast(`فایل ${formatPlaque(listing.plaque)} ثبت شد`);
        // عکس‌ها بعد از ثبت، پشت صحنه کوچک و ذخیره می‌شوند و همان لحظه در صفحهٔ فایل پیدا می‌شوند
        if (photos.length) {
          if (photos.some(isVideoFile)) toast('ویدیو در حال آماده شدن است؛ به اندازه طول خودش وقت می‌برد');
          void savePhotoFiles(store, listing.id, photos).then(
            (msgs) => msgs.forEach((m) => toast(m)),
            () => toast('ذخیره عکس‌ها انجام نشد؛ از صفحه فایل دوباره اضافه کنید'),
          );
        }
      }}
    />
  );
}
