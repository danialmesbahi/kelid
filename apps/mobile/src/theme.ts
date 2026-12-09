import { useColorScheme } from 'react-native';
import type { DealType } from '@kelid/core';

// همان توکن‌های packages/ui/src/kelid.css؛ هر تغییری آنجا اینجا هم بیاید.
const light = {
  bg: '#EFEEEA',
  paper: '#FFFFFF',
  paper2: '#FAF9F6',
  sunk: '#F2F1ED',
  line: '#E6E5E0',
  line2: '#D3D1CA',
  ink: '#121412',
  ink2: '#383D3A',
  mute: '#5C625E',
  faint: '#737874',
  pri: '#0E4D3F',
  priInk: '#FFFFFF',
  priTint: '#E5EFEA',
  priText: '#0E4D3F',
  sel: '#F1F6F3',
  selLine: '#C9DDD4',
  brass: '#A7834A',
  brassText: '#7E6233',
  ok: '#1F7A4D',
  warn: '#8F5E12',
  warnTint: '#F7EEDC',
  bad: '#B42318',
  badTint: '#FBEAE8',
  deep: '#121412',
  deepInk: '#FFFFFF',
  deepMute: '#B4B9B5',
  deepLine: '#2C302D',
  sale: '#0E4D3F',
  rent: '#8A5F1A',
  full: '#2F4A72',
};
export type Colors = typeof light;

const dark: Colors = {
  bg: '#090A09',
  paper: '#171A17',
  paper2: '#1B1E1B',
  sunk: '#222622',
  line: '#2F332F',
  line2: '#474C47',
  ink: '#F0F1ED',
  ink2: '#D3D7D2',
  mute: '#A9AFAA',
  faint: '#8D938E',
  pri: '#3A9A7F',
  priInk: '#04110D',
  priTint: '#15302A',
  priText: '#7DD0B5',
  sel: '#183129',
  selLine: '#2F5D4F',
  brass: '#C9A86F',
  brassText: '#D6B983',
  ok: '#5CC491',
  warn: '#E3B262',
  warnTint: '#2A2316',
  bad: '#F2867B',
  badTint: '#2E1715',
  deep: '#1E2420',
  deepInk: '#ECEDE9',
  deepMute: '#A3A9A4',
  deepLine: '#323833',
  sale: '#1C6A55',
  rent: '#9C6C22',
  full: '#3B5B8A',
};

/** وزن‌های وزیرمتن جدا بار می‌شوند؛ iOS از فونت متغیر وزن درست را برنمی‌دارد. */
export const font = {
  light: 'Vazirmatn-Light',
  regular: 'Vazirmatn',
  medium: 'Vazirmatn-Medium',
  semibold: 'Vazirmatn-SemiBold',
  bold: 'Vazirmatn-Bold',
} as const;

export const radius = { s: 10, m: 14, l: 20 } as const;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

/** رنگ پلاک؛ تنها رمز رنگی برنامه. */
export function dealColor(c: Colors, deal: DealType): string {
  return c[deal];
}
