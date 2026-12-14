import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMicEngine } from '../audio/engine';
import {
  CUSTOM_MIDI_MAX,
  CUSTOM_MIDI_MIN,
  isValidCustomStrings,
  LAYOUT_NAME,
  planLayout,
  stringNotesLabel,
  tensionAdvice,
  type CarnaticLayout,
  type LayoutPlan,
  type LayoutString,
} from '../carnatic/layouts';
import { estimateShruti, formatCents, KATTAI, saFrequencyInOctave, type Shruti } from '../carnatic/shruti';
import { SCRIPT_LABEL, type SwaraScript } from '../carnatic/swaras';
import { NOTE_NAMES } from '../dsp/notes';
import { useSettings, type ShrutiPreset } from '../settings/SettingsContext';
import type { Temperament } from '../tuner/tunings';
import { Chip, Hint, PillButton, RoundButton } from './controls';
import { CloseIcon, MicIcon } from './icons';
import { Segmented } from './Segmented';
import { SwaraText } from './SwaraText';
import { colors, fonts } from './theme';

interface Props {
  visible: boolean;
  onClose: () => void;
}

const SCRIPTS: SwaraScript[] = ['latin', 'tamil', 'telugu', 'kannada', 'malayalam', 'devanagari'];
const LISTEN_SECONDS = 3;

type ListenState =
  | { kind: 'idle' }
  | { kind: 'listening'; heard: number; left: number }
  | { kind: 'result'; shruti: Shruti; frequency: number }
  | { kind: 'failed' };

export function ShrutiSheet({ visible, onClose }: Props) {
  const { settings, update } = useSettings();
  const insets = useSafeAreaInsets();
  const engine = useMicEngine();
  const { shruti, a4, temperament, layout, script, customStrings } = settings;
  const [listen, setListen] = useState<ListenState>({ kind: 'idle' });
  const cleanup = useRef<(() => void) | null>(null);

  const stopListening = useCallback(() => {
    cleanup.current?.();
    cleanup.current = null;
  }, []);
  useEffect(() => () => stopListening(), [stopListening]);
  // Closing the sheet stops listening and forgets the last result.
  useEffect(() => {
    if (!visible) stopListening();
  }, [visible, stopListening]);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (!visible) setListen({ kind: 'idle' });
  }

  const startListening = useCallback(async () => {
    stopListening();
    if (!engine.running) await engine.start();
    if (!engine.running) {
      setListen({ kind: 'failed' });
      return;
    }
    const readings: number[] = [];
    const startedAt = Date.now();
    setListen({ kind: 'listening', heard: 0, left: LISTEN_SECONDS });
    const off = engine.onFast((p) => {
      if (p.frequency > 0) readings.push(p.frequency);
    });
    const timer = setInterval(() => {
      const elapsed = (Date.now() - startedAt) / 1000;
      if (elapsed < LISTEN_SECONDS) {
        setListen({ kind: 'listening', heard: readings.length, left: Math.ceil(LISTEN_SECONDS - elapsed) });
        return;
      }
      stopListening();
      const r = estimateShruti(readings, a4);
      setListen(r && r.support > 0.5 ? { kind: 'result', shruti: r.shruti, frequency: r.frequency } : { kind: 'failed' });
    }, 250);
    cleanup.current = () => {
      off();
      clearInterval(timer);
    };
  }, [engine, a4, stopListening]);

  const setShruti = (s: Shruti) => update({ shruti: s });
  const stepCents = (d: number) => {
    let c = Math.round((shruti.cents + d) * 10) / 10;
    let pc = shruti.pc;
    if (c > 50) {
      c -= 100;
      pc = (pc + 1) % 12;
    } else if (c < -50) {
      c += 100;
      pc = (pc + 11) % 12;
    }
    setShruti({ pc, cents: c });
  };

  const plans: Record<CarnaticLayout, LayoutPlan> = {
    'pa-sa': planLayout('pa-sa', shruti, a4, temperament),
    'sa-pa': planLayout('sa-pa', shruti, a4, temperament),
    custom: planLayout('custom', shruti, a4, temperament, customStrings),
  };
  const gentler: CarnaticLayout = plans['pa-sa'].risk < plans['sa-pa'].risk ? 'pa-sa' : 'sa-pa';
  const setCustom = (notes: number[]) => update({ customStrings: notes, layout: 'custom', selectedString: 'auto' });

  const layoutText = layout === 'custom' ? stringNotesLabel(customStrings) : LAYOUT_NAME[layout];
  const presetName = `${NOTE_NAMES[shruti.pc]}${shruti.cents ? ` ${formatCents(shruti.cents)}¢` : ''} · ${layoutText}${a4 !== 440 ? ` · A${a4}` : ''}`;
  const savePreset = () => {
    const preset: ShrutiPreset = {
      id: `p${Date.now()}`,
      name: presetName,
      shruti,
      layout,
      a4,
      ...(layout === 'custom' ? { strings: [...customStrings] } : {}),
    };
    update({ presets: [preset, ...settings.presets.filter((p) => p.name !== presetName)].slice(0, 20) });
  };
  const presetIsOn = (p: ShrutiPreset) =>
    p.shruti.pc === shruti.pc &&
    p.shruti.cents === shruti.cents &&
    p.layout === layout &&
    p.a4 === a4 &&
    (layout !== 'custom' || (p.strings ?? []).join() === customStrings.join());
  const applyPreset = (p: ShrutiPreset) =>
    update({
      shruti: p.shruti,
      layout: p.layout === 'custom' && !isValidCustomStrings(p.strings) ? 'sa-pa' : p.layout,
      a4: p.a4,
      selectedString: 'auto',
      ...(p.layout === 'custom' && isValidCustomStrings(p.strings) ? { customStrings: [...p.strings] } : {}),
    });

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close shruti settings" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.grabber} />
        <View style={styles.header}>
          <Text style={styles.title}>Shruti & strings</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <CloseIcon color={colors.textDim} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* Sa */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Sa (shruti)</Text>
            <View style={styles.grid}>
              {NOTE_NAMES.map((n, pc) => (
                <Chip
                  key={n}
                  label={n}
                  sub={`${KATTAI[pc]} kattai`}
                  on={shruti.pc === pc}
                  onPress={() => setShruti({ pc, cents: 0 })}
                  accessibilityLabel={`Sa ${n}, ${KATTAI[pc]} kattai`}
                  style={styles.gridChip}
                />
              ))}
            </View>
            <View style={styles.fineRow}>
              <RoundButton label="−" onPress={() => stepCents(-1)} onLongPress={() => stepCents(-10)} accessibilityLabel="Sa 1 cent lower" />
              <View style={styles.fineValue}>
                <Text style={[styles.saBig, fonts.numeric]}>
                  {NOTE_NAMES[shruti.pc]} {formatCents(shruti.cents)}¢
                </Text>
                <Text style={[styles.tiny, fonts.numeric]}>
                  Sa = {saFrequencyInOctave(shruti, a4, 4).toFixed(2)} Hz · A4 = {a4} Hz
                </Text>
              </View>
              <RoundButton label="+" onPress={() => stepCents(1)} onLongPress={() => stepCents(10)} accessibilityLabel="Sa 1 cent higher" />
            </View>
            <Text style={styles.tinyCenter}>Tap ±1¢ · long-press ±10¢</Text>

            <View style={styles.listenBox}>
              {listen.kind === 'idle' ? (
                <PillButton label="Listen for Sa" icon={<MicIcon color={colors.accent} size={16} />} onPress={startListening} />
              ) : listen.kind === 'listening' ? (
                <Text style={styles.listenText}>
                  Play or sing a steady Sa… {listen.left}s {listen.heard > 0 ? '· hearing it' : ''}
                </Text>
              ) : listen.kind === 'result' ? (
                <View style={styles.resultRow}>
                  <Text style={[styles.listenText, fonts.numeric]}>
                    Heard {NOTE_NAMES[listen.shruti.pc]} {formatCents(listen.shruti.cents)}¢ ({listen.frequency.toFixed(2)} Hz)
                  </Text>
                  <View style={styles.resultActions}>
                    <PillButton label="Use it" primary onPress={() => { setShruti(listen.shruti); setListen({ kind: 'idle' }); }} />
                    <PillButton label="Again" onPress={startListening} />
                  </View>
                </View>
              ) : (
                <View style={styles.resultRow}>
                  <Text style={styles.listenText}>Couldn’t hear a steady Sa. Hold it longer, a little louder.</Text>
                  <PillButton label="Try again" onPress={startListening} />
                </View>
              )}
              <Hint>From a shruti box, tambura, keyboard or your voice. Sound in any octave works.</Hint>
            </View>
          </View>

          {/* Layout */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>String tuning</Text>
            <Hint>
              Read from the thickest string (the one called G) to the thinnest (E). Pick the card that matches how your strings are tuned, or set
              each string yourself under Custom strings.
            </Hint>
            {(['sa-pa', 'pa-sa'] as const).map((l) => (
              <LayoutCard
                key={l}
                plan={plans[l]}
                selected={layout === l}
                gentler={gentler === l}
                script={script}
                onPress={() => update({ layout: l, selectedString: 'auto' })}
              />
            ))}
            <CustomStringsCard
              plan={plans.custom}
              selected={layout === 'custom'}
              script={script}
              current={layout === 'custom' ? null : plans[layout]}
              onSelect={() => update({ layout: 'custom', selectedString: 'auto' })}
              onChange={setCustom}
            />
          </View>

          {/* Script */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Swara names</Text>
            <View style={styles.wrapRow}>
              {SCRIPTS.map((s) => (
                <Chip key={s} label={SCRIPT_LABEL[s]} on={script === s} onPress={() => update({ script: s })} />
              ))}
            </View>
          </View>

          {/* Intonation */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Swara targets</Text>
            <Segmented<Temperament>
              options={[
                { value: 'equal', label: 'Equal (chromatic)' },
                { value: 'pure', label: 'Just (pure)' },
              ]}
              value={temperament}
              onChange={(t) => update({ temperament: t })}
            />
            <Hint>
              {temperament === 'pure'
                ? 'Each swara is a pure interval from Sa or Pa, so it rings with the tambura (Ga₃ = 5/4, 14¢ below a keyboard). Pa is a beatless 3:2, about 2¢ above where a chromatic tuner puts it.'
                : 'Strings and swaras sit exactly where a chromatic tuner, keyboard or harmonium puts them (100¢ steps).'}
            </Hint>
          </View>

          {/* Presets */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Presets</Text>
            <View style={styles.wrapRow}>
              {settings.presets.map((p) => (
                <Chip
                  key={p.id}
                  label={p.name}
                  on={presetIsOn(p)}
                  onPress={() => applyPreset(p)}
                  onLongPress={() => update({ presets: settings.presets.filter((x) => x.id !== p.id) })}
                  accessibilityLabel={`Preset ${p.name}. Long-press to delete.`}
                />
              ))}
            </View>
            <PillButton label={`Save “${presetName}”`} onPress={savePreset} />
            {settings.presets.length ? <Hint>Tap a preset to use it · long-press to delete.</Hint> : null}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

function LayoutCard({ plan, selected, gentler, script, onPress }: {
  plan: LayoutPlan;
  selected: boolean;
  gentler: boolean;
  script: SwaraScript;
  onPress: () => void;
}) {
  const warnings = plan.strings.map(tensionAdvice).filter((w): w is string => !!w);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${LAYOUT_NAME[plan.layout]} layout`}
      style={[styles.layoutCard, selected && styles.layoutCardOn]}
    >
      <View style={styles.layoutHead}>
        <Text style={[styles.layoutName, selected && { color: colors.accent }]}>{LAYOUT_NAME[plan.layout]}</Text>
        {gentler ? <Text style={styles.badge}>gentlest on strings</Text> : null}
      </View>
      {plan.strings.map((s, i) => (
        <View key={s.id} style={styles.stringRow}>
          <Text style={styles.stringId}>{i === 0 ? 'thick' : i === 3 ? 'thin' : ''}</Text>
          <Text style={styles.stringName}>{s.id} string</Text>
          <Text style={styles.arrow}>→</Text>
          <View style={styles.swaraCell}>
            <SwaraText id={s.swara} sthayi={s.sthayi} script={script} size={17} />
          </View>
          <Text style={[styles.note, fonts.numeric]}>
            {s.note.name}
            {s.note.octave} · {s.frequency.toFixed(1)}
          </Text>
          <TensionChange s={s} />
        </View>
      ))}
      {warnings.map((w) => (
        <Text key={w} style={styles.warn}>
          {w}
        </Text>
      ))}
    </Pressable>
  );
}

/** How far a string moves from its standard pitch, in semitones ("same", "↑2", "↓5"). */
function TensionChange({ s }: { s: LayoutString }) {
  return (
    <Text
      style={[
        styles.change,
        fonts.numeric,
        s.tension === 'very-tight' ? { color: colors.off } : s.tension === 'tight' ? { color: colors.near } : null,
      ]}
    >
      {Math.abs(s.semitoneChange) < 0.05 ? 'same' : `${s.semitoneChange > 0 ? '↑' : '↓'}${Math.abs(Math.round(s.semitoneChange * 10) / 10)}`}
    </Text>
  );
}

/** Any note on each string: − / + a semitone, long-press an octave. */
function CustomStringsCard({ plan, selected, script, current, onSelect, onChange }: {
  plan: LayoutPlan;
  selected: boolean;
  script: SwaraScript;
  /** The Sa–Pa layout in use, to start from; null when custom is in use. */
  current: LayoutPlan | null;
  onSelect: () => void;
  onChange: (notes: number[]) => void;
}) {
  const notes = plan.strings.map((s) => s.midi);
  const step = (i: number, by: number) => {
    const next = [...notes];
    next[i] = Math.min(CUSTOM_MIDI_MAX, Math.max(CUSTOM_MIDI_MIN, next[i] + by));
    onChange(next);
  };
  const warnings = plan.strings.map(tensionAdvice).filter((w): w is string => !!w);
  return (
    <View style={[styles.layoutCard, selected && styles.layoutCardOn]}>
      <Pressable
        onPress={onSelect}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={`Custom strings, ${stringNotesLabel(notes)}`}
        style={styles.layoutHead}
      >
        <Text style={[styles.layoutName, selected && { color: colors.accent }]}>{LAYOUT_NAME.custom}</Text>
        <Text style={[styles.badgeDim, fonts.numeric]}>{stringNotesLabel(notes)}</Text>
      </Pressable>
      {plan.strings.map((s, i) => (
        <View key={s.id} style={styles.stringRow}>
          <Text style={styles.stringId}>{i === 0 ? 'thick' : i === 3 ? 'thin' : ''}</Text>
          <Text style={styles.customId}>{s.id}</Text>
          <RoundButton
            label="−"
            size={32}
            onPress={() => step(i, -1)}
            onLongPress={() => step(i, -12)}
            disabled={s.midi <= CUSTOM_MIDI_MIN}
            accessibilityLabel={`${s.id} string a semitone lower`}
          />
          <View style={styles.customNote}>
            <Text style={[styles.customNoteText, fonts.numeric]}>
              {s.note.name}
              {s.note.octave}
            </Text>
            <Text style={[styles.customHz, fonts.numeric]}>{s.frequency.toFixed(1)}</Text>
          </View>
          <RoundButton
            label="+"
            size={32}
            onPress={() => step(i, 1)}
            onLongPress={() => step(i, 12)}
            disabled={s.midi >= CUSTOM_MIDI_MAX}
            accessibilityLabel={`${s.id} string a semitone higher`}
          />
          <View style={styles.swaraCell}>
            <SwaraText id={s.swara} sthayi={s.sthayi} script={script} size={17} />
          </View>
          <TensionChange s={s} />
        </View>
      ))}
      <Text style={styles.tinyCenter}>Tap − / + for a semitone · long-press for an octave</Text>
      {current ? (
        <PillButton
          label={`Start from ${LAYOUT_NAME[current.layout]} (${stringNotesLabel(current.strings.map((s) => s.midi))})`}
          onPress={() => onChange(current.strings.map((s) => s.midi))}
          style={styles.startFrom}
        />
      ) : null}
      {warnings.map((w) => (
        <Text key={w} style={styles.warn}>
          {w}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    maxHeight: '90%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginTop: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 12, paddingBottom: 6 },
  title: { color: colors.text, fontSize: 22, fontFamily: fonts.display },
  content: { paddingHorizontal: 20, paddingBottom: 16, gap: 26 },
  section: { gap: 10 },
  sectionTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, justifyContent: 'center' },
  gridChip: { width: '15%', minWidth: 48, paddingHorizontal: 4 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fineRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  fineValue: { alignItems: 'center' },
  saBig: { color: colors.text, fontSize: 26, fontWeight: '300' },
  tiny: { color: colors.textDim, fontSize: 12 },
  tinyCenter: { color: colors.textFaint, fontSize: 11.5, textAlign: 'center' },
  listenBox: { gap: 8, alignItems: 'center', paddingTop: 4 },
  listenText: { color: colors.text, fontSize: 14, textAlign: 'center' },
  resultRow: { alignItems: 'center', gap: 8 },
  resultActions: { flexDirection: 'row', gap: 10 },
  layoutCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    gap: 6,
    backgroundColor: colors.surfaceHigh,
  },
  layoutCardOn: { borderColor: colors.accent, backgroundColor: colors.surfaceRaised },
  layoutHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  layoutName: { color: colors.text, fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },
  badge: { color: colors.good, fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  stringRow: { flexDirection: 'row', alignItems: 'center', minHeight: 30 },
  stringId: { color: colors.textFaint, fontSize: 10, width: 30 },
  stringName: { color: colors.textDim, fontSize: 13, width: 64 },
  arrow: { color: colors.textFaint, fontSize: 12, width: 16 },
  swaraCell: { width: 44, alignItems: 'center' },
  note: { color: colors.text, fontSize: 13, flex: 1 },
  change: { color: colors.textDim, fontSize: 13, width: 48, textAlign: 'right' },
  warn: { color: colors.near, fontSize: 12, lineHeight: 17 },
  badgeDim: { color: colors.textDim, fontSize: 12, fontWeight: '600', letterSpacing: 0.4 },
  customId: { color: colors.textDim, fontSize: 13, width: 18 },
  customNote: { width: 62, alignItems: 'center' },
  customNoteText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  customHz: { color: colors.textFaint, fontSize: 10.5 },
  startFrom: { alignSelf: 'center', marginTop: 2 },
});
