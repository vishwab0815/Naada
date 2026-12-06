import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { SwaraLine } from '../carnatic/grid';
import { swaraLabel, type SwaraScript } from '../carnatic/swaras';
import { clock } from './format';
import { colors } from './theme';

export interface PitchGraphProps {
  width: number;
  height: number;
  /** Seconds, ascending. */
  times: ArrayLike<number>;
  /** Cents above madhya Sa; NaN where no clear pitch was heard. */
  cents: ArrayLike<number>;
  /** Visible time window (seconds). */
  t0: number;
  t1: number;
  /** Cents above madhya Sa at the vertical centre, and the range shown. */
  center: number;
  span: number;
  lines: SwaraLine[];
  script: SwaraScript;
  playhead?: number | null;
  color?: string;
  /** Mark the newest point (live graph). */
  head?: boolean;
  /** Vertical lines and labels every N seconds (review graph). */
  gridSeconds?: number;
  /** A silence longer than this (s) breaks the line. */
  maxGap?: number;
  /** Width of the swara label column (0 for an overview strip). */
  labelWidth?: number;
  /** Overview: the part shown in detail, highlighted. */
  window?: [number, number];
  strokeWidth?: number;
}

const FONT = 11;
/** Larger jumps between consecutive readings are drawn as separate notes. */
const MAX_LEAP_CENTS = 300;

/** First index with times[i] >= t (binary search). */
function lowerBound(times: ArrayLike<number>, t: number): number {
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * A pitch trace over swara lines: the gamaka graph (live) and the review of
 * a recorded take. Pitches are cents above madhya Sa, so the lines are the
 * raga's swaras wherever Sa is.
 */
export function PitchGraph(p: PitchGraphProps) {
  const { width, height, t0, t1, center, span } = p;
  const LABEL_W = p.labelWidth ?? 38;
  const plotW = Math.max(1, width - LABEL_W);
  const top = center + span / 2;
  const yOf = (c: number) => ((top - c) / span) * height;
  const xOf = (t: number) => LABEL_W + ((t - t0) / (t1 - t0)) * plotW;
  const maxGap = p.maxGap ?? 0.1;
  const color = p.color ?? colors.accent;

  // ── Trace (only the visible part of a long take is walked).
  let d = '';
  let pen = false;
  let prevT = -Infinity;
  let prevC = 0;
  let last: { x: number; y: number; t: number } | null = null;
  const start = Math.max(0, lowerBound(p.times, t0 - maxGap) - 1);
  for (let i = start; i < p.times.length; i++) {
    const t = p.times[i];
    if (t > t1 + maxGap) break;
    const c = p.cents[i];
    if (!Number.isFinite(c)) {
      pen = false;
      continue;
    }
    const x = xOf(t);
    const y = yOf(c);
    // A leap of more than a few semitones between neighbouring readings is a
    // new note (or a stray frame), not a slide: lift the pen.
    const leap = Math.abs(c - prevC) > MAX_LEAP_CENTS;
    d += `${!pen || t - prevT > maxGap || leap ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    pen = true;
    prevT = t;
    prevC = c;
    last = { x, y, t };
  }

  // ── Swara lines, with labels that do not collide.
  const visible = p.lines.filter((l) => l.cents > top - span - 1 && l.cents < top + 1).sort((a, b) => b.cents - a.cents);
  let lastLabelY = -Infinity;
  const labels: { line: SwaraLine; y: number }[] = [];
  for (const l of visible) {
    const y = yOf(l.cents);
    if (y < 8 || y > height - 8) continue;
    if (y - lastLabelY < FONT + 4) continue;
    labels.push({ line: l, y });
    lastLabelY = y;
  }

  // ── Time grid.
  const grid: number[] = [];
  if (p.gridSeconds) {
    for (let t = Math.ceil(t0 / p.gridSeconds) * p.gridSeconds; t <= t1; t += p.gridSeconds) grid.push(t);
  }

  return (
    <Svg width={width} height={height}>
      <Rect x={0} y={0} width={width} height={height} rx={12} fill={colors.bg} />
      {grid.map((t) => (
        <Line key={`g${t}`} x1={xOf(t)} x2={xOf(t)} y1={0} y2={height} stroke={colors.lineSoft} strokeWidth={1} />
      ))}
      {visible.map((l) => {
        const y = yOf(l.cents);
        const sa = l.id === 'S';
        const pa = l.id === 'P';
        return (
          <Line
            key={`l${l.cents}`}
            x1={LABEL_W - 2}
            x2={width}
            y1={y}
            y2={y}
            stroke={sa ? colors.accentDeep : pa ? colors.textFaint : colors.line}
            strokeWidth={sa ? 1.4 : 1}
            strokeOpacity={sa || pa ? 0.9 : 0.8}
          />
        );
      })}
      {labels.map(({ line, y }) => {
        const cx = LABEL_W / 2 - 2;
        const fill = line.id === 'S' ? colors.accent : line.id === 'P' ? colors.text : colors.textDim;
        const dots = Math.abs(line.sthayi);
        return [
          <SvgText key={`t${line.cents}`} x={cx} y={y + FONT * 0.36} fontSize={FONT} fontWeight="600" fill={fill} textAnchor="middle">
            {swaraLabel(line.id, p.script, true)}
          </SvgText>,
          ...Array.from({ length: dots }, (_, k) => (
            <Circle
              key={`d${line.cents}:${k}`}
              cx={cx + (k - (dots - 1) / 2) * 4.5}
              cy={line.sthayi > 0 ? y - FONT * 0.72 : y + FONT * 0.78}
              r={1.5}
              fill={fill}
            />
          )),
        ];
      })}
      {grid.map((t) => (
        <SvgText key={`gl${t}`} x={xOf(t) + 3} y={height - 4} fontSize={9.5} fill={colors.textFaint}>
          {clock(t)}
        </SvgText>
      ))}
      {p.window ? (
        <Rect
          x={xOf(p.window[0])}
          y={1}
          width={Math.max(2, xOf(p.window[1]) - xOf(p.window[0]))}
          height={height - 2}
          rx={4}
          fill={colors.accent}
          fillOpacity={0.12}
          stroke={colors.accentDeep}
          strokeWidth={1}
        />
      ) : null}
      {d ? <Path d={d} stroke={color} strokeWidth={p.strokeWidth ?? 2.2} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null}
      {p.head && last && last.t >= t1 - 0.25 ? <Circle cx={last.x} cy={last.y} r={4.5} fill={color} /> : null}
      {p.playhead != null && p.playhead >= t0 && p.playhead <= t1 ? (
        <Line x1={xOf(p.playhead)} x2={xOf(p.playhead)} y1={0} y2={height} stroke={colors.text} strokeWidth={1.5} strokeOpacity={0.85} />
      ) : null}
    </Svg>
  );
}
