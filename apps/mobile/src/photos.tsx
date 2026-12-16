import { SectionSkeleton } from './Skeleton';
import { useCallback, useRef, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { showMessage } from './messages';
import { showFailure } from './actions';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toFaDigits, type KelidStore, type NewPhoto, type PhotoThumb, type PropertyKind } from '@kelid/core';
import { useQuery, useStore } from './data';
import { fetchFullPhoto } from './sync';
import { useToast } from './Toast';
import { Cover, Icon, T } from './ui';
import { useColors } from './theme';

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
      showMessage('دسترسی دوربین', 'از تنظیمات آیفون اجازه دوربین را به بوملک بدهید.');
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

/**
 * عکس و ویدیوی فایل (PhotoGallery وب روی گوشی): سرتیتر، دو دکمهٔ هم‌اندازهٔ «گرفتن عکس» و «افزودن»،
 * و قاب بزرگ ورق‌خور با بندانگشتی‌ها؛ بی‌عکس، نوار نقطه‌چین دعوت به افزودن.
 */
export function ListingPhotos({ listingId, kind, bare }: { listingId: string; kind: PropertyKind; bare?: boolean }) {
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
    } catch (error) {
      showFailure(error, 'عکس اضافه نشد');
    } finally {
      setBusy(false);
    }
  };
  const btn = (icon: 'cam' | 'up', title: string, from: 'camera' | 'library') => (
    <Pressable
      onPress={() => void add(from)}
      disabled={busy}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flex: 1,
        height: 48,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.line2,
        backgroundColor: pressed ? c.sunk : c.paper,
        opacity: busy ? 0.6 : 1,
      })}
    >
      <Icon name={icon} size={16} color={c.ink} />
      <T w="semibold">{title}</T>
    </Pressable>
  );

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, display: bare ? 'none' : 'flex' }}>
        <T w="bold" size={17}>
          عکس و ویدیو
        </T>
        {!!photos?.length && (
          <T size={13} color={c.mute}>
            {toFaDigits(photos.length)} عکس
          </T>
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {btn('cam', 'گرفتن عکس', 'camera')}
        {/* بی‌عکس، خود کارت خالی دکمهٔ افزودن است؛ دکمهٔ دوم تکراری بود (مثل وب) */}
        {photos?.length !== 0 && btn('up', busy ? 'در حال افزودن…' : 'افزودن عکس یا ویدیو', 'library')}
      </View>
      {!photos && <SectionSkeleton kind="media" />}
      {photos && photos.length === 0 && (
        <Pressable
          onPress={() => void add('library')}
          accessibilityRole="button"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 10,
            borderWidth: 1.5,
            borderStyle: 'dashed',
            borderColor: c.line2,
            borderRadius: 18,
            backgroundColor: c.paper2,
          }}
        >
          <Cover kind={kind} style={{ width: 96, height: 72, borderRadius: 12 }} />
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="cam" size={16} color={c.priText} />
              <T w="bold">هنوز عکسی نیست</T>
            </View>
            <T size={14} color={c.mute}>
              برای افزودن عکس یا ویدیو بزنید
            </T>
          </View>
        </Pressable>
      )}
      {photos && photos.length > 0 && <Stage photos={photos} onOpen={setOpen} />}
      {photos && open !== null && <Viewer photos={photos} start={open} onClose={() => setOpen(null)} />}
    </View>
  );
}

/** قاب ورق‌خور: عکس قاب را پر می‌کند، شمارهٔ عکس پایین چپ، بندانگشتی‌ها زیرش. */
function Stage({ photos, onOpen }: { photos: PhotoThumb[]; onOpen: (i: number) => void }) {
  const c = useColors();
  const [w, setW] = useState(0);
  const [at, setAt] = useState(0);
  // قاب کوتاه با ارتفاع ثابت تا عکس صفحه را نگیرد؛ عکس کامل با زدن تمام‌صفحه باز می‌شود (pstage وب)
  const h = Math.min(useWindowDimensions().width * 0.56, 240);
  const track = useRef<ScrollViewInstance>(null);
  const n = photos.length;
  const go = (k: number) => {
    setAt(k);
    track.current?.scrollTo({ x: k * w, animated: true });
  };
  return (
    <View style={{ gap: 10 }}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: h, borderRadius: 16, overflow: 'hidden', backgroundColor: c.sunk }}>
        {w > 0 && (
          <ScrollView
            ref={track}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / w))}
          >
            {photos.map((p, i) => (
              <Pressable
                key={p.id}
                onPress={() => onOpen(i)}
                accessibilityRole="imagebutton"
                accessibilityLabel={`نمایش بزرگ عکس ${toFaDigits(i + 1)} از ${toFaDigits(n)}`}
              >
                <Image source={{ uri: dataUri(p.mime, p.thumb) }} style={{ width: w, height: h }} resizeMode="cover" />
              </Pressable>
            ))}
          </ScrollView>
        )}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            bottom: 12,
            right: 12,
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: 'rgba(18,20,18,0.62)',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="expand" size={16} color="#FFFFFF" />
        </View>
        {n > 1 && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              bottom: 12,
              left: 12,
              height: 28,
              paddingHorizontal: 11,
              borderRadius: 99,
              backgroundColor: 'rgba(18,20,18,0.62)',
              justifyContent: 'center',
            }}
          >
            <T size={13} color="#FFFFFF">
              {toFaDigits(at + 1)} / {toFaDigits(n)}
            </T>
          </View>
        )}
      </View>
      {n > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, padding: 3 }}>
          {photos.map((p, i) => (
            <Pressable
              key={p.id}
              onPress={() => go(i)}
              accessibilityRole="button"
              accessibilityState={{ selected: i === at }}
              accessibilityLabel={`عکس ${toFaDigits(i + 1)}`}
              style={{ borderRadius: 10, padding: 2, borderWidth: 2, borderColor: i === at ? c.priText : 'transparent', opacity: i === at ? 1 : 0.55 }}
            >
              <Image source={{ uri: dataUri(p.mime, p.thumb) }} style={{ width: 64, height: 48, borderRadius: 8, backgroundColor: c.sunk }} />
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

/**
 * عکس‌های فایل تازه پیش از ثبت (PhotoPick وب): قاب نقطه‌چین با دوربین و گالری؛ عکس‌ها بعد از «ثبت فایل» ذخیره می‌شوند.
 */
export function PhotoPick({ photos, onChange }: { photos: NewPhoto[]; onChange: (p: NewPhoto[]) => void }) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const add = async (from: 'camera' | 'library') => {
    setBusy(true);
    try {
      const list = await pickPhotos(from);
      if (list.length) onChange([...photos, ...list].slice(0, 30));
    } catch (error) {
      showFailure(error, 'عکس اضافه نشد');
    } finally {
      setBusy(false);
    }
  };
  const btn = (icon: 'cam' | 'up', title: string, from: 'camera' | 'library') => (
    <Pressable
      onPress={() => void add(from)}
      disabled={busy}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        height: 48,
        paddingHorizontal: 20,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.line2,
        backgroundColor: pressed ? c.sunk : c.paper,
        opacity: busy ? 0.6 : 1,
      })}
    >
      <Icon name={icon} size={16} color={c.ink} />
      <T w="semibold">{title}</T>
    </Pressable>
  );
  return (
    <View style={{ gap: 12 }}>
      {busy && <SectionSkeleton kind="block" />}
      {photos.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {photos.map((p, i) => (
            <View key={i} style={{ width: 96, height: 72, borderRadius: 12, overflow: 'hidden', backgroundColor: c.sunk }}>
              <Image source={{ uri: dataUri(p.mime, p.thumb) }} style={{ width: 96, height: 72 }} />
              {i === 0 && (
                <View style={{ position: 'absolute', bottom: 4, right: 4, paddingHorizontal: 6, borderRadius: 6, backgroundColor: 'rgba(18,20,18,0.62)' }}>
                  <T size={11} w="bold" color="#FFFFFF">
                    کاور
                  </T>
                </View>
              )}
              <Pressable
                onPress={() => onChange(photos.filter((_, j) => j !== i))}
                accessibilityRole="button"
                accessibilityLabel={`برداشتن عکس ${toFaDigits(i + 1)}`}
                hitSlop={8}
                style={{
                  position: 'absolute',
                  top: 4,
                  left: 4,
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  backgroundColor: 'rgba(18,20,18,0.62)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="x" size={14} color="#FFFFFF" />
              </Pressable>
            </View>
          ))}
        </View>
      )}
      <View
        style={{
          alignItems: 'center',
          gap: 12,
          paddingVertical: 22,
          paddingHorizontal: 16,
          borderWidth: 1.5,
          borderStyle: 'dashed',
          borderColor: c.line2,
          borderRadius: 18,
          backgroundColor: c.paper2,
        }}
      >
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: c.line2,
            backgroundColor: c.paper,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="cam" size={24} color={c.ink} />
        </View>
        <T size={14} color={c.mute} style={{ textAlign: 'center', lineHeight: 24 }}>
          {photos.length
            ? `${toFaDigits(photos.length)} عکس آماده است؛ عکس اول کاور فایل می‌شود.`
            : 'عکس‌ها بعد از «ثبت فایل» ذخیره می‌شوند؛ عکس اول کاور فایل می‌شود. بعداً هم از صفحه همین فایل می‌شود اضافه کرد.'}
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
          {btn('cam', 'گرفتن عکس', 'camera')}
          {btn('up', 'از گالری', 'library')}
        </View>
      </View>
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
