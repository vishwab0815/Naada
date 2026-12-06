import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useMic } from '../audio/engine';
import { nearestLine, type Naming } from '../carnatic/grid';
import type { LayoutPlan } from '../carnatic/layouts';
import { SWARA_SEMITONE, type Intonation, type SwaraScript } from '../carnatic/swaras';
import { centsBetween } from '../dsp/notes';
import { SwaraText } from './SwaraText';
import { colors, fonts, noteColor } from './theme';

interface Props {
  width: number;
  plan: LayoutPlan;
  naming: Naming;
  intonation: Intonation;
  script: SwaraScript;
  /** False while the screen is hidden: no re-render per pitch change. */
  active?: boolean;
}

/** Semitones shown above each open string (first position, up to the 4th finger's stretch). */
const POSITIONS = 7;
const HEIGHT = 330;
const TOP = 64;
const CHIP = 30;

/** Distance from the nut for a stop `k` semitones up, as a fraction of the drawn length. */
function along(k: number): number {
  return (1 - Math.pow(2, -k / 12)) / (1 - Math.pow(2, -(POSITIONS + 0.6) / 12));
}

/**
 * Where each swara falls on the four strings in first position, for the
 * chosen layout and raga. Real proportions: stops get closer together up
 * the string. The note being played lights up on every string that has it.
 */
export const FingerboardMap = memo(function FingerboardMap({ width, plan, naming, intonation, script, active = true }: Props) {
  const { pitch } = useMic(active);
  const usable = HEIGHT - TOP - 18;
  const margin = 34;
  const gap = (width - 2 * margin) / 3;
  const xOf = (i: number) => margin + i * gap;
  const yOf = (k: number) => TOP + along(Math.max(0, k)) * usable;

  // The heard pitch, in semitones above madhya Sa, and the swara it is nearest.
  const heard = pitch.live && pitch.frequency > 0 ? centsBetween(pitch.frequency, plan.madhyaSa) : null;
  const near = heard !== null ? nearestLine(heard, naming, intonation, false) : null;
  const markColor = near ? noteColor(Math.abs(near.deviation)) : colors.accent;

  const chips: { key: string; x: number; y: number; semis: number; id: (typeof naming.names)[number]; sthayi: number; lit: boolean }[] = [];
  const markers: { key: string; x: number; y: number }[] = [];
  plan.strings.forEach((s, i) => {
    const open = SWARA_SEMITONE[s.swara] + 12 * s.sthayi;
    for (let k = 1; k <= POSITIONS; k++) {
      const semis = open + k;
      const st = ((semis % 12) + 12) % 12;
      if (!naming.inRaga[st]) continue;
      const sthayi = Math.floor(semis / 12);
      const lit = near !== null && near.line.id === naming.names[st] && near.line.sthayi === sthayi;
      chips.push({ key: `${s.id}${k}`, x: xOf(i), y: yOf(k), semis, id: naming.names[st], sthayi, lit });
    }
    if (heard !== null) {
      const k = heard / 100 - open;
      // A lit chip already shows the spot; the marker is for in-between
      // pitches and open strings.
      const onChip = chips.some((c) => c.key === `${s.id}${Math.round(k)}` && c.lit) && Math.abs(k - Math.round(k)) < 0.35;
      if (k >= -0.4 && k <= POSITIONS + 0.4 && !onChip) markers.push({ key: s.id, x: xOf(i), y: yOf(k) });
    }
  });

  return (
    <View style={{ width, height: HEIGHT }}>
      {/* Tapes at every semitone, like a beginner's fingerboard. */}
      {Array.from({ length: POSITIONS }, (_, j) => (
        <View key={`tape${j}`} style={[styles.tape, { top: yOf(j + 1), left: margin - 16, width: width - 2 * margin + 32 }]} />
      ))}
      <View style={[styles.nut, { top: TOP - 3, left: margin - 18, width: width - 2 * margin + 36 }]} />
      {plan.strings.map((s, i) => (
        <View key={s.id}>
          <View style={[styles.string, { left: xOf(i) - (2.4 - i * 0.45) / 2, width: 2.4 - i * 0.45, top: TOP, height: usable + 12 }]} />
          <View style={[styles.head, { left: xOf(i) - 30, top: 0 }]}>
            <SwaraText id={s.swara} sthayi={s.sthayi} script={script} size={17} color={colors.text} />
            <Text style={[styles.headSub, fonts.numeric]}>
              {s.id} · {s.note.name}
              {s.note.octave}
            </Text>
          </View>
        </View>
      ))}
      {chips.map((c) => (
        <View
          key={c.key}
          style={[
            styles.chip,
            { left: c.x - CHIP / 2, top: c.y - CHIP / 2 },
            (c.id === 'S' || c.id === 'P') && styles.chipAnchor,
            c.lit && { backgroundColor: markColor, borderColor: markColor },
          ]}
        >
          <SwaraText id={c.id} sthayi={c.sthayi} script={script} size={11.5} short color={c.lit ? colors.bg : colors.text} />
        </View>
      ))}
      {markers.map((m) => (
        <View key={`m${m.key}`} pointerEvents="none" style={[styles.marker, { left: m.x - 7, top: m.y - 7, backgroundColor: markColor }]} />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  tape: { position: 'absolute', height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  nut: { position: 'absolute', height: 6, borderRadius: 3, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.line },
  string: { position: 'absolute', backgroundColor: '#C9B79C' },
  head: { position: 'absolute', width: 60, alignItems: 'center' },
  headSub: { color: colors.textFaint, fontSize: 10.5, marginTop: 1 },
  chip: {
    position: 'absolute',
    width: CHIP,
    height: CHIP,
    borderRadius: CHIP / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceHigh,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipAnchor: { borderColor: colors.accentDeep },
  marker: { position: 'absolute', width: 14, height: 14, borderRadius: 7, opacity: 0.9, borderWidth: 2, borderColor: colors.bg },
});
