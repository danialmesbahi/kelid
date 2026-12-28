import { useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { filePageItems, fileRangeLabel, filesPerPage, folderPageItems, toFaDigits } from '@kelid/core';
import { useMotionValue } from './motion';
import { Icon, T } from './ui';
import { useColors } from './theme';

type PageStripProps = { page: number; pages: number; changePage: (n: number) => void; onJump?: () => void };

const step = { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' } as const;
const cell = { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' } as const;

/** در انتخاب فایل، سه‌نقطه ورودی پرش مستقیم به صفحه را باز می‌کند. */
export function FilePageStrip({ page, pages, changePage, onJump }: PageStripProps) {
  const c = useColors();
  const items = onJump ? folderPageItems(page, pages) : filePageItems(page, pages);
  const [width, setWidth] = useState(0);
  const position = useMotionValue(items.indexOf(page), 210);
  const translateX = position.interpolate({ inputRange: [0, items.length], outputRange: [0, -width] });
  return (
    <View style={{ flexDirection: 'row', alignSelf: 'center', alignItems: 'center', width: '100%', maxWidth: onJump ? 104 + items.length * 46 : 400, gap: 4 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="صفحه قبلی" disabled={page === 1} style={step} onPress={() => changePage(page - 1)}>
        <Icon name={onJump ? 'chr' : 'back'} color={page === 1 ? c.faint : c.priText} />
      </Pressable>
      <View style={{ flex: 1, paddingHorizontal: 4, backgroundColor: c.sunk, borderRadius: 14 }}>
        <View style={{ flexDirection: 'row' }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
          <Animated.View pointerEvents="none" style={{ position: 'absolute', start: 0, top: 4, bottom: 4, width: width / items.length,
            borderRadius: 10, backgroundColor: onJump ? c.priText : c.pri, transform: [{ translateX }] }} />
          {items.map((n, i) => n === null ? (
            onJump ? (
              <Pressable key={'gap' + i} accessibilityRole="button" accessibilityLabel="پرش به صفحه" style={cell} onPress={onJump}>
                <T color={c.priText} w="bold">…</T>
              </Pressable>
            ) : <View key={'gap' + i} style={cell}><T color={c.mute}>…</T></View>
          ) : (
            <Pressable key={n} accessibilityRole="button" accessibilityLabel={'صفحه ' + toFaDigits(n)} accessibilityState={{ selected: n === page }}
              onPress={() => changePage(n)} style={cell}>
              <T w="bold" color={n === page ? c.priInk : c.ink} adjustsFontSizeToFit numberOfLines={1}>{toFaDigits(n)}</T>
            </Pressable>
          ))}
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="صفحه بعدی" disabled={page === pages} style={step} onPress={() => changePage(page + 1)}>
        <Icon name={onJump ? 'chl' : 'fwd'} color={page === pages ? c.faint : c.priText} />
      </Pressable>
    </View>
  );
}

export function FilePages({ page, count, changePage }: { page: number; count: number; changePage: (n: number) => void }) {
  const c = useColors();
  const pages = Math.ceil(count / filesPerPage);
  if (pages <= 1) return null;
  return (
    <View style={{ paddingHorizontal: 10, paddingTop: 16, gap: 8, borderTopColor: c.line, borderTopWidth: 1, alignItems: 'center' }}>
      <T size={13} color={c.mute}>{fileRangeLabel(page, count)}</T>
      <FilePageStrip page={page} pages={pages} changePage={changePage} />
    </View>
  );
}
