import { isFolderColor } from '@kelid/core';

export const folderColors = [
  { name: 'سبز', value: '#37ac89' },
  { name: 'آبی', value: '#498be9' },
  { name: 'بنفش', value: '#9667da' },
  { name: 'صورتی', value: '#e26694' },
  { name: 'نارنجی', value: '#f38248' },
  { name: 'طلایی', value: '#eeb036' },
] as const;
export const defaultFolderColor = folderColors[0].value;

// Pick contrasting ink even when the user chooses a very dark custom swatch.
export function folderCheckColor(color: string) {
  const channel = (start: number) => {
    const value = parseInt(color.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return luminance < 0.18 ? '#fff' : '#04110d';
}

// The jade cover is the only material with more green than red. Keep that
// contrast as lighting, and composite the tinted pixels atop the original
// so that the brass key, white model, and anti-aliased silhouette are intact.
export function folderTint(color?: string) {
  const base = isFolderColor(color) ? color : defaultFolderColor;
  const channel = (start: number) => {
    const amount = (parseInt(base.slice(start, start + 2), 16) - 34) / 121;
    return [1 - amount, amount, 0, 0, 0];
  };
  return [...channel(1), ...channel(3), ...channel(5), -9, 9, 0, 1, -1];
}
