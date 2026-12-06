import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { colors } from './theme';

const PERIOD = 18; // px per stripe pair
/** Stripe drift speed in px/s per cent of deviation. */
const SPEED = 5;

interface Props {
  width: number;
  /** Live deviation in cents (not eased — the strobe integrates it). */
  cents: SharedValue<number>;
  presence: SharedValue<number>;
  tolerance: number;
  /** False while the screen is hidden: stops the per-frame work. */
  active?: boolean;
}

/**
 * Strobe display: stripes drift right when sharp, left when flat, and stand
 * still when in tune. Speed is proportional to the error, so even a
 * fraction of a cent is visible as slow motion.
 */
export const StrobeBand = memo(function StrobeBand({ width, cents, presence, tolerance, active = true }: Props) {
  const offset = useSharedValue(0);
  const count = Math.ceil(width / PERIOD) + 2;

  const frame = useFrameCallback((info) => {
    const dt = Math.min(0.05, (info.timeSincePreviousFrame ?? 16) / 1000);
    const c = Math.max(-60, Math.min(60, cents.value)) * presence.value;
    let o = offset.value + c * SPEED * dt;
    o %= PERIOD;
    if (o < 0) o += PERIOD;
    offset.value = o;
  }, active);
  useEffect(() => frame.setActive(active), [frame, active]);

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value - PERIOD }],
  }));

  const stripeStyle = useAnimatedStyle(() => {
    const abs = Math.abs(cents.value);
    return {
      opacity: 0.15 + 0.85 * presence.value,
      backgroundColor: interpolateColor(
        abs,
        [0, tolerance, tolerance + 0.01, 10, 10.01, 50],
        [colors.good, colors.good, colors.near, colors.near, colors.off, colors.off],
      ),
    };
  });

  return (
    <View style={[styles.band, { width }]}>
      <Animated.View style={[styles.row, rowStyle]}>
        {Array.from({ length: count }, (_, i) => (
          <Animated.View key={i} style={[styles.stripe, stripeStyle]} />
        ))}
      </Animated.View>
      <View pointerEvents="none" style={[styles.centerMark, { left: width / 2 - 1 }]} />
    </View>
  );
});

const styles = StyleSheet.create({
  band: {
    height: 26,
    borderRadius: 13,
    overflow: 'hidden',
    backgroundColor: colors.surfaceHigh,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    height: '100%',
  },
  stripe: {
    width: PERIOD / 2,
    marginRight: PERIOD / 2,
    height: '100%',
    transform: [{ skewX: '-18deg' }],
  },
  centerMark: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: colors.bg,
    opacity: 0.6,
  },
});
