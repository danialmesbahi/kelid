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
        if (photos.length) await store.addPhotos(l.id, photos);
        router.replace(`/files/${l.id}`);
        toast('فایل ثبت شد');
      }}
    />
  );
}
