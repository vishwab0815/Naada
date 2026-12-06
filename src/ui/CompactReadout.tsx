import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { SwaraScript } from '../carnatic/swaras';
import type { SwaraTag } from '../tuner/tunings';
import { formatCents } from './NoteReadout';
import { SwaraText } from './SwaraText';
import { colors, fonts, tuneColor } from './theme';

interface Props {
  name: string | null;
  octave: number | null;
  cents: number | null;
  frequency: number;
  target: number | null;
  live: boolean;
  locked: boolean;
  tolerance: number;
  swara?: SwaraTag | null;
  script?: SwaraScript;
}

/** One-line note readout used under the 3D violin. */
export const CompactReadout = memo(function CompactReadout(p: Props) {
  const hasNote = p.name !== null && p.cents !== null;
  const color = hasNote ? (p.locked ? colors.good : tuneColor(Math.abs(p.cents!), p.tolerance)) : colors.textFaint;
  return (
    <View style={[styles.row, { opacity: hasNote && !p.live ? 0.55 : 1 }]}>
      {p.swara && p.script ? (
        <View style={styles.note}>
          <SwaraText id={p.swara.id} sthayi={p.swara.sthayi} script={p.script} size={36} color={hasNote ? colors.text : colors.textFaint} />
          <Text style={styles.west}>
            {p.name ?? ''}
            {p.octave ?? ''}
          </Text>
        </View>
      ) : (
        <View style={styles.note}>
          <Text style={[styles.letter, { color: hasNote ? colors.text : colors.textFaint }]}>{p.name ?? '–'}</Text>
          <Text style={styles.octave}>{p.octave ?? ''}</Text>
        </View>
      )}
      <Text style={[styles.cents, fonts.numeric, { color }]}>
        {hasNote ? formatCents(p.cents!) : '—'}
        <Text style={styles.unit}> ¢</Text>
      </Text>
      <View style={styles.hz}>
        <Text style={[styles.hzNow, fonts.numeric]}>{p.frequency > 0 ? p.frequency.toFixed(2) : '–––.––'} Hz</Text>
        <Text style={[styles.hzTarget, fonts.numeric]}>→ {p.target ? p.target.toFixed(2) : '–––.––'} Hz</Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6 },
  note: { flexDirection: 'row', alignItems: 'flex-end', minWidth: 86, gap: 4 },
  letter: { fontSize: 46, lineHeight: 52, fontWeight: '200', fontFamily: fonts.display },
  octave: { fontSize: 17, color: colors.textDim, marginLeft: 2, marginBottom: 8 },
  west: { fontSize: 13, color: colors.accent, fontWeight: '600', marginBottom: 10 },
  cents: { fontSize: 30, fontWeight: '300' },
  unit: { fontSize: 15, color: colors.textDim },
  hz: { alignItems: 'flex-end', minWidth: 104 },
  hzNow: { fontSize: 14, color: colors.text },
  hzTarget: { fontSize: 13, color: colors.textDim, marginTop: 2 },
});
