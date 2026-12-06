import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { TalaBeat } from '../carnatic/talas';
import { colors, fonts } from './theme';

/**
 * The kriyas of one avartana: ● clap, ○ wave, 2 3 4… finger counts of a
 * laghu, · a silent beat of a chapu tala. Angas are separated by a gap.
 */
export const TalaBeats = memo(function TalaBeats({ beats, current, size = 34 }: { beats: TalaBeat[]; current: number | null; size?: number }) {
  return (
    <View style={styles.row}>
      {beats.map((b, i) => {
        const on = current === i;
        const fg = on ? colors.bg : i === 0 ? colors.accent : colors.text;
        return (
          <View
            key={i}
            style={[
              styles.cell,
              { width: size, height: size, borderRadius: size / 2 },
              b.angaStart && i > 0 && styles.angaGap,
              i === 0 && styles.sam,
              on && styles.on,
            ]}
            accessibilityLabel={`Beat ${i + 1}, ${b.kriya === 'finger' ? `finger ${b.count}` : b.kriya}`}
          >
            {b.kriya === 'clap' ? (
              <View style={[styles.clap, { backgroundColor: fg }]} />
            ) : b.kriya === 'wave' ? (
              <View style={[styles.wave, { borderColor: fg }]} />
            ) : b.kriya === 'finger' ? (
              <Text style={[styles.count, fonts.numeric, { color: fg }]}>{b.count}</Text>
            ) : (
              <View style={[styles.rest, { backgroundColor: fg }]} />
            )}
          </View>
        );
      })}
    </View>
  );
});

export function TalaLegend() {
  return <Text style={styles.legend}>● clap · ○ wave · 2 3 4 finger counts · first beat is samam</Text>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceHigh,
    borderWidth: 1,
    borderColor: colors.line,
  },
  angaGap: { marginLeft: 8 },
  sam: { borderColor: colors.accentDeep },
  on: { backgroundColor: colors.accent, borderColor: colors.accent },
  clap: { width: 12, height: 12, borderRadius: 6 },
  wave: { width: 13, height: 13, borderRadius: 7, borderWidth: 2 },
  count: { fontSize: 14, fontWeight: '700' },
  rest: { width: 4, height: 4, borderRadius: 2, opacity: 0.6 },
  legend: { color: colors.textFaint, fontSize: 11.5 },
});
