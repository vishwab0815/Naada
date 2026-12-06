import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { recordingStore, type RecordingMeta } from '../audio/recordings';
import { TakePlayer } from '../audio/takePlayer';
import { analyseTake } from '../audio/takes';
import { findExercise } from '../carnatic/exercises';
import { swaraLines } from '../carnatic/grid';
import { findRaga, swaraNaming } from '../carnatic/ragas';
import { takeStats, type TakeStats } from '../carnatic/takeStats';
import { centsBetween } from '../dsp/notes';
import { useSettings } from '../settings/SettingsContext';
import { Card, Chip, Hint, PillButton } from '../ui/controls';
import { ChevronIcon, PauseIcon, PlayIcon, TrashIcon } from '../ui/icons';
import { PitchGraph } from '../ui/PitchGraph';
import { SwaraText } from '../ui/SwaraText';
import { clock, takeDate } from '../ui/format';
import { colors, fonts } from '../ui/theme';

interface Loaded {
  meta: RecordingMeta;
  samples: Float32Array;
  times: Float32Array;
  cents: Float32Array;
  overview: { times: Float32Array; cents: Float32Array };
  stats: TakeStats;
}

type State =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'error'; message: string }
  | { kind: 'analysing'; progress: number; meta: RecordingMeta }
  | ({ kind: 'ready' } & Loaded);

/** Seconds shown in the detail graph. */
const DETAIL = 8;
const SPAN = 1500;
const RANGE = 40;

/** One point per bin (the median), so a long take draws quickly. */
function downsample(times: Float32Array, cents: Float32Array, duration: number, bins: number) {
  const outT = new Float32Array(bins);
  const outC = new Float32Array(bins).fill(NaN);
  const step = duration / bins;
  let i = 0;
  for (let b = 0; b < bins; b++) {
    const end = (b + 1) * step;
    const vals: number[] = [];
    let total = 0;
    for (; i < times.length && times[i] < end; i++) {
      total++;
      if (Number.isFinite(cents[i])) vals.push(cents[i]);
    }
    outT[b] = (b + 0.5) * step;
    if (vals.length > 0 && vals.length >= total * 0.4) {
      vals.sort((x, y) => x - y);
      outC[b] = vals[vals.length >> 1];
    }
  }
  return { times: outT, cents: outC };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a - b);
  return v[v.length >> 1];
}

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/recordings');
}

/** Listen back to a take with its pitch drawn over the swara lines. */
export function RecordingReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings } = useSettings();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - 24, 560);
  const inner = contentWidth - 32;
  const intonation = settings.temperament;
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [player] = useState(() => new TakePlayer());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const drag = useRef({ x: 0, cursor: 0 });

  // Load and analyse the take.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const take = await recordingStore.load(String(id));
      if (cancelled) return;
      if (!take) {
        setState({ kind: 'missing' });
        return;
      }
      const { meta, samples } = take;
      setState({ kind: 'analysing', progress: 0, meta });
      const track = await analyseTake(
        samples,
        meta.sampleRate,
        (f) => {
          if (!cancelled) setState({ kind: 'analysing', progress: f, meta });
        },
        () => cancelled,
      );
      if (cancelled || !track) return;
      const cents = Float32Array.from(track.freqs, (f) => (f > 0 ? centsBetween(f, meta.madhyaSa) : NaN));
      const naming = swaraNaming(findRaga(meta.ragaId));
      setState({
        kind: 'ready',
        meta,
        samples,
        times: track.times,
        cents,
        overview: downsample(track.times, cents, meta.duration, 360),
        stats: takeStats(track.times, cents, naming, intonation),
      });
    })().catch((e) => {
      if (!cancelled) setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    });
    return () => {
      cancelled = true;
    };
  }, [id, intonation]);

  // Playback follows the audio clock.
  const onFrame = useEffectEvent(() => setCursor(player.position));
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const loop = () => {
      onFrame();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  useEffect(() => {
    player.setOnEnded(() => {
      setPlaying(false);
      setCursor(player.position);
    });
    return () => {
      player.setOnEnded(null);
      player.stop();
    };
  }, [player]);

  const ready = state.kind === 'ready' ? state : null;
  const meta = state.kind === 'ready' || state.kind === 'analysing' ? state.meta : null;
  const duration = meta?.duration ?? 0;
  const raga = findRaga(meta?.ragaId);
  const naming = useMemo(() => swaraNaming(raga), [raga]);
  const exercise = meta?.exerciseId ? findExercise(meta.exerciseId, settings.customExercises) : null;

  const t0 = Math.max(0, Math.min(cursor - DETAIL / 2, duration - DETAIL));
  const t1 = t0 + DETAIL;
  const bucket = Math.floor(t0);
  const center = useMemo(() => {
    if (!ready) return 600;
    const vals: number[] = [];
    for (let i = 0; i < ready.times.length; i++) {
      const t = ready.times[i];
      if (t < bucket - 1) continue;
      if (t > bucket + DETAIL + 1) break;
      if (Number.isFinite(ready.cents[i])) vals.push(ready.cents[i]);
    }
    const m = median(vals);
    return m === null ? 600 : Math.round(m / 100) * 100;
  }, [ready, bucket]);
  const lines = useMemo(() => swaraLines(naming, intonation, center - SPAN, center + SPAN), [naming, intonation, center]);
  const overviewCenter = useMemo(() => {
    if (!ready) return 600;
    const vals = Array.from(ready.overview.cents).filter(Number.isFinite);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    return vals.length ? (lo + hi) / 2 : 600;
  }, [ready]);
  const overviewSpan = useMemo(() => {
    if (!ready) return SPAN;
    const vals = Array.from(ready.overview.cents).filter(Number.isFinite);
    return vals.length ? Math.max(600, Math.max(...vals) - Math.min(...vals) + 200) : SPAN;
  }, [ready]);

  const seekTo = (t: number) => {
    const next = Math.max(0, Math.min(duration, t));
    setCursor(next);
    if (playing && ready) player.play(ready.samples, ready.meta.sampleRate, next).catch(() => setPlaying(false));
  };

  const toggle = async () => {
    if (!ready) return;
    if (playing) {
      setCursor(player.stop());
      setPlaying(false);
      return;
    }
    try {
      await player.play(ready.samples, ready.meta.sampleRate, cursor >= duration - 0.05 ? 0 : cursor);
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  };

  // Overview strip: tap or drag to jump.
  const overviewSeek = (e: GestureResponderEvent) => seekTo((e.nativeEvent.locationX / inner) * duration);
  // Detail graph: drag sideways to scrub.
  const detailGrant = (e: GestureResponderEvent) => {
    drag.current = { x: e.nativeEvent.pageX, cursor };
    if (playing) {
      setCursor(player.stop());
      setPlaying(false);
    }
  };
  const detailMove = (e: GestureResponderEvent) => {
    const dx = e.nativeEvent.pageX - drag.current.x;
    setCursor(Math.max(0, Math.min(duration, drag.current.cursor - (dx / Math.max(1, inner - 38)) * DETAIL)));
  };

  const remove = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    player.stop();
    await recordingStore.remove(String(id)).catch(() => {});
    goBack();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={[styles.content, { width: contentWidth }]} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Pressable onPress={goBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
            <ChevronIcon direction="left" color={colors.text} size={22} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>
              {meta?.name ?? 'Take'}
            </Text>
            {meta ? (
              <Text style={[styles.sub, fonts.numeric]} numberOfLines={1}>
                {clock(meta.duration)} · {takeDate(meta.createdAt)}
                {exercise ? ` · ${exercise.title}` : ''}
                {raga ? ` · ${raga.name}` : ''}
              </Text>
            ) : null}
          </View>
          {meta ? (
            <Pressable onPress={remove} hitSlop={8} accessibilityRole="button" accessibilityLabel={confirmDelete ? 'Confirm delete' : 'Delete take'} style={styles.delete}>
              <TrashIcon color={confirmDelete ? colors.off : colors.textDim} />
              {confirmDelete ? <Text style={styles.deleteText}>Tap again</Text> : null}
            </Pressable>
          ) : null}
        </View>

        {state.kind === 'loading' ? <Hint>Opening the take…</Hint> : null}
        {state.kind === 'missing' ? <Hint tone="warn">This take is no longer on the device.</Hint> : null}
        {state.kind === 'error' ? <Hint tone="warn">Could not open the take: {state.message}</Hint> : null}
        {state.kind === 'analysing' ? (
          <Card>
            <Text style={styles.body}>Finding the pitch of every moment… {Math.round(state.progress * 100)}%</Text>
            <View style={styles.progress}>
              <View style={[styles.progressFill, { width: `${Math.round(state.progress * 100)}%` as const }]} />
            </View>
          </Card>
        ) : null}

        {ready ? (
          <>
            <Card>
              <View
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderTerminationRequest={() => false}
                onResponderGrant={detailGrant}
                onResponderMove={detailMove}
                accessibilityLabel="Pitch graph, drag sideways to move through the take"
              >
                <PitchGraph
                  width={inner}
                  height={240}
                  times={ready.times}
                  cents={ready.cents}
                  t0={t0}
                  t1={t1}
                  center={center}
                  span={SPAN}
                  lines={lines}
                  script={settings.script}
                  playhead={cursor}
                  gridSeconds={1}
                  maxGap={0.06}
                />
              </View>
              <View
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderTerminationRequest={() => false}
                onResponderGrant={overviewSeek}
                onResponderMove={overviewSeek}
                accessibilityLabel="Whole take, tap to jump"
              >
                <PitchGraph
                  width={inner}
                  height={56}
                  times={ready.overview.times}
                  cents={ready.overview.cents}
                  t0={0}
                  t1={Math.max(duration, 0.1)}
                  center={overviewCenter}
                  span={overviewSpan}
                  lines={[]}
                  script={settings.script}
                  playhead={cursor}
                  labelWidth={0}
                  window={[t0, t1]}
                  strokeWidth={1.4}
                  maxGap={duration / 120}
                />
              </View>
              <View style={styles.transport}>
                <Chip label="−5 s" onPress={() => seekTo(cursor - 5)} />
                <PillButton
                  label={playing ? 'Pause' : 'Play'}
                  icon={playing ? <PauseIcon color={colors.bg} size={16} /> : <PlayIcon color={colors.bg} size={16} />}
                  primary
                  onPress={toggle}
                  style={styles.playBtn}
                />
                <Chip label="+5 s" onPress={() => seekTo(cursor + 5)} />
              </View>
              <Text style={[styles.time, fonts.numeric]}>
                {clock(cursor)} / {clock(duration)}
              </Text>
            </Card>

            <Card title="Held notes">
              {ready.stats.held < 1 ? (
                <Hint>No steady notes long enough to judge in this take.</Hint>
              ) : (
                <>
                  <Text style={styles.body}>
                    <Text style={[styles.big, fonts.numeric]}>{Math.round(ready.stats.inTune * 100)}%</Text> of {Math.round(ready.stats.held)} s of held notes
                    within ±15¢ of the swara
                    {ready.stats.anya > 0.5 && raga ? ` · ${Math.round(ready.stats.anya)} s outside ${raga.name}` : ''}.
                  </Text>
                  <View style={styles.axis}>
                    <Text style={styles.axisText}>flat</Text>
                    <Text style={styles.axisText}>±{RANGE}¢</Text>
                    <Text style={styles.axisText}>sharp</Text>
                  </View>
                  {ready.stats.perSwara.map((p) => {
                    const frac = Math.max(-1, Math.min(1, p.meanDeviation / RANGE));
                    const c = Math.abs(p.meanDeviation) <= 10 ? colors.good : Math.abs(p.meanDeviation) <= 25 ? colors.near : colors.off;
                    return (
                      <View key={`${p.id}${p.sthayi}`} style={styles.swaraRow}>
                        <View style={styles.swaraCell}>
                          <SwaraText id={p.id} sthayi={p.sthayi} script={settings.script} size={15} color={p.inRaga ? colors.text : colors.off} />
                        </View>
                        <View style={styles.track}>
                          <View style={styles.trackMid} />
                          <View style={[styles.dot, { left: `${50 + frac * 50}%` as const, backgroundColor: c }]} />
                        </View>
                        <Text style={[styles.devText, fonts.numeric, { color: c }]}>
                          {p.meanDeviation > 0 ? '+' : ''}
                          {Math.round(p.meanDeviation)}¢
                        </Text>
                        <Text style={[styles.ratio, fonts.numeric]}>{p.time.toFixed(1)} s</Text>
                      </View>
                    );
                  })}
                  <Hint>Gamakas and quick passing notes are left out: only notes held steady for a moment are judged.</Hint>
                </>
              )}
            </Card>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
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
  title: { color: colors.text, fontSize: 20, fontFamily: fonts.display },
  sub: { color: colors.textDim, fontSize: 12, marginTop: 1 },
  delete: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 6 },
  deleteText: { color: colors.off, fontSize: 13, fontWeight: '700' },
  body: { color: colors.textDim, fontSize: 14, lineHeight: 20 },
  big: { color: colors.text, fontSize: 22, fontWeight: '300' },
  progress: { height: 6, borderRadius: 3, backgroundColor: colors.surfaceHigh, overflow: 'hidden' },
  progressFill: { height: 6, backgroundColor: colors.accent },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 },
  playBtn: { minWidth: 120 },
  time: { color: colors.textDim, fontSize: 13, textAlign: 'center' },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginLeft: 52, marginRight: 96 },
  axisText: { color: colors.textFaint, fontSize: 10.5 },
  swaraRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  swaraCell: { width: 42, alignItems: 'center' },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.surfaceHigh },
  trackMid: { position: 'absolute', left: '50%', top: -4, width: 1, height: 14, backgroundColor: colors.line },
  dot: { position: 'absolute', top: -4, width: 14, height: 14, borderRadius: 7, marginLeft: -7 },
  devText: { width: 48, textAlign: 'right', fontSize: 13, fontWeight: '600' },
  ratio: { width: 46, textAlign: 'right', color: colors.textFaint, fontSize: 12 },
});
