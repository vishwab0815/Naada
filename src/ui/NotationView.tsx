import { memo, useEffect, useMemo, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import type { Timeline } from '../carnatic/exercises';
import type { Verdict } from '../carnatic/scoring';
import type { SwaraScript } from '../carnatic/swaras';
import { SwaraText } from './SwaraText';
import { colors } from './theme';

export const VERDICT_COLOR: Record<Verdict, string> = {
  good: colors.good,
  flat: colors.near,
  sharp: colors.near,
  late: colors.near,
  wrong: colors.off,
  octave: colors.off,
  missing: colors.textFaint,
};

interface Props {
  timeline: Timeline;
  script: SwaraScript;
  /** Note being played (index into timeline.notes), or −1. */
  current: number;
  /** After a run: the verdict of each note. */
  verdicts?: Verdict[] | null;
  maxHeight?: number;
}

interface Cell {
  slot: number;
  /** Index of the note sounding in this slot, −1 for padding after the end. */
  note: number;
  /** First slot of its note (shows the swara; later slots are karvai). */
  start: boolean;
}

/**
 * The exercise as a teacher writes it: one line per avartana, beats grouped,
 * "|" between angas and "||" at the end of the line.
 */
export const NotationView = memo(function NotationView({ timeline, script, current, verdicts, maxHeight = 320 }: Props) {
  const scroll = useRef<ScrollViewInstance>(null);
  const rowY = useRef<number[]>([]);

  const rows = useMemo(() => {
    const perBeat = Math.max(1, Math.round(timeline.beatSeconds / timeline.slotSeconds));
    const beatsPerAvartana = timeline.tala.beats.length;
    const total = timeline.beats * perBeat;
    const noteOf = new Array<number>(total).fill(-1);
    const isStart = new Array<boolean>(total).fill(false);
    timeline.notes.forEach((n, i) => {
      for (let k = 0; k < n.length && n.slot + k < total; k++) noteOf[n.slot + k] = i;
      isStart[n.slot] = true;
    });
    const out: { beats: { anga: boolean; cells: Cell[] }[] }[] = [];
    for (let a = 0; a * beatsPerAvartana < timeline.beats; a++) {
      const beats = [];
      for (let b = 0; b < beatsPerAvartana; b++) {
        const cells: Cell[] = [];
        for (let k = 0; k < perBeat; k++) {
          const slot = (a * beatsPerAvartana + b) * perBeat + k;
          cells.push({ slot, note: noteOf[slot] ?? -1, start: isStart[slot] ?? false });
        }
        beats.push({ anga: timeline.tala.beats[b].angaStart && b > 0, cells });
      }
      out.push({ beats });
    }
    return out;
  }, [timeline]);

  // Keep the line being played in view.
  const currentRow = useMemo(() => {
    if (current < 0) return -1;
    const slot = timeline.notes[current]?.slot ?? 0;
    const perBeat = Math.max(1, Math.round(timeline.beatSeconds / timeline.slotSeconds));
    return Math.floor(slot / (timeline.tala.beats.length * perBeat));
  }, [current, timeline]);
  useEffect(() => {
    if (currentRow < 0) return;
    const y = rowY.current[currentRow];
    if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - 40), animated: true });
  }, [currentRow]);

  return (
    <ScrollView ref={scroll} style={{ maxHeight }} nestedScrollEnabled showsVerticalScrollIndicator={false}>
      {rows.map((row, r) => (
        <View
          key={r}
          style={[styles.row, r === currentRow && styles.rowOn]}
          onLayout={(e) => {
            rowY.current[r] = e.nativeEvent.layout.y;
          }}
        >
          {row.beats.map((beat, b) => (
            <View key={b} style={styles.beat}>
              {beat.anga ? <Text style={styles.bar}>|</Text> : null}
              {beat.cells.map((c) => {
                const note = c.note >= 0 ? timeline.notes[c.note] : null;
                const playing = c.note === current && current >= 0;
                const verdict = verdicts && c.note >= 0 ? verdicts[c.note] : null;
                const fg = playing ? colors.bg : verdict ? VERDICT_COLOR[verdict] : note ? colors.text : colors.textFaint;
                return (
                  <View key={c.slot} style={[styles.cell, playing && styles.cellOn]}>
                    {note && c.start ? (
                      <SwaraText id={note.swara} sthayi={note.sthayi} script={script} size={17} short hideVariant color={fg} />
                    ) : (
                      <Text style={[styles.karvai, { color: fg }]}>{note ? ',' : '·'}</Text>
                    )}
                  </View>
                );
              })}
            </View>
          ))}
          <Text style={styles.bar}>||</Text>
        </View>
      ))}
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingVertical: 4, paddingHorizontal: 4, borderRadius: 10, rowGap: 2 },
  rowOn: { backgroundColor: colors.surfaceHigh },
  beat: { flexDirection: 'row', alignItems: 'center' },
  cell: { minWidth: 27, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8, paddingHorizontal: 1 },
  cellOn: { backgroundColor: colors.accent },
  karvai: { fontSize: 17, fontWeight: '600' },
  bar: { color: colors.textFaint, fontSize: 18, marginHorizontal: 3 },
});
