import { memo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { swaraParts, type SwaraId, type SwaraScript } from '../carnatic/swaras';
import { colors, fonts } from './theme';

interface Props {
  id: SwaraId;
  /** −1 mandra (dot below), 0 madhya, +1 tara (dot above); ±2 = two dots. */
  sthayi: number;
  script: SwaraScript;
  size: number;
  color?: string;
  /** Single Latin letters (S R G …) for dense notation. */
  short?: boolean;
  /** Hide the variant number (1/2/3) — when the raga makes it obvious. */
  hideVariant?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * A swara as written in Carnatic notation: the syllable in the chosen
 * script, its variant as a subscript, and sthayi dots above (tara) or below
 * (mandra).
 */
export const SwaraText = memo(function SwaraText({ id, sthayi, script, size, color = colors.text, short, hideVariant, style }: Props) {
  const { text, variant } = swaraParts(id, script, short);
  const dot = Math.max(3, Math.round(size * 0.12));
  const dots = (n: number) => (
    <View style={[styles.dots, { height: dot + 2, gap: dot * 0.6 }]}>
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: color }} />
      ))}
    </View>
  );
  return (
    <View style={[styles.wrap, style]} accessibilityLabel={`${id}${sthayi < 0 ? ' mandra' : sthayi > 0 ? ' tara' : ''}`}>
      {dots(Math.max(0, sthayi))}
      <View style={styles.row}>
        <Text style={[styles.text, { fontSize: size, lineHeight: size * 1.22, color }]}>{text}</Text>
        {variant && !hideVariant ? (
          <Text style={[styles.variant, fonts.numeric, { fontSize: size * 0.42, color, marginBottom: size * 0.04 }]}>{variant}</Text>
        ) : null}
      </View>
      {dots(Math.max(0, -sthayi))}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-end' },
  dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  text: { fontWeight: '400' },
  variant: { fontWeight: '600', marginLeft: 1 },
});
