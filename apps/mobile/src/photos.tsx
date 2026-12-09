import { useCallback, useState } from 'react';
import { Alert, Image, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toFaDigits, type KelidStore, type NewPhoto, type PhotoThumb } from '@kelid/core';
import { useQuery, useStore } from './data';
import { fetchFullPhoto } from './sync';
import { useToast } from './Toast';
import { Button, Icon, T } from './ui';
import { radius, useColors } from './theme';

// همان اندازه‌های وب (apps/web/src/photos/resize.worker.ts): عکس اصلی ۱۶۰۰ و بندانگشتی ۸۰۰ پیکسل.
const FULL = 1600;
const THUMB = 800;

function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function toB64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export const dataUri = (mime: string, bytes: Uint8Array) => `data:${mime};base64,${toB64(bytes)}`;

async function shrink(uri: string, w: number, h: number): Promise<NewPhoto> {
  const encode = async (max: number, quality: number) => {
    const scale = Math.min(1, max / Math.max(w, h));
    const ctx = ImageManipulator.manipulate(uri);
    if (scale < 1) ctx.resize({ width: Math.round(w * scale), height: Math.round(h * scale) });
    const img = await ctx.renderAsync();
    const r = await img.saveAsync({ format: SaveFormat.JPEG, compress: quality, base64: true });
    return { bytes: fromB64(r.base64 ?? ''), width: r.width, height: r.height };
  };
  const full = await encode(FULL, 0.8);
  const thumb = await encode(THUMB, 0.75);
  return { mime: 'image/jpeg', width: full.width, height: full.height, bytes: full.bytes, thumb: thumb.bytes };
}

/** عکس از دوربین یا گالری، کوچک‌شده و آمادهٔ ذخیره. */
export async function pickPhotos(from: 'camera' | 'library'): Promise<NewPhoto[]> {
  if (from === 'camera') {
    const p = await requestCameraPermissionsAsync();
    if (!p.granted) {
      Alert.alert('دسترسی دوربین', 'از تنظیمات آیفون اجازهٔ دوربین را به بوملک بدهید.');
      return [];
    }
  }
  const r =
    from === 'camera'
      ? await launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
      : await launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 20, quality: 1 });
  if (r.canceled) return [];
  const out: NewPhoto[] = [];
  for (const a of r.assets) out.push(await shrink(a.uri, a.width, a.height));
  return out;
}

/** عکس‌های یک فایل: نوار بندانگشتی‌ها، افزودن از دوربین یا گالری، و نمایش تمام‌صفحه. */
export function ListingPhotos({ listingId }: { listingId: string }) {
  const c = useColors();
  const store = useStore();
  const toast = useToast();
  const load = useCallback((s: KelidStore) => s.listPhotos(listingId), [listingId]);
  const photos = useQuery(`photos:${listingId}`, load);
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async (from: 'camera' | 'library') => {
    setBusy(true);
    try {
      const list = await pickPhotos(from);
      if (list.length) {
        await store.addPhotos(listingId, list);
        toast(`${toFaDigits(list.length)} عکس اضافه شد`);
      }
    } catch (e) {
      console.error(e);
      Alert.alert('عکس اضافه نشد', 'دوباره امتحان کنید.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      {photos && photos.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {photos.map((p, i) => (
            <Pressable key={p.id} onPress={() => setOpen(i)} accessibilityRole="imagebutton" accessibilityLabel={`عکس ${toFaDigits(i + 1)}`}>
              <Image source={{ uri: dataUri(p.mime, p.thumb) }} style={{ width: 120, height: 90, borderRadius: radius.s, backgroundColor: c.sunk }} />
            </Pressable>
          ))}
        </ScrollView>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button kind="ghost" icon="cam" title="دوربین" onPress={() => void add('camera')} disabled={busy} />
        </View>
        <View style={{ flex: 1 }}>
          <Button kind="ghost" icon="plus" title={busy ? 'در حال افزودن…' : 'از گالری'} onPress={() => void add('library')} disabled={busy} />
        </View>
      </View>
      {photos && open !== null && <Viewer photos={photos} start={open} onClose={() => setOpen(null)} />}
    </View>
  );
}

function FullPhoto({ p }: { p: PhotoThumb }) {
  const { width, height } = useWindowDimensions();
  const load = useCallback(
    async (s: KelidStore) => {
      let full = await s.getPhoto(p.id);
      // عکس کامل همکار شاید هنوز روی این گوشی نیامده باشد؛ تا آن موقع بندانگشتی دیده می‌شود.
      if (!full && (await fetchFullPhoto(p.id))) full = await s.getPhoto(p.id);
      return full ? dataUri(full.mime, full.bytes) : null;
    },
    [p.id],
  );
  const full = useQuery(`photo-full:${p.id}`, load);
  return <Image source={{ uri: full ?? dataUri(p.mime, p.thumb) }} style={{ width, height: height * 0.75 }} resizeMode="contain" />;
}

function Viewer({ photos, start, onClose }: { photos: PhotoThumb[]; start: number; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const top = useSafeAreaInsets().top;
  const [i, setI] = useState(start);
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait']}>
      <View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center' }}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: start * width, y: 0 }}
          onMomentumScrollEnd={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / width))}
        >
          {photos.map((p) => (
            <FullPhoto key={p.id} p={p} />
          ))}
        </ScrollView>
        <View style={{ position: 'absolute', top: top + 8, left: 16, right: 16, flexDirection: 'row', alignItems: 'center' }}>
          <T color="#FFFFFF" style={{ flex: 1 }}>
            {toFaDigits(i + 1)} از {toFaDigits(photos.length)}
          </T>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="بستن" hitSlop={12}>
            <Icon name="x" color="#FFFFFF" size={26} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
