import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { A4_MAX, A4_MIN, useSettings, type Sensitivity } from '../settings/SettingsContext';
import type { Temperament } from '../tuner/tunings';
import type { ToneTimbre } from '../audio/referenceTone';
import type { FineTuners } from '../violin3d/guidance';
import { takeDate } from './format';
import { CloseIcon } from './icons';
import { Segmented } from './Segmented';
import { colors, fonts } from './theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Opens the Carnatic shruti & strings sheet. */
  onOpenShruti?: () => void;
}

const A4_PRESETS = [415, 432, 440, 442, 443];

/** The app version, and which over-the-air update is running, if any. */
function versionText(): string {
  const version = `v${Constants.expoConfig?.version ?? '?'}`;
  if (Platform.OS === 'web' || !Updates.isEnabled) return version;
  if (Updates.isEmbeddedLaunch || !Updates.createdAt) return `${version} · as installed`;
  return `${version} · updated ${takeDate(Updates.createdAt.getTime())}`;
}

export function SettingsSheet({ visible, onClose, onOpenShruti }: Props) {
  const { settings, update, reset } = useSettings();
  const insets = useSafeAreaInsets();
  const step = (d: number) => update({ a4: Math.round((settings.a4 + d) * 10) / 10 });

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close settings" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.grabber} />
        <View style={styles.header}>
          <Text style={styles.title}>Settings</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <CloseIcon color={colors.textDim} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {onOpenShruti ? (
            <Pressable onPress={onOpenShruti} style={styles.linkRow} accessibilityRole="button">
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>Shruti & strings</Text>
                <Text style={styles.hint}>Sa, the note of each of your four strings, swara script, presets</Text>
              </View>
              <Text style={styles.linkArrow}>›</Text>
            </Pressable>
          ) : null}
          <Section title="Reference pitch" hint="Match your teacher, orchestra or shruti box. Sa is set from this A4.">
            <View style={styles.a4Row}>
              <StepButton label="−" onPress={() => step(-1)} onLongPress={() => step(-0.1)} disabled={settings.a4 <= A4_MIN} />
              <View style={styles.a4Value}>
                <Text style={[styles.a4Number, fonts.numeric]}>{settings.a4.toFixed(settings.a4 % 1 ? 1 : 0)}</Text>
                <Text style={styles.a4Unit}>Hz  ·  A4</Text>
              </View>
              <StepButton label="+" onPress={() => step(1)} onLongPress={() => step(0.1)} disabled={settings.a4 >= A4_MAX} />
            </View>
            <Text style={styles.tiny}>Tap ±1 Hz · long-press ±0.1 Hz</Text>
            <View style={styles.chips}>
              {A4_PRESETS.map((f) => (
                <Pressable key={f} onPress={() => update({ a4: f })} style={[styles.chip, settings.a4 === f && styles.chipOn]}>
                  <Text style={[styles.chipText, settings.a4 === f && styles.chipTextOn]}>{f}</Text>
                </Pressable>
              ))}
            </View>
          </Section>

          <Section
            title="Intervals"
            hint={
              settings.temperament === 'pure'
                ? 'Pure: beatless fifths between strings (Western G 195.56 · D 293.33 · E 660.00 Hz at A440) and just-intonation swaras in Carnatic mode — a few cents away from a chromatic tuner.'
                : 'Equal temperament: every string and note is exactly where a chromatic tuner, piano or harmonium puts it. The Chromatic tab always uses this.'
            }
          >
            <Segmented<Temperament>
              options={[
                { value: 'equal', label: 'Equal (chromatic)' },
                { value: 'pure', label: 'Pure / just' },
              ]}
              value={settings.temperament}
              onChange={(temperament) => update({ temperament })}
            />
          </Section>

          <Section title="In-tune window" hint="How close counts as “in tune”. ±2¢ is beyond what most ears can hear.">
            <Segmented<number>
              options={[1, 2, 3, 5].map((v) => ({ value: v, label: `±${v}¢` }))}
              value={settings.tolerance}
              onChange={(tolerance) => update({ tolerance })}
            />
          </Section>

          <Section title="Microphone sensitivity" hint="Use Low in a noisy room, High for soft playing.">
            <Segmented<Sensitivity>
              options={[
                { value: 'low', label: 'Low' },
                { value: 'medium', label: 'Medium' },
                { value: 'high', label: 'High' },
              ]}
              value={settings.sensitivity}
              onChange={(sensitivity) => update({ sensitivity })}
            />
          </Section>

          <Section title="Fine tuners" hint="So the 3D violin points you to the fine tuner or the peg.">
            <Segmented<FineTuners>
              options={[
                { value: 'all', label: 'All four' },
                { value: 'e', label: 'E only' },
                { value: 'none', label: 'None' },
              ]}
              value={settings.fineTuners}
              onChange={(fineTuners) => update({ fineTuners })}
            />
          </Section>

          <Section title="Reference tone">
            <Segmented<ToneTimbre>
              options={[
                { value: 'warm', label: 'Warm' },
                { value: 'sine', label: 'Pure sine' },
              ]}
              value={settings.timbre}
              onChange={(timbre) => update({ timbre })}
            />
          </Section>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>Haptic feedback</Text>
              <Text style={styles.hint}>A gentle tap when a string locks in tune.</Text>
            </View>
            <Switch
              value={settings.haptics}
              onValueChange={(haptics) => update({ haptics })}
              trackColor={{ true: colors.accentDeep, false: colors.line }}
              thumbColor={settings.haptics ? colors.accent : colors.textDim}
            />
          </View>

          <Pressable onPress={reset} style={styles.resetBtn}>
            <Text style={styles.resetText}>Restore defaults</Text>
          </Pressable>
          <Text style={styles.about}>Naada · violin tuner for Carnatic & Western · {versionText()}</Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function StepButton(p: { label: string; onPress: () => void; onLongPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={p.onPress}
      onLongPress={p.onLongPress}
      disabled={p.disabled}
      style={({ pressed }) => [styles.stepBtn, pressed && { backgroundColor: colors.surfaceRaised }, p.disabled && { opacity: 0.35 }]}
      accessibilityRole="button"
    >
      <Text style={styles.stepText}>{p.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    maxHeight: '86%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginTop: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 12, paddingBottom: 6 },
  title: { color: colors.text, fontSize: 22, fontFamily: fonts.display },
  content: { paddingHorizontal: 22, paddingBottom: 12, gap: 22 },
  section: { gap: 10 },
  sectionTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  hint: { color: colors.textDim, fontSize: 12.5, lineHeight: 18 },
  tiny: { color: colors.textFaint, fontSize: 11.5, textAlign: 'center' },
  a4Row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  a4Value: { alignItems: 'center' },
  a4Number: { color: colors.text, fontSize: 40, fontWeight: '200' },
  a4Unit: { color: colors.textDim, fontSize: 12, letterSpacing: 1 },
  stepBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceHigh,
  },
  stepText: { color: colors.text, fontSize: 26, fontWeight: '300', marginTop: -2 },
  chips: { flexDirection: 'row', gap: 8, justifyContent: 'center', flexWrap: 'wrap' },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: colors.line },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.textDim, fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: colors.bg },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.surfaceHigh,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  linkArrow: { color: colors.accent, fontSize: 26, fontWeight: '300' },
  resetBtn: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 16 },
  resetText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  about: { color: colors.textFaint, fontSize: 11.5, textAlign: 'center' },
});
