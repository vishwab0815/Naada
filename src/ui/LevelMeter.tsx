import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming, type SharedValue } from 'react-native-reanimated';
import { colors } from './theme';

interface Props {
  /** Input level in dBFS. */
  level: SharedValue<number>;
  /** Gate threshold in dBFS (marked on the meter). */
  threshold: number;
  width: number;
}

const FLOOR = -80;
const CEIL = -6;
const toFraction = (db: number) => {
  'worklet';
  return Math.max(0, Math.min(1, (db - FLOOR) / (CEIL - FLOOR)));
};

/** Small input meter so the player can see the phone hears the violin. */
export const LevelMeter = memo(function LevelMeter({ level, threshold, width }: Props) {
  const fill = useAnimatedStyle(() => {
    const f = toFraction(level.value);
    return {
      width: withTiming(f * width, { duration: 80 }),
      backgroundColor: level.value >= threshold ? colors.accent : colors.textFaint,
    };
  });
  return (
    <View style={[styles.track, { width }]}>
      <Animated.View style={[styles.fill, fill]} />
      <View style={[styles.mark, { left: toFraction(threshold) * width }]} />
    </View>
  );
});

const styles = StyleSheet.create({
  track: { height: 4, borderRadius: 2, backgroundColor: colors.lineSoft, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
  mark: { position: 'absolute', top: 0, width: 2, height: 4, backgroundColor: colors.textDim },
});
