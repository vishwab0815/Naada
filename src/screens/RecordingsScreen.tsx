import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMicStatus, useSampleTap } from '../audio/engine';
import { recordingStore, type RecordingMeta } from '../audio/recordings';
import { MAX_TAKE_SECONDS, TakeRecorder } from '../audio/takes';
import { findExercise } from '../carnatic/exercises';
import { findRaga } from '../carnatic/ragas';
import { SENSITIVITY_DB, useSettings } from '../settings/SettingsContext';
import { useCarnatic } from '../settings/useCarnatic';
import { Card, Chip, Hint, PillButton } from '../ui/controls';
import { ChevronIcon, RecordIcon, StopIcon, TrashIcon } from '../ui/icons';
import { LevelMeter } from '../ui/LevelMeter';
import { clock, takeDate } from '../ui/format';
import { colors, fonts } from '../ui/theme';

/** Opt-in practice recordings, kept on this device only. */
export function RecordingsScreen() {
  const { settings, update } = useSettings();
  const { madhyaSa, raga } = useCarnatic();
  const { engine } = useMicStatus();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - 24, 560);
  const [takes, setTakes] = useState<RecordingMeta[]>([]);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<TakeRecorder | null>(null);

  const refresh = useCallback(() => {
    recordingStore
      .list()
      .then(setTakes)
      .catch(() => setTakes([]));
  }, []);
  useFocusEffect(refresh);

  const onAudio = useCallback((s: Float32Array, rate: number) => recorder.current?.push(s, rate), []);
  useSampleTap(onAudio, recording);

  const stop = async (keep: boolean) => {
    const r = recorder.current;
    recorder.current = null;
    setRecording(false);
    if (!r || !keep || r.seconds < 1) return;
    const audio = r.finish();
    const createdAt = Date.now();
    const meta: RecordingMeta = {
      id: `take-${createdAt.toString(36)}`,
      name: `${raga?.name ?? 'Practice'} · ${takeDate(createdAt)}`,
      createdAt,
      duration: audio.samples.length / audio.sampleRate,
      sampleRate: audio.sampleRate,
      madhyaSa,
      ragaId: settings.ragaId,
    };
    try {
      await recordingStore.save(meta, audio.samples);
      refresh();
    } catch (e) {
      setError(`Could not save the take: ${e instanceof Error ? e.message : e}`);
    }
  };

  const onTick = useEffectEvent(() => {
    const s = recorder.current?.seconds ?? 0;
    setElapsed(s);
    if (s >= MAX_TAKE_SECONDS) stop(true);
  });
  // Recording carries on while another tab is shown.
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => onTick(), 250);
    return () => clearInterval(t);
  }, [recording]);

  const start = async () => {
    setError(null);
    if (!engine.running) await engine.start();
    if (!engine.running) {
      setError('Allow the microphone to record.');
      return;
    }
    recorder.current = new TakeRecorder();
    setElapsed(0);
    setRecording(true);
  };

  const remove = async (id: string) => {
    if (pendingDelete !== id) {
      setPendingDelete(id);
      return;
    }
    setPendingDelete(null);
    await recordingStore.remove(id).catch(() => {});
    refresh();
  };

  const removeAll = async () => {
    if (!confirmAll) {
      setConfirmAll(true);
      return;
    }
    setConfirmAll(false);
    for (const t of takes) await recordingStore.remove(t.id).catch(() => {});
    refresh();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={[styles.content, { width: contentWidth }]} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>Takes</Text>
          <Text style={styles.subtitle}>Record your practice, then listen back with the pitch of every swara.</Text>
        </View>

        {!settings.recordingEnabled ? (
          <Card title="Recording is off">
            <Text style={styles.body}>
              Naada only listens unless you allow recording. If you do, takes are saved on {recordingStore.location} — never uploaded or shared. You can
              delete them at any time.
            </Text>
            <PillButton label="Allow recording" primary onPress={() => update({ recordingEnabled: true })} style={styles.allowBtn} />
          </Card>
        ) : (
          <Card title={recording ? 'Recording…' : 'New take'}>
            {recording ? (
              <>
                <View style={styles.recRow}>
                  <View style={styles.recDot} />
                  <Text style={[styles.elapsed, fonts.numeric]}>{clock(elapsed)}</Text>
                  <Text style={[styles.limit, fonts.numeric]}>/ {clock(MAX_TAKE_SECONDS)}</Text>
                </View>
                <LevelMeter level={engine.level} threshold={SENSITIVITY_DB[settings.sensitivity]} width={contentWidth - 32} />
                <View style={styles.actions}>
                  <PillButton label="Stop & save" icon={<StopIcon color={colors.bg} size={16} />} primary onPress={() => stop(true)} />
                  <PillButton label="Discard" onPress={() => stop(false)} />
                </View>
              </>
            ) : (
              <>
                <Hint>
                  Sa {madhyaSa.toFixed(1)} Hz{raga ? ` · ${raga.name}` : ''} — the review draws the swara lines for these. Up to {MAX_TAKE_SECONDS / 60}{' '}
                  minutes per take.
                </Hint>
                <PillButton label="Record" icon={<RecordIcon color={colors.bg} size={16} filled />} primary onPress={start} style={styles.allowBtn} />
              </>
            )}
            {error ? <Hint tone="warn">{error}</Hint> : null}
          </Card>
        )}

        {takes.length > 0 ? (
          <Card title={`Saved takes · ${takes.length}`}>
            {takes.map((t) => {
              const ex = t.exerciseId ? findExercise(t.exerciseId, settings.customExercises) : null;
              const rg = findRaga(t.ragaId);
              return (
                <View key={t.id} style={styles.takeRow}>
                  <Pressable
                    onPress={() => router.push(`/recording/${t.id}`)}
                    accessibilityRole="button"
                    accessibilityLabel={`Review ${t.name}`}
                    style={({ pressed }) => [styles.takeMain, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={styles.takeName} numberOfLines={1}>
                      {t.name}
                    </Text>
                    <Text style={[styles.takeMeta, fonts.numeric]} numberOfLines={1}>
                      {clock(t.duration)} · {takeDate(t.createdAt)}
                      {ex ? ` · ${ex.title}` : rg ? ` · ${rg.name}` : ''}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => remove(t.id)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={pendingDelete === t.id ? 'Confirm delete' : `Delete ${t.name}`}
                    style={styles.trash}
                  >
                    <TrashIcon color={pendingDelete === t.id ? colors.off : colors.textFaint} />
                    {pendingDelete === t.id ? <Text style={styles.confirm}>Delete?</Text> : null}
                  </Pressable>
                  <ChevronIcon color={colors.textFaint} size={16} />
                </View>
              );
            })}
          </Card>
        ) : settings.recordingEnabled ? (
          <Hint>No takes yet. Lessons can record too: turn on “Record this take” in a lesson.</Hint>
        ) : null}

        {settings.recordingEnabled ? (
          <View style={styles.footer}>
            <Hint>Saved on {recordingStore.location}. Nothing is uploaded.</Hint>
            <View style={styles.actions}>
              <Chip label="Turn recording off" onPress={() => update({ recordingEnabled: false, lessonRecord: false })} />
              {takes.length > 0 ? <Chip label={confirmAll ? 'Tap again to delete all' : 'Delete all takes'} onPress={removeAll} /> : null}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { alignSelf: 'center', gap: 14, paddingBottom: 28 },
  header: { paddingTop: 8, paddingBottom: 2, paddingHorizontal: 4 },
  title: { color: colors.text, fontSize: 28, fontFamily: fonts.display, letterSpacing: 1 },
  subtitle: { color: colors.textDim, fontSize: 12.5, marginTop: 2 },
  body: { color: colors.textDim, fontSize: 14, lineHeight: 20 },
  allowBtn: { alignSelf: 'flex-start' },
  recRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  recDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.off, alignSelf: 'center' },
  elapsed: { color: colors.text, fontSize: 34, fontWeight: '200' },
  limit: { color: colors.textFaint, fontSize: 14 },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  takeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  takeMain: { flex: 1, gap: 2 },
  takeName: { color: colors.text, fontSize: 15 },
  takeMeta: { color: colors.textFaint, fontSize: 12 },
  trash: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 4 },
  confirm: { color: colors.off, fontSize: 12.5, fontWeight: '700' },
  footer: { gap: 10, paddingHorizontal: 4 },
});
