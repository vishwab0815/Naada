import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';
import { colors } from './theme';

/** Half of the arc's sweep, in degrees (±50 cents ↔ ±SWEEP). */
const SWEEP = 62;
const RANGE = 50;

interface Props {
  width: number;
  /** Animated needle position in cents (already eased). */
  cents: SharedValue<number>;
  /** 1 while a pitch is shown, 0 when idle (fades the needle). */
  presence: SharedValue<number>;
  tolerance: number;
}

function polar(cx: number, cy: number, r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return { x: cx + r * Math.sin(a), y: cy - r * Math.cos(a) };
}

function arcPath(cx: number, cy: number, r: number, fromDeg: number, toDeg: number) {
  const s = polar(cx, cy, r, fromDeg);
  const e = polar(cx, cy, r, toDeg);
  const large = Math.abs(toDeg - fromDeg) > 180 ? 1 : 0;
  return `M ${s.x} ${s.y} A ${r} ${r} 0 ${large} 1 ${e.x} ${e.y}`;
}

export const CentsGauge = memo(function CentsGauge({ width, cents, presence, tolerance }: Props) {
  const r = width * 0.42;
  const cx = width / 2;
  const cy = r + 30;
  const height = cy + 18;
  const needleLength = r - 4;

  const ticks = useMemo(() => {
    const out: { c: number; inner: number; outer: number; major: boolean }[] = [];
    for (let c = -RANGE; c <= RANGE; c += 5) {
      const major = c % 25 === 0;
      const mid = c % 10 === 0;
      out.push({ c, inner: r - (major ? 16 : mid ? 11 : 7), outer: r, major });
    }
    return out;
  }, [r]);

  const tolDeg = (Math.min(tolerance, RANGE) / RANGE) * SWEEP;

  const needleStyle = useAnimatedStyle(() => {
    const c = Math.max(-RANGE, Math.min(RANGE, cents.value));
    const abs = Math.abs(c);
    return {
      opacity: 0.18 + 0.82 * presence.value,
      backgroundColor: interpolateColor(
        abs,
        [0, tolerance, tolerance + 0.01, 10, 10.01, 50],
        [colors.good, colors.good, colors.near, colors.near, colors.off, colors.off],
      ),
      transform: [{ rotate: `${(c / RANGE) * SWEEP}deg` }],
    };
  });

  const hubStyle = useAnimatedStyle(() => ({ opacity: 0.4 + 0.6 * presence.value }));

  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height}>
        {/* Track */}
        <Path d={arcPath(cx, cy, r, -SWEEP, SWEEP)} stroke={colors.lineSoft} strokeWidth={22} fill="none" strokeLinecap="round" />
        {/* In-tune window */}
        <Path d={arcPath(cx, cy, r - 0.5, -tolDeg, tolDeg)} stroke={colors.good} strokeOpacity={0.28} strokeWidth={22} fill="none" />
        <G>
          {ticks.map((t) => {
            const deg = (t.c / RANGE) * SWEEP;
            const a = polar(cx, cy, t.inner, deg);
            const b = polar(cx, cy, t.outer + 8, deg);
            return (
              <Line
                key={t.c}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={t.c === 0 ? colors.text : t.major ? colors.textDim : colors.textFaint}
                strokeWidth={t.c === 0 ? 2.4 : t.major ? 1.8 : 1.1}
                strokeLinecap="round"
              />
            );
          })}
          {[-50, -25, 25, 50].map((c) => {
            const p = polar(cx, cy, r + 22, (c / RANGE) * SWEEP);
            return (
              <SvgText key={c} x={p.x} y={p.y + 4} fill={colors.textFaint} fontSize={11} textAnchor="middle">
                {c > 0 ? `+${c}` : `${c}`}
              </SvgText>
            );
          })}
          {([[-1, '♭'], [1, '♯']] as const).map(([side, glyph]) => {
            const p = polar(cx, cy, r + 22, side * SWEEP);
            return (
              <SvgText key={glyph} x={p.x} y={p.y + 22} fill={colors.textDim} fontSize={16} textAnchor="middle">
                {glyph}
              </SvgText>
            );
          })}
        </G>
        <Circle cx={cx} cy={cy} r={11} fill={colors.surfaceRaised} stroke={colors.line} strokeWidth={1} />
      </Svg>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.needle,
          { left: cx - 2, top: cy - needleLength, height: needleLength },
          needleStyle,
        ]}
      />
      <Animated.View pointerEvents="none" style={[styles.hub, { left: cx - 5, top: cy - 5 }, hubStyle]} />
    </View>
  );
});

const styles = StyleSheet.create({
  needle: {
    position: 'absolute',
    width: 4,
    borderRadius: 2,
    transformOrigin: 'bottom',
  },
  hub: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.text,
  },
});
