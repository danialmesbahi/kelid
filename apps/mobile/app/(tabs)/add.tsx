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
      submitLabel="ثبت فایل"
      onSubmit={async (fields) => {
        const l = await store.addListing({ ...fields, createdBy: me, cover: (['f', 'g', 'i', 'j'] as const)[Math.floor(Math.random() * 4)]!, photoCount: 0 });
        router.replace(`/files/${l.id}`);
        toast('فایل ثبت شد');
      }}
    />
  );
}
