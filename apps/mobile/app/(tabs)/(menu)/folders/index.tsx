import { useState } from 'react';
import { router } from 'expo-router';
import { newId, toFaDigits, type ListingFolder } from '@kelid/core';
import { useAuth } from '../../../../src/auth/AuthContext';
import { useQuery } from '../../../../src/data';
import { FolderCollection, ListingFolders, useMyFolders } from '../../../../src/ListingFolders';
import { Screen } from '../../../../src/Screen';
import { PageSkeleton } from '../../../../src/Skeleton';
import { Button } from '../../../../src/ui';

export default function Folders() {
  const me = useAuth().session?.user.id;
  const folders = useMyFolders();
  const listings = useQuery('files', s => s.listListings());
  const [editing, setEditing] = useState<ListingFolder>();
  if (!folders || !listings) return <PageSkeleton kind="folders" />;
  return (
    <Screen title="پوشه‌ها" sub={toFaDigits(folders.length) + ' پوشه شخصی'} flush gap={0}
      action={<Button title="پوشه جدید" icon="plus" onPress={() => setEditing({ id: newId(), name: '', listingIds: [], createdBy: me })} />}>
      <FolderCollection listings={listings} folders={folders} onOpen={id => router.push('/folders/' + id)} onEdit={setEditing} />
      {editing && <ListingFolders folders={folders} listings={listings} initialFolder={editing} onClose={() => setEditing(undefined)} />}
    </Screen>
  );
}
