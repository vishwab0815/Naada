import { StyleSheet, Text, View } from 'react-native';
import type { ExerciseReport, Verdict } from '../carnatic/scoring';
import type { SwaraScript } from '../carnatic/swaras';
import { VERDICT_COLOR } from './NotationView';
import { SwaraText } from './SwaraText';
import { colors, fonts } from './theme';

const VERDICT_LABEL: { key: Verdict; label: string }[] = [
  { key: 'good', label: 'in tune' },
  { key: 'flat', label: 'flat' },
  { key: 'sharp', label: 'sharp' },
  { key: 'late', label: 'late' },
  { key: 'wrong', label: 'wrong swara' },
  { key: 'octave', label: 'wrong octave' },
  { key: 'missing', label: 'not heard' },
];

const RANGE = 40; // cents either side on the deviation bars

/** Score, verdict counts, how each swara sat on average, and one tip. */
export function LessonReport({ report, best, script }: { report: ExerciseReport; best: number | null; script: SwaraScript }) {
  const color = report.score >= 85 ? colors.good : report.score >= 60 ? colors.near : colors.off;
  return (
    <View style={styles.wrap}>
      <View style={styles.scoreRow}>
        <Text style={[styles.score, fonts.numeric, { color }]}>{report.score}%</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.scoreLabel}>{report.score >= 85 ? 'Beautiful.' : report.score >= 60 ? 'Getting there.' : 'Keep at it — try it slower.'}</Text>
          {best !== null ? <Text style={[styles.best, fonts.numeric]}>Best {best}%</Text> : null}
        </View>
      </View>

      <View style={styles.counts}>
        {VERDICT_LABEL.filter((v) => report.counts[v.key] > 0).map((v) => (
          <View key={v.key} style={[styles.count, { borderColor: VERDICT_COLOR[v.key] }]}>
            <Text style={[styles.countText, fonts.numeric, { color: VERDICT_COLOR[v.key] }]}>
              {report.counts[v.key]} {v.label}
            </Text>
          </View>
        ))}
      </View>

      {report.tip ? <Text style={styles.tip}>{report.tip}</Text> : null}

      <View style={styles.table}>
        <View style={styles.axis}>
          <Text style={styles.axisText}>flat</Text>
          <Text style={styles.axisText}>±{RANGE}¢</Text>
          <Text style={styles.axisText}>sharp</Text>
        </View>
        {report.perSwara.map((p) => {
          const dev = p.meanDeviation;
          const frac = dev === null ? null : Math.max(-1, Math.min(1, dev / RANGE));
          const c = dev === null ? colors.textFaint : Math.abs(dev) <= 10 ? colors.good : Math.abs(dev) <= 25 ? colors.near : colors.off;
          return (
            <View key={`${p.swara}${p.sthayi}`} style={styles.swaraRow}>
              <View style={styles.swaraCell}>
                <SwaraText id={p.swara} sthayi={p.sthayi} script={script} size={15} />
              </View>
              <View style={styles.track}>
                <View style={styles.trackMid} />
                {frac !== null ? <View style={[styles.dot, { left: `${50 + frac * 50}%` as const, backgroundColor: c }]} /> : null}
              </View>
              <Text style={[styles.devText, fonts.numeric, { color: c }]}>{dev === null ? '—' : `${dev > 0 ? '+' : ''}${Math.round(dev)}¢`}</Text>
              <Text style={[styles.ratio, fonts.numeric]}>
                {p.good}/{p.count}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  score: { fontSize: 52, fontWeight: '200' },
  scoreLabel: { color: colors.text, fontSize: 16 },
  best: { color: colors.textDim, fontSize: 13, marginTop: 2 },
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  count: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  countText: { fontSize: 12.5, fontWeight: '600' },
  tip: { color: colors.text, fontSize: 14, lineHeight: 20, backgroundColor: colors.surfaceHigh, borderRadius: 12, padding: 12 },
  table: { gap: 2 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginLeft: 52, marginRight: 96 },
  axisText: { color: colors.textFaint, fontSize: 10.5 },
  swaraRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  swaraCell: { width: 42, alignItems: 'center' },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.surfaceHigh },
  trackMid: { position: 'absolute', left: '50%', top: -4, width: 1, height: 14, backgroundColor: colors.line },
  dot: { position: 'absolute', top: -4, width: 14, height: 14, borderRadius: 7, marginLeft: -7 },
  devText: { width: 48, textAlign: 'right', fontSize: 13, fontWeight: '600' },
  ratio: { width: 38, textAlign: 'right', color: colors.textFaint, fontSize: 12 },
});
