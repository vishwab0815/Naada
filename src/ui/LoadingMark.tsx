import { useEffect } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { Easing, FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { colors } from './theme';

const MARK = require('../../assets/mark.png');

/** The Naada mark, breathing gently, centred over whatever is still loading. */
export function LoadingMark({ label, size = 84 }: { label?: string; size?: number }) {
  const breath = useSharedValue(0);

  useEffect(() => {
    breath.set(withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [breath]);

  const markStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + 0.45 * breath.value,
    transform: [{ scale: 0.95 + 0.06 * breath.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={styles.wrap}
      exiting={FadeOut.duration(280)}
      accessibilityRole="progressbar"
      accessibilityLabel={label ?? 'Loading'}
    >
      <Animated.Image source={MARK} resizeMode="contain" style={[{ width: size, height: size }, markStyle]} />
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', gap: 14 },
  label: { color: colors.textFaint, fontSize: 13, letterSpacing: 0.3 },
});
