import { useIsFocused } from 'expo-router';
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMic } from '../audio/engine';
import { referenceTone } from '../audio/referenceTone';
import { LAYOUT_NAME, stringNotesLabel } from '../carnatic/layouts';
import { findRaga } from '../carnatic/ragas';
import { formatCents as formatShruti, KATTAI } from '../carnatic/shruti';
import { sthayiName, swaraLabel } from '../carnatic/swaras';
import { centsBetween, nearestNote, NOTE_NAMES } from '../dsp/notes';
import { SENSITIVITY_DB, useSettings } from '../settings/SettingsContext';
import { NOTE_STRING_RANGE_CENTS, resolveWith, tuningContext, type StringTarget, type TunerMode } from '../tuner/tunings';
import { useInTune } from '../tuner/useInTune';
import { CentsGauge } from '../ui/CentsGauge';
import { CompactReadout } from '../ui/CompactReadout';
import { CubeIcon, GaugeIcon, GearIcon, MicIcon, SpeakerIcon } from '../ui/icons';
import { LevelMeter } from '../ui/LevelMeter';
import { LoadingMark } from '../ui/LoadingMark';
import { NoteReadout } from '../ui/NoteReadout';
import { Segmented } from '../ui/Segmented';
import { SettingsSheet } from '../ui/SettingsSheet';
import { ShrutiSheet } from '../ui/ShrutiSheet';
import { StringSelector } from '../ui/StringSelector';
import { StrobeBand } from '../ui/StrobeBand';
import { colors, fonts, noteColor, tuneColor } from '../ui/theme';
import { fingerStops, type Fingering } from '../violin3d/fingering';
import { hasFineTuner } from '../violin3d/guidance';
import { CAN_SHOW_3D } from '../violin3d/support';
import { useGuidance } from '../violin3d/useGuidance';

// three.js is large: load the 3D view only when it is shown.
const Violin3DView = lazy(() => import('../violin3d/Violin3DView'));

/**
 * If the 3D view fails to load or crashes while rendering, show the gauge
 * instead of taking the whole app down.
 */
class Fallback3D extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn('Naada 3D view failed to load', error);
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** A pinned string this far off is probably tuned differently (or another string). */
const FAR_OFF_CENTS = 150;

export function TunerScreen() {
  const { settings, update } = useSettings();
  const { width, height } = useWindowDimensions();
  const contentWidth = Math.min(width - 32, 420, height * 0.5);
  const minDb = SENSITIVITY_DB[settings.sensitivity];
  const focused = useIsFocused();
  const mic = useMic(focused);
  const { pitch, status, engine } = mic;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shrutiOpen, setShrutiOpen] = useState(false);
  const [toneOn, setToneOn] = useState(false);
  const carnatic = settings.mode === 'carnatic';
  const stringsMode = settings.mode !== 'chromatic';

  const ctx = useMemo(
    () =>
      tuningContext({
        mode: settings.mode,
        a4: settings.a4,
        temperament: settings.temperament,
        selectedString: settings.selectedString,
        shruti: settings.shruti,
        layout: settings.layout,
        customStrings: settings.customStrings,
        ragaId: settings.ragaId,
      }),
    [
      settings.mode,
      settings.a4,
      settings.temperament,
      settings.selectedString,
      settings.shruti,
      settings.layout,
      settings.customStrings,
      settings.ragaId,
    ],
  );
  // The other Sa–Pa layout, to notice when the strings are tuned that way.
  const otherCtx = useMemo(
    () =>
      carnatic && settings.layout !== 'custom'
        ? tuningContext({
            mode: 'carnatic',
            a4: settings.a4,
            temperament: settings.temperament,
            selectedString: 'auto',
            shruti: settings.shruti,
            layout: settings.layout === 'pa-sa' ? 'sa-pa' : 'pa-sa',
            ragaId: settings.ragaId,
          })
        : null,
    [carnatic, settings.a4, settings.temperament, settings.shruti, settings.layout, settings.ragaId],
  );

  // Playing notes (a varisai, a phrase) rather than tuning: an open string then
  // counts only when it is the nearest note, so a flat Ri₁ is not taken for a
  // sharp open Sa. A pause (the reading lapses) restores the tuning range.
  const [playingNotes, setPlayingNotes] = useState(false);
  const target = useMemo(
    () => (pitch.frequency > 0 ? resolveWith(pitch.frequency, ctx, playingNotes ? NOTE_STRING_RANGE_CENTS : undefined) : null),
    [pitch.frequency, ctx, playingNotes],
  );
  if (stringsMode && pitch.live && target && !target.stringId && !playingNotes) setPlayingNotes(true);
  else if (pitch.frequency === 0 && playingNotes) setPlayingNotes(false);
  const locked = useInTune(target?.cents ?? null, pitch.live, settings.tolerance, settings.haptics);

  // ── Animated values for the gauge and strobe (run on the UI thread).
  const centsEased = useSharedValue(0);
  const centsLive = useSharedValue(0);
  const presence = useSharedValue(0);
  useEffect(() => {
    if (target) {
      const c = Math.max(-60, Math.min(60, target.cents));
      centsEased.set(withTiming(c, { duration: 110 }));
      centsLive.set(c);
    } else {
      centsEased.set(withTiming(0, { duration: 400 }));
      centsLive.set(0);
    }
    presence.set(withTiming(target ? (pitch.live ? 1 : 0.4) : 0, { duration: 220 }));
  }, [target, pitch.live, centsEased, centsLive, presence]);

  // ── What the big note shows when nothing is heard: the pinned string.
  const pinned: StringTarget | undefined = ctx.strings.find((s) => s.id === settings.selectedString);
  const display = target
    ? { name: target.name, octave: target.octave, target: target.frequency, swara: target.swara ?? null }
    : pinned
      ? { name: pinned.name, octave: pinned.octave, target: pinned.frequency, swara: pinned.swara ?? null }
      : { name: null, octave: null, target: null, swara: null };

  // ── Hints: a pinned string far from its target, or strings tuned in the other layout.
  let hint: { text: string; action?: { label: string; run: () => void } } | null = null;
  if (target && pitch.live && pinned && Math.abs(target.cents) >= FAR_OFF_CENTS) {
    const heard = nearestNote(pitch.frequency, settings.a4);
    const semis = Math.round(target.cents / 100);
    const where = `${Math.abs(semis)} semitone${Math.abs(semis) === 1 ? '' : 's'} ${semis > 0 ? 'above' : 'below'}`;
    const goal = pinned.swara ? `${swaraLabel(pinned.swara.id, settings.script)} (${pinned.name}${pinned.octave})` : `${pinned.name}${pinned.octave}`;
    if (settings.mode === 'violin' && Math.abs(semis) >= 2) {
      hint = {
        text: `Heard ${heard.name}${heard.octave}, ${where} ${goal}. Tuned for Carnatic?`,
        action: { label: 'Carnatic mode', run: () => update({ mode: 'carnatic', selectedString: 'auto' }) },
      };
    } else {
      hint = { text: `Heard ${heard.name}${heard.octave} — ${where} ${goal} on the ${pinned.id} string. ${target.cents < 0 ? 'Tighten' : 'Loosen'} slowly, or check it is the right string.` };
    }
  } else if (carnatic && target && pitch.live && !target.stringId && otherCtx && settings.selectedString === 'auto') {
    const other = otherCtx.strings.find((s) => Math.abs(centsBetween(pitch.frequency, s.frequency)) < 30);
    const mine = ctx.strings.some((s) => s.name === other?.name && s.octave === other?.octave);
    if (other && !mine) {
      const name = LAYOUT_NAME[settings.layout === 'pa-sa' ? 'sa-pa' : 'pa-sa'];
      hint = {
        text: `That open string matches ${name} tuning.`,
        action: { label: `Use ${name}`, run: () => update({ layout: settings.layout === 'pa-sa' ? 'sa-pa' : 'pa-sa' }) },
      };
    }
  }

  // ── Reference tone: pinned string, else last heard string, else Sa / A.
  const [lastString, setLastString] = useState<string | null>(null);
  const heardString = target?.stringId ?? null;
  if (heardString && heardString !== lastString) setLastString(heardString);
  const toneString = pinned ?? ctx.strings.find((s) => s.id === lastString);
  const toneFrequency = toneString ? toneString.frequency : carnatic && ctx.madhyaSa ? ctx.madhyaSa : settings.a4;
  const toneLabel = toneString
    ? toneString.swara
      ? `${swaraLabel(toneString.swara.id, settings.script)} (${sthayiName(toneString.swara.sthayi)})`
      : toneString.id
    : carnatic
      ? swaraLabel('S', settings.script)
      : 'A';

  // The tone plays only while this tab is shown.
  const toneActive = toneOn && focused;
  useEffect(() => {
    if (toneActive) referenceTone.play(toneFrequency, settings.timbre).catch(() => setToneOn(false));
    else referenceTone.stop();
  }, [toneActive, toneFrequency, settings.timbre]);
  useEffect(() => () => referenceTone.stop(), []);
  const toggleTone = useCallback(() => setToneOn((on) => !on), []);

  const onSelectString = useCallback((id: string) => update({ selectedString: id }), [update]);
  const onMode = useCallback((mode: TunerMode) => update({ mode, selectedString: 'auto' }), [update]);

  // ── 3D violin: which tool to turn and which way.
  const [gl3dFailed, setGl3dFailed] = useState(false);
  const on3dFailed = useCallback(() => setGl3dFailed(true), []);
  const show3D = CAN_SHOW_3D && stringsMode && settings.view === 'violin3d' && !gl3dFailed;
  const guidance = useGuidance(target, pitch.live, settings.tolerance, locked, settings.fineTuners);
  const guideColor = target ? (locked ? colors.good : tuneColor(Math.abs(target.cents), settings.tolerance)) : colors.accent;
  const loudness = Math.max(0, Math.min(1, (pitch.db - minDb) / 30));
  const fineTuner = useMemo(
    () => Object.fromEntries(['G', 'D', 'A', 'E'].map((id) => [id, hasFineTuner(id, settings.fineTuners)])),
    [settings.fineTuners],
  );
  // A fingered note: where it is stopped, for the markers on the 3D fingerboard.
  const fingering = useMemo<Fingering | null>(() => {
    if (!show3D || !target || target.stringId) return null;
    const place = fingerStops(pitch.frequency, target.frequency, ctx.strings);
    if (place.stops.length === 0 && !place.outside) return null;
    const swara = carnatic ? target.swara : undefined;
    const label = swara
      ? `${swaraLabel(swara.id, settings.script)}${swara.sthayi ? ` (${sthayiName(swara.sthayi)})` : ''}`
      : `${target.name}${target.octave}`;
    return { ...place, label, cents: target.cents, anya: !!swara && !swara.inRaga, live: pitch.live };
  }, [show3D, target, pitch.frequency, pitch.live, ctx.strings, carnatic, settings.script]);
  const stageWidth = Math.min(width - 24, 460);

  const listening = status === 'listening';
  const ringText = mic.ring ? ` · rings ≈ ${mic.ring >= 1000 ? `${(mic.ring / 1000).toFixed(2)} kHz` : `${Math.round(mic.ring)} Hz`}` : '';
  const idleHint = !listening
    ? 'Not listening'
    : pitch.unpitched
      ? `No single pitch — percussion (jalra?)${ringText}`
      : stringsMode
        ? pinned
          ? `Bow the ${pinned.id} string`
          : 'Bow an open string'
        : 'Play a note';

  const raga = findRaga(settings.ragaId);
  const layoutText = settings.layout === 'custom' ? stringNotesLabel(settings.customStrings) : LAYOUT_NAME[settings.layout];
  const a4Text = `A4 = ${settings.a4 % 1 ? settings.a4.toFixed(1) : settings.a4} Hz`;
  const subtitle = carnatic
    ? `Sa ${NOTE_NAMES[settings.shruti.pc]}${settings.shruti.cents ? ` ${formatShruti(settings.shruti.cents)}¢` : ''} · ${KATTAI[settings.shruti.pc]} kattai · ${layoutText}${raga ? ` · ${raga.name}` : ''}`
    : settings.mode === 'chromatic'
      ? `${a4Text} · Equal temperament`
      : `${a4Text} · ${settings.temperament === 'pure' ? 'Pure fifths' : 'Equal temperament'}`;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={[styles.header, { width: contentWidth + 8 }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.brand}>Naada</Text>
          <Pressable
            onPress={() => (carnatic ? setShrutiOpen(true) : setSettingsOpen(true))}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={carnatic ? 'Shruti and strings' : 'Reference pitch settings'}
          >
            <Text style={[styles.subtitle, fonts.numeric]} numberOfLines={1}>
              {subtitle} <Text style={{ color: colors.accent }}>›</Text>
            </Text>
          </Pressable>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            onPress={listening ? () => engine.stop() : () => engine.start()}
            style={[styles.iconBtn, listening && styles.iconBtnLive]}
            accessibilityRole="button"
            accessibilityLabel={listening ? 'Stop listening' : 'Start listening'}
            hitSlop={6}
          >
            <MicIcon color={listening ? colors.bg : colors.textDim} size={19} />
          </Pressable>
          {stringsMode && CAN_SHOW_3D ? (
            <Pressable
              onPress={() => update({ view: settings.view === 'violin3d' ? 'gauge' : 'violin3d' })}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel={settings.view === 'violin3d' ? 'Show gauge' : 'Show 3D violin'}
              hitSlop={6}
            >
              {settings.view === 'violin3d' ? <GaugeIcon color={colors.textDim} size={19} /> : <CubeIcon color={colors.textDim} size={19} />}
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => setSettingsOpen(true)}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Settings"
            hitSlop={6}
          >
            <GearIcon color={colors.textDim} size={19} />
          </Pressable>
        </View>
      </View>

      <Segmented<TunerMode>
        size="sm"
        style={{ width: contentWidth }}
        options={[
          { value: 'carnatic', label: 'Carnatic' },
          { value: 'violin', label: 'Western' },
          { value: 'chromatic', label: 'Chromatic' },
        ]}
        value={settings.mode}
        onChange={onMode}
      />

      <View style={styles.main}>
        {show3D ? (
          <>
            <View style={[styles.stage, { width: stageWidth }]}>
              <Fallback3D onError={on3dFailed}>
                <Suspense
                  fallback={
                    <View style={styles.stageFallback}>
                      <LoadingMark label="Loading violin…" />
                    </View>
                  }
                >
                  <Violin3DView
                    guidance={guidance}
                    idleString={pinned?.id ?? null}
                    loudness={loudness}
                    color={fingering ? noteColor(Math.abs(fingering.cents)) : guideColor}
                    fineTuner={fineTuner}
                    posture={carnatic ? 'carnatic' : 'western'}
                    onUnavailable={on3dFailed}
                    paused={!focused}
                    fingering={fingering}
                  />
                </Suspense>
              </Fallback3D>
            </View>
            <View style={{ width: contentWidth }}>
              <CompactReadout
                name={display.name}
                octave={display.octave}
                cents={target ? target.cents : null}
                frequency={pitch.frequency}
                target={display.target}
                live={pitch.live}
                locked={locked}
                tolerance={settings.tolerance}
                swara={carnatic ? display.swara : null}
                script={settings.script}
              />
              {pitch.unpitched && !target ? <Text style={styles.unpitched}>{idleHint}</Text> : null}
            </View>
          </>
        ) : (
          <>
            <CentsGauge width={contentWidth} cents={centsEased} presence={presence} tolerance={settings.tolerance} />
            <View style={styles.readout}>
              <NoteReadout
                name={display.name}
                octave={display.octave}
                cents={target ? target.cents : null}
                frequency={pitch.frequency}
                target={display.target}
                live={pitch.live}
                locked={locked}
                tolerance={settings.tolerance}
                idleHint={idleHint}
                swara={carnatic ? display.swara : null}
                script={settings.script}
                isString={!!target?.stringId}
              />
            </View>
          </>
        )}
        {hint ? (
          <View style={[styles.hint, { width: contentWidth }]}>
            <Text style={styles.hintText}>{hint.text}</Text>
            {hint.action ? (
              <Pressable onPress={hint.action.run} hitSlop={6} accessibilityRole="button">
                <Text style={styles.hintAction}>{hint.action.label}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <View style={styles.strobeWrap}>
          <StrobeBand width={contentWidth} cents={centsLive} presence={presence} tolerance={settings.tolerance} active={focused} />
          <LevelMeter level={engine.level} threshold={minDb} width={contentWidth} />
        </View>

        {!listening ? <StartPanel status={status} error={mic.error} onStart={() => engine.start()} /> : null}
      </View>

      <View style={[styles.bottom, { width: contentWidth }]}>
        {stringsMode ? (
          <StringSelector
            strings={ctx.strings}
            selected={settings.selectedString}
            active={target?.stringId ?? null}
            activeLocked={locked}
            onSelect={onSelectString}
            script={carnatic ? settings.script : undefined}
          />
        ) : (
          <Text style={styles.chromaticHint}>Any note · equal temperament · A4 = {settings.a4} Hz</Text>
        )}
        <Pressable
          onPress={toggleTone}
          style={[styles.toneBtn, toneOn && styles.toneBtnOn]}
          accessibilityRole="button"
          accessibilityLabel={toneOn ? 'Stop reference tone' : `Play reference ${toneLabel}`}
        >
          <SpeakerIcon color={toneOn ? colors.bg : colors.accent} waves={toneOn} size={18} />
          <Text style={[styles.toneText, toneOn && styles.toneTextOn, fonts.numeric]} numberOfLines={1}>
            {toneOn ? `${toneLabel} · ${toneFrequency.toFixed(2)} Hz` : `Reference ${toneLabel}`}
          </Text>
        </Pressable>
      </View>

      <SettingsSheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} onOpenShruti={() => { setSettingsOpen(false); setShrutiOpen(true); }} />
      <ShrutiSheet visible={shrutiOpen} onClose={() => setShrutiOpen(false)} />
    </SafeAreaView>
  );
}

export function StartPanel({ status, error, onStart }: { status: string; error: string | null; onStart: () => void }) {
  let title = 'Tap to start tuning';
  let body = 'Naada listens through your microphone. Nothing is recorded unless you choose to record a take.';
  let action = 'Start';
  let onPress: () => void = onStart;
  if (status === 'starting') {
    title = 'Starting microphone…';
    body = '';
    action = '';
  } else if (status === 'denied') {
    title = 'Microphone access needed';
    body = 'Allow microphone access so Naada can hear your violin.';
    if (Platform.OS !== 'web') {
      action = 'Open settings';
      onPress = () => Linking.openSettings();
    } else {
      action = 'Try again';
    }
  } else if (status === 'error') {
    title = 'Microphone unavailable';
    body = error ?? 'Something went wrong while starting the microphone.';
    action = 'Try again';
  }
  return (
    <View style={styles.startPanel} pointerEvents="box-none">
      <Pressable
        onPress={action ? onPress : undefined}
        style={({ pressed }) => [styles.startCard, pressed && { transform: [{ scale: 0.98 }] }]}
        accessibilityRole="button"
      >
        <View style={styles.startMic}>
          <MicIcon color={colors.bg} size={26} strokeWidth={2} />
        </View>
        <Text style={styles.startTitle}>{title}</Text>
        {body ? <Text style={styles.startBody}>{body}</Text> : null}
        {action ? <Text style={styles.startAction}>{action}</Text> : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg, alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingBottom: 12,
    gap: 10,
  },
  brand: { color: colors.text, fontSize: 28, fontFamily: fonts.display, letterSpacing: 1.5 },
  subtitle: { color: colors.textDim, fontSize: 12.5, marginTop: 2 },
  headerActions: { flexDirection: 'row', gap: 10 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceHigh,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  iconBtnLive: { backgroundColor: colors.accent, borderColor: colors.accent },
  main: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', gap: 4 },
  stage: { flex: 1, maxHeight: 540, marginTop: 8, marginBottom: 6 },
  stageFallback: {
    flex: 1,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  readout: { marginTop: -6 },
  unpitched: { color: colors.textDim, fontSize: 13, textAlign: 'center', marginTop: 6 },
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(242,193,78,0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(242,193,78,0.4)',
  },
  hintText: { color: colors.near, fontSize: 12.5, lineHeight: 17, flex: 1 },
  hintAction: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  strobeWrap: { gap: 10, marginTop: 12, alignItems: 'center' },
  bottom: { alignItems: 'center', gap: 12, paddingBottom: 12 },
  chromaticHint: { color: colors.textDim, fontSize: 13, paddingVertical: 24 },
  toneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: colors.accentDeep,
    maxWidth: '100%',
  },
  toneBtnOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  toneText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  toneTextOn: { color: colors.bg },
  startPanel: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11,8,6,0.72)',
  },
  startCard: {
    width: 290,
    alignItems: 'center',
    gap: 10,
    paddingVertical: 26,
    paddingHorizontal: 22,
    borderRadius: 24,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  startMic: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  startTitle: { color: colors.text, fontSize: 18, fontWeight: '600', textAlign: 'center' },
  startBody: { color: colors.textDim, fontSize: 13.5, lineHeight: 19, textAlign: 'center' },
  startAction: { color: colors.accent, fontSize: 15, fontWeight: '700', marginTop: 4, letterSpacing: 0.4 },
});
