import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFastPitch, useMicStatus, type FastPitch } from '../audio/engine';
import { nearestLine, swaraLines, type Naming } from '../carnatic/grid';
import type { Intonation, SwaraScript } from '../carnatic/swaras';
import { centsBetween } from '../dsp/notes';
import { formatCents } from './NoteReadout';
import { PitchGraph } from './PitchGraph';
import { SwaraText } from './SwaraText';
import { colors, fonts } from './theme';
import { MicIcon } from './icons';

interface Props {
  width: number;
  height?: number;
  madhyaSa: number;
  naming: Naming;
  intonation: Intonation;
  script: SwaraScript;
  /** 40 ms detector every 12 ms (true) or the steady tuner pitch. */
  fast: boolean;
  /** False while the screen is hidden: stops drawing. */
  active: boolean;
}

/** Seconds of history on screen. */
const WINDOW = 6;
/** Cents shown top to bottom (a little more than an octave). */
const SPAN = 1500;
const FRAME_MS = 33;

interface View_ {
  now: number;
  center: number;
  times: Float64Array;
  cents: Float32Array;
}

const EMPTY: View_ = { now: 0, center: 600, times: new Float64Array(0), cents: new Float32Array(0) };

/**
 * Live pitch over the raga's swara lines, so gamakas (kampitam, jaru …)
 * can be seen: where a note starts, how wide it oscillates, where it lands.
 */
export function GamakaGraph({ width, height = 230, madhyaSa, naming, intonation, script, fast, active }: Props) {
  const { status, engine } = useMicStatus();
  const listening = status === 'listening';
  const running = active && listening;
  const data = useRef({ times: [] as number[], cents: [] as number[] });
  const sa = useRef(madhyaSa);
  const centerRef = useRef({ value: 600, target: 600 });
  const [view, setView] = useState<View_>(EMPTY);

  useEffect(() => {
    sa.current = madhyaSa;
    data.current = { times: [], cents: [] }; // old pitches are relative to the old Sa
  }, [madhyaSa]);

  const onFast = useCallback((p: FastPitch) => {
    const d = data.current;
    d.times.push(p.at / 1000);
    d.cents.push(p.frequency > 0 ? centsBetween(p.frequency, sa.current) : NaN);
  }, []);
  useFastPitch(onFast, running && fast);

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let lastDraw = 0;
    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop);
      if (ts - lastDraw < FRAME_MS) return;
      lastDraw = ts;
      const now = performance.now() / 1000;
      const d = data.current;
      if (!fast) {
        const pitch = engine.getSnapshot().pitch;
        d.times.push(now);
        d.cents.push(pitch.live && pitch.frequency > 0 ? centsBetween(pitch.frequency, sa.current) : NaN);
      }
      while (d.times.length && d.times[0] < now - WINDOW - 0.5) {
        d.times.shift();
        d.cents.shift();
      }
      // Follow the player between registers, without chasing every gamaka.
      const c = centerRef.current;
      for (let i = d.times.length - 1; i >= 0 && d.times[i] > now - 0.4; i--) {
        const v = d.cents[i];
        if (Number.isFinite(v)) {
          if (Math.abs(v - c.target) > SPAN * 0.3) c.target = Math.round(v / 100) * 100;
          break;
        }
      }
      c.value += (c.target - c.value) * 0.18;
      setView({ now, center: c.value, times: Float64Array.from(d.times), cents: Float32Array.from(d.cents) });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running, fast, engine]);

  const bucket = Math.round(view.center / 100);
  const lines = useMemo(
    () => swaraLines(naming, intonation, bucket * 100 - SPAN, bucket * 100 + SPAN),
    [naming, intonation, bucket],
  );

  // Newest clear pitch, for the readout.
  let current: number | null = null;
  for (let i = view.times.length - 1; i >= 0 && view.times[i] > view.now - 0.25; i--) {
    if (Number.isFinite(view.cents[i])) {
      current = view.cents[i];
      break;
    }
  }
  const near = current !== null ? nearestLine(current, naming, intonation, false) : null;
  const devColor = near ? (Math.abs(near.deviation) <= 10 ? colors.good : Math.abs(near.deviation) <= 25 ? colors.near : colors.off) : colors.textFaint;

  return (
    <View style={{ width, gap: 10 }}>
      <View style={styles.readout}>
        <View style={styles.swara}>
          {near ? (
            <SwaraText id={near.line.id} sthayi={near.line.sthayi} script={script} size={34} />
          ) : (
            <Text style={styles.dash}>–</Text>
          )}
        </View>
        <Text style={[styles.cents, fonts.numeric, { color: devColor }]}>
          {near ? formatCents(near.deviation) : '—'}
          <Text style={styles.unit}> ¢</Text>
        </Text>
        {near && !near.line.inRaga ? (
          <View style={styles.anya}>
            <Text style={styles.anyaText}>anya swara</Text>
          </View>
        ) : null}
        <Text style={[styles.hz, fonts.numeric]}>{current !== null ? `${(madhyaSa * Math.pow(2, current / 1200)).toFixed(1)} Hz` : ''}</Text>
      </View>
      <View>
        <PitchGraph
          width={width}
          height={height}
          times={view.times}
          cents={view.cents}
          t0={view.now - WINDOW}
          t1={view.now}
          center={view.center}
          span={SPAN}
          lines={lines}
          script={script}
          head
          maxGap={fast ? 0.06 : 0.12}
        />
        {!listening ? (
          <Pressable style={styles.overlay} onPress={() => engine.start()} accessibilityRole="button" accessibilityLabel="Start listening">
            <View style={styles.micBtn}>
              <MicIcon color={colors.bg} size={20} />
            </View>
            <Text style={styles.overlayText}>{status === 'starting' ? 'Starting microphone…' : 'Tap to listen'}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  readout: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58 },
  swara: { minWidth: 64, alignItems: 'center' },
  dash: { color: colors.textFaint, fontSize: 34, fontWeight: '200' },
  cents: { fontSize: 24, fontWeight: '300' },
  unit: { fontSize: 13, color: colors.textDim },
  anya: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1, borderColor: colors.off },
  anyaText: { color: colors.off, fontSize: 11, fontWeight: '700' },
  hz: { marginLeft: 'auto', color: colors.textDim, fontSize: 13 },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(11,8,6,0.7)',
  },
  micBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  overlayText: { color: colors.text, fontSize: 14, fontWeight: '600' },
});
