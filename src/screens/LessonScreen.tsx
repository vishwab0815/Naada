import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFastPitch, useMicStatus, useSampleTap, type FastPitch } from '../audio/engine';
import { tala, tambura } from '../audio/players';
import { recordingStore } from '../audio/recordings';
import { TakeRecorder } from '../audio/takes';
import { buildTimeline, findExercise, type Timeline } from '../carnatic/exercises';
import { LAYOUT_NAME } from '../carnatic/layouts';
import { findRaga } from '../carnatic/ragas';
import { scoreExercise, type ExerciseReport, type PitchSample } from '../carnatic/scoring';
import { KALAM_SUBDIVISIONS, type Kalam } from '../carnatic/talas';
import { centsBetween, nearestNote } from '../dsp/notes';
import { useSettings } from '../settings/SettingsContext';
import { useCarnatic } from '../settings/useCarnatic';
import { Card, Chip, Hint, PillButton, Stepper } from '../ui/controls';
import { ChevronIcon, PlayIcon, StopIcon } from '../ui/icons';
import { LessonReport } from '../ui/LessonReport';
import { formatCents } from '../ui/NoteReadout';
import { NotationView } from '../ui/NotationView';
import { Segmented } from '../ui/Segmented';
import { SwaraText } from '../ui/SwaraText';
import { colors, fonts } from '../ui/theme';

type Phase = 'ready' | 'countin' | 'playing' | 'done';

interface Run {
  /** performance.now() of beat 1. */
  startedAt: number;
  madhyaSa: number;
  timeline: Timeline;
  recorder: TakeRecorder | null;
  bpm: number;
}

/** Index of the note sounding at time t, or −1. */
function noteAt(timeline: Timeline, t: number): number {
  const notes = timeline.notes;
  let lo = 0;
  let hi = notes.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (t < notes[mid].start) hi = mid - 1;
    else if (t >= notes[mid].end) lo = mid + 1;
    else return mid;
  }
  return -1;
}

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/lessons');
}

export function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings, update } = useSettings();
  const exercise = useMemo(() => findExercise(String(id), settings.customExercises), [id, settings.customExercises]);
  const { madhyaSa, intonation, plan } = useCarnatic();
  const { engine } = useMicStatus();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - 24, 560);
  const bpm = settings.lessonBpm;
  const kalam = settings.lessonKalam;
  const built = useMemo(() => (exercise ? buildTimeline(exercise, bpm, kalam, intonation) : null), [exercise, bpm, kalam, intonation]);
  const timeline = built?.timeline ?? null;
  const raga = findRaga(exercise?.ragaId);
  const canRecord = settings.recordingEnabled && settings.lessonRecord;

  const [phase, setPhase] = useState<Phase>('ready');
  const [current, setCurrent] = useState(-1);
  const [countdown, setCountdown] = useState(0);
  const [live, setLive] = useState<number | null>(null);
  const [report, setReport] = useState<ExerciseReport | null>(null);
  const [takeId, setTakeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const samples = useRef<PitchSample[]>([]);
  const run = useRef<Run | null>(null);
  const running = phase === 'countin' || phase === 'playing';

  // ── Pitch (and, if chosen, audio) while the exercise runs.
  const onFast = useCallback((p: FastPitch) => {
    const r = run.current;
    if (!r) return;
    const t = (p.at - r.startedAt) / 1000;
    if (t < -0.3 || t > r.timeline.duration + 0.5) return;
    samples.current.push({ t, cents: p.frequency > 0 ? centsBetween(p.frequency, r.madhyaSa) : null });
  }, []);
  useFastPitch(onFast, running);
  const onAudio = useCallback((s: Float32Array, rate: number) => run.current?.recorder?.push(s, rate), []);
  useSampleTap(onAudio, running && canRecord);

  // Leaving the screen stops whatever the lesson started.
  useEffect(
    () => () => {
      if (tala.owner === 'lesson') tala.stop();
      if (tambura.owner === 'lesson') tambura.stop();
    },
    [],
  );

  const stopSounds = () => {
    if (tala.owner === 'lesson') tala.stop();
    if (tambura.owner === 'lesson') tambura.stop();
  };

  const finish = (r: Run) => {
    run.current = null;
    stopSounds();
    const result = scoreExercise(r.timeline.notes, samples.current);
    setReport(result);
    setPhase('done');
    setCurrent(-1);
    setLive(null);
    if (exercise) {
      const prev = settings.lessonScores[exercise.id];
      update({
        lessonScores: {
          ...settings.lessonScores,
          [exercise.id]: { best: Math.max(prev?.best ?? 0, result.score), last: result.score, at: Date.now() },
        },
      });
    }
    if (r.recorder && r.recorder.seconds > 1 && exercise) {
      const audio = r.recorder.finish();
      const meta = {
        id: `take-${Date.now().toString(36)}`,
        name: `${exercise.title} · ${r.bpm} bpm`,
        createdAt: Date.now(),
        duration: audio.samples.length / audio.sampleRate,
        sampleRate: audio.sampleRate,
        madhyaSa: r.madhyaSa,
        ragaId: exercise.ragaId,
        exerciseId: exercise.id,
      };
      recordingStore
        .save(meta, audio.samples)
        .then(() => setTakeId(meta.id))
        .catch((e) => setError(`Could not save the take: ${e instanceof Error ? e.message : e}`));
    }
  };

  const onFrame = useEffectEvent(() => {
    const r = run.current;
    if (!r) return;
    const t = (performance.now() - r.startedAt) / 1000;
    if (t < 0) {
      setCountdown(Math.ceil(-t / r.timeline.beatSeconds - 1e-6));
      return;
    }
    if (phase === 'countin') setPhase('playing');
    if (t >= r.timeline.duration + 0.3) {
      finish(r);
      return;
    }
    const idx = noteAt(r.timeline, t);
    setCurrent(idx);
    const last = samples.current[samples.current.length - 1];
    if (idx >= 0 && last && last.cents !== null && t - last.t < 0.25) {
      setLive(Math.round((last.cents - r.timeline.notes[idx].cents) / 2) * 2);
    } else {
      setLive(null);
    }
  });

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const loop = () => {
      onFrame();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  const start = async () => {
    if (!timeline || !exercise) return;
    setError(null);
    if (!engine.running) await engine.start();
    if (!engine.running) {
      setError('Naada needs the microphone to check your playing.');
      return;
    }
    samples.current = [];
    setReport(null);
    setTakeId(null);
    setLive(null);
    setCurrent(-1);
    try {
      if (settings.lessonDrone && !tambura.playing) {
        await tambura.start({ sa: madhyaSa, first: settings.droneFirst, cycle: settings.droneCycle, volume: settings.droneVolume }, 'lesson');
      }
      const countIn = Math.min(4, timeline.tala.beats.length);
      setCountdown(countIn);
      const startedAt = await tala.start(
        { beats: timeline.tala.beats, bpm, subdivisions: KALAM_SUBDIVISIONS[kalam], volume: settings.talaVolume, countIn },
        'lesson',
      );
      run.current = { startedAt, madhyaSa, timeline, recorder: canRecord ? new TakeRecorder() : null, bpm };
      setPhase('countin');
    } catch (e) {
      stopSounds();
      setError(e instanceof Error ? e.message : 'Could not start the audio output');
    }
  };

  const abort = () => {
    run.current = null;
    stopSounds();
    setPhase('ready');
    setCurrent(-1);
    setLive(null);
  };

  if (!exercise) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={[styles.content, { width: contentWidth }]}>
          <Header title="Lesson" sub="" />
          <Hint>This exercise no longer exists.</Hint>
        </View>
      </SafeAreaView>
    );
  }

  const target = current >= 0 && timeline ? timeline.notes[current] : null;
  const liveColor = live === null ? colors.textFaint : Math.abs(live) <= 15 ? colors.good : Math.abs(live) <= 40 ? colors.near : colors.off;
  const sa = nearestNote(madhyaSa, settings.a4);
  const best = settings.lessonScores[exercise.id]?.best ?? null;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={[styles.content, { width: contentWidth }]} showsVerticalScrollIndicator={false}>
        <Header title={exercise.title} sub={`${timeline?.tala.name ?? ''} · ${raga?.name ?? ''}`} />

        {running ? (
          <View style={styles.stage}>
            {phase === 'countin' ? (
              <>
                <Text style={[styles.countdown, fonts.numeric]}>{countdown || ''}</Text>
                <Text style={styles.stageHint}>Get ready — start on beat 1</Text>
              </>
            ) : (
              <>
                <View style={styles.targetRow}>
                  {target ? <SwaraText id={target.swara} sthayi={target.sthayi} script={settings.script} size={48} /> : <Text style={styles.countdown}>·</Text>}
                  <Text style={[styles.live, fonts.numeric, { color: liveColor }]}>{live === null ? '—' : `${formatCents(live)}¢`}</Text>
                </View>
                <Text style={styles.stageHint}>{live === null ? 'Play the highlighted swara' : Math.abs(live) <= 15 ? 'In tune' : live < 0 ? 'Flat — a little higher' : 'Sharp — a little lower'}</Text>
              </>
            )}
          </View>
        ) : null}

        {built?.error ? <Hint tone="warn">{built.error}</Hint> : null}
        {timeline ? (
          <Card>
            <NotationView timeline={timeline} script={settings.script} current={current} verdicts={phase === 'done' && report ? report.scores.map((s) => s.verdict) : null} />
          </Card>
        ) : null}

        {running ? (
          <PillButton label="Stop" icon={<StopIcon color={colors.accent} size={16} />} onPress={abort} style={styles.mainBtn} />
        ) : (
          <>
            {phase === 'done' && report ? (
              <Card title="How it went">
                <LessonReport report={report} best={best} script={settings.script} />
                {takeId ? (
                  <Pressable onPress={() => router.push(`/recording/${takeId}`)} accessibilityRole="button" style={styles.takeLink}>
                    <Text style={styles.takeLinkText}>Take saved · listen and review ›</Text>
                  </Pressable>
                ) : null}
              </Card>
            ) : null}

            <Card title="Settings">
              <View style={styles.steppers}>
                <Stepper
                  label="Tempo"
                  value={`${bpm} bpm`}
                  onMinus={() => update({ lessonBpm: Math.max(30, bpm - 2) })}
                  onPlus={() => update({ lessonBpm: Math.min(200, bpm + 2) })}
                  onLongMinus={() => update({ lessonBpm: Math.max(30, bpm - 10) })}
                  onLongPlus={() => update({ lessonBpm: Math.min(200, bpm + 10) })}
                  minusDisabled={bpm <= 30}
                  plusDisabled={bpm >= 200}
                />
              </View>
              <Segmented<Kalam>
                size="sm"
                options={[
                  { value: 1, label: '1st kalam' },
                  { value: 2, label: '2nd' },
                  { value: 3, label: '3rd' },
                ]}
                value={kalam}
                onChange={(k) => update({ lessonKalam: k })}
              />
              <View style={styles.chips}>
                <Chip label="Tambura" on={settings.lessonDrone} onPress={() => update({ lessonDrone: !settings.lessonDrone })} />
                {settings.recordingEnabled ? (
                  <Chip label="Record this take" on={settings.lessonRecord} onPress={() => update({ lessonRecord: !settings.lessonRecord })} />
                ) : null}
              </View>
              <Hint>
                Sa = {sa.name}
                {sa.octave} ({madhyaSa.toFixed(1)} Hz) · {LAYOUT_NAME[plan.layout]}. Headphones give the cleanest scoring: the microphone then hears only your violin.
              </Hint>
              {!settings.recordingEnabled ? <Hint>To keep recordings of lessons, allow recording on the Takes tab.</Hint> : null}
            </Card>

            {error ? <Hint tone="warn">{error}</Hint> : null}
            <PillButton
              label={phase === 'done' ? 'Again' : 'Start'}
              icon={<PlayIcon color={colors.bg} size={16} />}
              primary
              onPress={start}
              disabled={!timeline}
              style={styles.mainBtn}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Header({ title, sub }: { title: string; sub: string }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={goBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
        <ChevronIcon direction="left" color={colors.text} size={22} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { alignSelf: 'center', gap: 14, paddingBottom: 28 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 6 },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceHigh,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  title: { color: colors.text, fontSize: 22, fontFamily: fonts.display },
  sub: { color: colors.textDim, fontSize: 12.5, marginTop: 1 },
  stage: { alignItems: 'center', justifyContent: 'center', minHeight: 130, gap: 6 },
  countdown: { color: colors.accent, fontSize: 64, fontWeight: '200' },
  stageHint: { color: colors.textDim, fontSize: 13.5 },
  targetRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  live: { fontSize: 30, fontWeight: '300', minWidth: 90 },
  steppers: { flexDirection: 'row', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mainBtn: { alignSelf: 'center', minWidth: 160 },
  takeLink: { paddingVertical: 6 },
  takeLinkText: { color: colors.accent, fontSize: 14, fontWeight: '700' },
});
