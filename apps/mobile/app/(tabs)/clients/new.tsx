import { router } from 'expo-router';
import { useStore } from '../../../src/data';
import { useAuth } from '../../../src/auth/AuthContext';
import { ClientForm } from '../../../src/ClientForm';
import { useToast } from '../../../src/Toast';

export default function NewClient() {
  const store = useStore();
  const toast = useToast();
  const me = useAuth().session?.user.id;
  return (
    <ClientForm
      submitLabel="ثبت مشتری"
      onSubmit={async (c) => {
        const cl = await store.addClient({ ...c, createdBy: me });
        router.replace(`/clients/${cl.id}`);
        toast('مشتری ثبت شد');
      }}
    />
  );
}
