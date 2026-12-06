import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { SwaraScript } from '../carnatic/swaras';
import type { SwaraTag } from '../tuner/tunings';
import { ArrowIcon } from './icons';
import { SwaraText } from './SwaraText';
import { colors, fonts, tuneColor } from './theme';

export interface ReadoutProps {
  name: string | null;
  octave: number | null;
  cents: number | null;
  frequency: number;
  target: number | null;
  live: boolean;
  locked: boolean;
  tolerance: number;
  /** Shown instead of a note when nothing is heard. */
  idleHint: string;
  /** Carnatic mode: the swara to show large (Western note goes small). */
  swara?: SwaraTag | null;
  script?: SwaraScript;
  /** True when the target is an open string (advice: tighten/loosen). */
  isString?: boolean;
}

export function formatCents(c: number): string {
  const v = Math.abs(c) >= 100 ? Math.round(c).toString() : c.toFixed(1);
  return c > 0.05 ? `+${v}` : c < -0.05 ? v : '0.0';
}

export function guidanceFor(cents: number, locked: boolean, tolerance: number, isString: boolean): { text: string; dir: 'up' | 'down' | null } {
  if (locked || Math.abs(cents) <= tolerance) return { text: 'In tune', dir: null };
  const far = Math.abs(cents) > 50;
  if (cents < 0) return { text: isString ? (far ? 'Too low · tighten' : 'Flat · tune up') : far ? 'Low · play higher' : 'Flat', dir: 'up' };
  return { text: isString ? (far ? 'Too high · loosen' : 'Sharp · tune down') : far ? 'High · play lower' : 'Sharp', dir: 'down' };
}

export const NoteReadout = memo(function NoteReadout(p: ReadoutProps) {
  const hasNote = p.name !== null && p.cents !== null;
  const color = hasNote ? (p.locked ? colors.good : tuneColor(Math.abs(p.cents!), p.tolerance)) : colors.textFaint;
  const letter = p.name ? p.name[0] : '–';
  const accidental = p.name && p.name.length > 1 ? p.name.slice(1) : '';
  const anya = hasNote && p.swara && !p.swara.inRaga;

  const guidance = hasNote ? guidanceFor(p.cents!, p.locked, p.tolerance, p.isString ?? true) : { text: p.idleHint, dir: null };

  return (
    <View style={[styles.wrap, { opacity: hasNote && !p.live ? 0.55 : 1 }]}>
      {p.swara && p.script ? (
        <View style={styles.swaraRow}>
          <SwaraText id={p.swara.id} sthayi={p.swara.sthayi} script={p.script} size={76} color={hasNote ? colors.text : colors.textFaint} />
        </View>
      ) : (
        <View style={styles.noteRow}>
          <Text style={[styles.letter, { color: hasNote ? colors.text : colors.textFaint }]}>{letter}</Text>
          <View style={styles.noteSide}>
            <Text style={[styles.accidental, { color: colors.text }]}>{accidental}</Text>
            <Text style={styles.octave}>{p.octave ?? ''}</Text>
          </View>
        </View>
      )}

      <Text style={[styles.cents, fonts.numeric, { color }]}>
        {hasNote ? formatCents(p.cents!) : '—'}
        <Text style={styles.centsUnit}> ¢</Text>
      </Text>

      <View style={styles.pills}>
        <View style={[styles.guidance, p.locked && styles.guidanceLocked]}>
          {guidance.dir ? <ArrowIcon direction={guidance.dir} color={color} size={14} /> : null}
          <Text style={[styles.guidanceText, { color: hasNote ? color : colors.textDim }]}>{guidance.text}</Text>
        </View>
        {anya ? (
          <View style={styles.anya}>
            <Text style={styles.anyaText}>outside the raga</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.hzRow}>
        {p.swara && p.name ? (
          <Text style={[styles.west, fonts.numeric]}>
            {p.name}
            {p.octave}
          </Text>
        ) : null}
        <Text style={[styles.hz, fonts.numeric]}>
          {p.frequency > 0 ? p.frequency.toFixed(2) : '–––.––'}
          <Text style={styles.hzUnit}> Hz</Text>
        </Text>
        <Text style={styles.hzSep}>→</Text>
        <Text style={[styles.hzTarget, fonts.numeric]}>
          {p.target ? p.target.toFixed(2) : '–––.––'}
          <Text style={styles.hzUnit}> Hz</Text>
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  noteRow: { flexDirection: 'row', alignItems: 'flex-start', height: 104 },
  swaraRow: { height: 112, justifyContent: 'center' },
  letter: { fontSize: 96, lineHeight: 104, fontWeight: '200', fontFamily: fonts.display },
  noteSide: { marginLeft: 4, height: 104, justifyContent: 'space-between', paddingVertical: 10 },
  accidental: { fontSize: 30, fontWeight: '300', minWidth: 20 },
  octave: { fontSize: 22, color: colors.textDim, fontWeight: '300' },
  cents: { fontSize: 34, fontWeight: '300', marginTop: 2 },
  centsUnit: { fontSize: 18, color: colors.textDim },
  pills: { flexDirection: 'row', gap: 8, marginTop: 8, alignItems: 'center' },
  guidance: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surfaceHigh,
    maxWidth: 320,
  },
  guidanceLocked: { backgroundColor: 'rgba(95,224,142,0.14)' },
  guidanceText: { fontSize: 14, fontWeight: '600', letterSpacing: 0.3, textAlign: 'center' },
  anya: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: colors.off },
  anyaText: { color: colors.off, fontSize: 12, fontWeight: '700' },
  hzRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 14 },
  west: { fontSize: 14, color: colors.accent, fontWeight: '600' },
  hz: { fontSize: 15, color: colors.text },
  hzTarget: { fontSize: 15, color: colors.textDim },
  hzSep: { fontSize: 13, color: colors.textFaint },
  hzUnit: { fontSize: 12, color: colors.textFaint },
});
