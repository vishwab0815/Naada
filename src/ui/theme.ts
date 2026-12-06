import { Platform } from 'react-native';

export const colors = {
  bg: '#0B0806',
  surface: '#15100C',
  surfaceHigh: '#1E1711',
  surfaceRaised: '#271E16',
  line: '#33281E',
  lineSoft: '#241C15',
  text: '#F5EDE0',
  textDim: '#A89884',
  textFaint: '#6E6253',
  accent: '#E3A653',
  accentDeep: '#A8692A',
  good: '#5FE08E',
  near: '#F2C14E',
  off: '#FF7B5C',
} as const;

export const fonts = {
  display: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, "Times New Roman", serif' }),
  numeric: { fontVariant: ['tabular-nums'] as 'tabular-nums'[] },
};

/** Colour for a deviation, used by JS-side text (worklets use interpolateColor). */
/** Colour for a played (fingered) note: in tune within 10¢, close within 25¢. */
export function noteColor(absCents: number): string {
  if (absCents <= 10) return colors.good;
  if (absCents <= 25) return colors.near;
  return colors.off;
}

export function tuneColor(absCents: number, tolerance: number): string {
  if (absCents <= tolerance) return colors.good;
  if (absCents <= 10) return colors.near;
  return colors.off;
}
