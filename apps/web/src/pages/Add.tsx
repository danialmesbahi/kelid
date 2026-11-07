import { useNavigate } from 'react-router';
import { formatPlaque, toFaDigits } from '@kelid/core';
import { savePhotoFiles } from '../photos/photos';
import { useStore } from '../data';
import { useToast } from '../layout/Toasts';
import { useMyId } from '../layout/Visibility';
import { ListingForm } from './ListingForm';

export function AddPage() {
  const store = useStore();
  const navigate = useNavigate();
  const toast = useToast();
  const me = useMyId();
  return (
    <ListingForm
      title="فایل جدید"
      submitLabel="ثبت فایل"
      cancelTo="/files"
      photoNote
      onSubmit={async (fields, _edited, photos) => {
        const listing = await store.addListing({ ...fields, createdBy: me, cover: (['f', 'g', 'i', 'j'] as const)[Math.floor(Math.random() * 4)]!, photoCount: 0 });
        navigate(`/files/${listing.id}`, { replace: true, viewTransition: true });
        toast(`فایل ${formatPlaque(listing.plaque)} ثبت شد`);
        // عکس‌ها بعد از ثبت، پشت صحنه کوچک و ذخیره می‌شوند و همان لحظه در صفحهٔ فایل پیدا می‌شوند
        if (photos.length) {
          void savePhotoFiles(store, listing.id, photos).then(
            ({ saved, failed }) => {
              if (saved) toast(`${toFaDigits(saved)} عکس اضافه شد`);
              if (failed) toast(`${toFaDigits(failed)} عکس خوانده نشد؛ از صفحهٔ فایل دوباره اضافه کنید`);
            },
            () => toast('ذخیرهٔ عکس‌ها انجام نشد؛ از صفحهٔ فایل دوباره اضافه کنید'),
          );
        }
      }}
    />
  );
}
