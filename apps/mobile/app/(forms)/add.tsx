import { runAction } from '../../src/actions';
import { router } from 'expo-router';
import { useStore } from '../../src/data';
import { useAuth } from '../../src/auth/AuthContext';
import { ListingForm } from '../../src/ListingForm';
import { useToast } from '../../src/Toast';

export default function AddListing() {
  const store = useStore();
  const toast = useToast();
  const me = useAuth().session?.user.id;
  return (
    <ListingForm
      title="فایل جدید"
      submitLabel="ثبت فایل"
      onSubmit={async (fields, photos) => {
        const l = await store.addListing({ ...fields, createdBy: me, cover: (['f', 'g', 'i', 'j'] as const)[Math.floor(Math.random() * 4)]!, photoCount: 0 });
        const complete = !photos.length || await runAction(
          () => store.addPhotos(l.id, photos),
          'فایل ثبت شد اما عکس‌ها ذخیره نشدند',
          'عکس‌ها را از صفحه همین فایل دوباره اضافه کنید.',
        );
        router.dismissTo(`/files/${l.id}`, { withAnchor: true });
        if (complete) toast('فایل ثبت شد');
      }}
    />
  );
}
