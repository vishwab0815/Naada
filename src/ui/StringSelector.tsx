import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SWARA_FULL_NAME, type SwaraScript } from '../carnatic/swaras';
import type { StringTarget } from '../tuner/tunings';
import { SwaraText } from './SwaraText';
import { colors, fonts } from './theme';

interface Props {
  strings: StringTarget[];
  selected: string; // 'auto' | physical string id
  /** String currently heard (auto mode). */
  active: string | null;
  activeLocked: boolean;
  onSelect: (id: string) => void;
  script?: SwaraScript;
}

/**
 * AUTO plus one button per string, thickest first. In Carnatic mode a button
 * shows the string's swara, with the note it is tuned to and its target pitch
 * underneath, so the tuning can never be misread.
 */
export const StringSelector = memo(function StringSelector(p: Props) {
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => p.onSelect('auto')}
        style={[styles.auto, p.selected === 'auto' && styles.autoOn]}
        accessibilityRole="button"
        accessibilityState={{ selected: p.selected === 'auto' }}
      >
        <Text style={[styles.autoText, p.selected === 'auto' && styles.autoTextOn]}>AUTO</Text>
      </Pressable>
      <View style={styles.strings}>
        {p.strings.map((s) => {
          const pinned = p.selected === s.id;
          const heard = p.active === s.id;
          const ring = heard ? (p.activeLocked ? colors.good : colors.accent) : pinned ? colors.accent : colors.line;
          const textColor = pinned || heard ? colors.text : colors.textDim;
          return (
            <Pressable
              key={s.id}
              onPress={() => p.onSelect(pinned ? 'auto' : s.id)}
              accessibilityRole="button"
              accessibilityLabel={s.swara ? `${s.id} string, tuned to ${s.name}${s.octave}, ${SWARA_FULL_NAME[s.swara.id]}` : `${s.id} string`}
              accessibilityState={{ selected: pinned }}
              style={styles.item}
            >
              <View style={[styles.peg, { borderColor: ring }, pinned && styles.pegPinned, heard && p.activeLocked && styles.pegLocked]}>
                {s.swara && p.script ? (
                  <SwaraText id={s.swara.id} sthayi={s.swara.sthayi} script={p.script} size={18} color={textColor} />
                ) : (
                  <Text style={[styles.pegText, { color: textColor }]}>{s.id}</Text>
                )}
              </View>
              <Text style={[styles.freq, fonts.numeric]}>
                {s.swara ? `${s.name}${s.octave} · ` : ''}
                {s.frequency.toFixed(1)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  auto: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
    marginBottom: 18,
  },
  autoOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  autoText: { color: colors.textDim, fontSize: 12, fontWeight: '700', letterSpacing: 1.2 },
  autoTextOn: { color: colors.bg },
  strings: { flexDirection: 'row', gap: 8 },
  item: { alignItems: 'center', gap: 6 },
  peg: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceHigh,
  },
  pegPinned: { backgroundColor: colors.surfaceRaised },
  pegLocked: { backgroundColor: 'rgba(95,224,142,0.16)' },
  pegText: { fontSize: 22, fontWeight: '500', fontFamily: fonts.display },
  freq: { fontSize: 10.5, color: colors.textFaint },
});
