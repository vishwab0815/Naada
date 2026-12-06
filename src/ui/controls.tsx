import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fonts } from './theme';

export function Card({ title, right, children, style }: { title?: string; right?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.card, style]}>
      {title || right ? (
        <View style={styles.cardHeader}>
          {title ? <Text style={styles.cardTitle}>{title}</Text> : <View />}
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function Chip({ label, sub, on, onPress, onLongPress, accessibilityLabel, style }: {
  label: string;
  sub?: string;
  on?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && !on && { backgroundColor: colors.surfaceRaised }, style]}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
      {sub ? <Text style={[styles.chipSub, on && styles.chipTextOn]}>{sub}</Text> : null}
    </Pressable>
  );
}

export function Stepper({ label, value, onMinus, onPlus, minusDisabled, plusDisabled, onLongMinus, onLongPlus }: {
  label?: string;
  value: string;
  onMinus: () => void;
  onPlus: () => void;
  onLongMinus?: () => void;
  onLongPlus?: () => void;
  minusDisabled?: boolean;
  plusDisabled?: boolean;
}) {
  return (
    <View style={styles.stepper}>
      {label ? <Text style={styles.stepperLabel}>{label}</Text> : null}
      <View style={styles.stepperRow}>
        <RoundButton label="−" onPress={onMinus} onLongPress={onLongMinus} disabled={minusDisabled} accessibilityLabel={`Decrease ${label ?? ''}`} />
        <Text style={[styles.stepperValue, fonts.numeric]}>{value}</Text>
        <RoundButton label="+" onPress={onPlus} onLongPress={onLongPlus} disabled={plusDisabled} accessibilityLabel={`Increase ${label ?? ''}`} />
      </View>
    </View>
  );
}

export function RoundButton({ label, onPress, onLongPress, disabled, accessibilityLabel, size = 36 }: {
  label: string;
  onPress: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  size?: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={4}
      style={({ pressed }) => [
        styles.round,
        { width: size, height: size, borderRadius: size / 2 },
        pressed && { backgroundColor: colors.surfaceRaised },
        disabled && { opacity: 0.35 },
      ]}
    >
      <Text style={styles.roundText}>{label}</Text>
    </Pressable>
  );
}

export function PillButton({ label, icon, onPress, primary, active, disabled, accessibilityLabel, style }: {
  label: string;
  icon?: ReactNode;
  onPress: () => void;
  primary?: boolean;
  active?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const filled = primary || active;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [
        styles.pill,
        filled && styles.pillFilled,
        pressed && { opacity: 0.85 },
        disabled && { opacity: 0.4 },
        style,
      ]}
    >
      {icon}
      <Text style={[styles.pillText, filled && styles.pillTextFilled]}>{label}</Text>
    </Pressable>
  );
}

export function Hint({ children, tone = 'dim' }: { children: ReactNode; tone?: 'dim' | 'warn' | 'good' }) {
  const color = tone === 'warn' ? colors.near : tone === 'good' ? colors.good : colors.textDim;
  return <Text style={[styles.hint, { color }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    padding: 16,
    gap: 12,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 24 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '600', letterSpacing: 0.2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    backgroundColor: colors.surfaceHigh,
  },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.textDim, fontSize: 13, fontWeight: '600' },
  chipSub: { color: colors.textFaint, fontSize: 10.5, marginTop: 1, fontWeight: '600' },
  chipTextOn: { color: colors.bg },
  stepper: { alignItems: 'center', gap: 4 },
  stepperLabel: { color: colors.textFaint, fontSize: 11.5, letterSpacing: 0.6, textTransform: 'uppercase' },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepperValue: { color: colors.text, fontSize: 16, minWidth: 64, textAlign: 'center' },
  round: {
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceHigh,
  },
  roundText: { color: colors.text, fontSize: 20, fontWeight: '300', marginTop: -2 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: colors.accentDeep,
  },
  pillFilled: { backgroundColor: colors.accent, borderColor: colors.accent },
  pillText: { color: colors.accent, fontSize: 14, fontWeight: '700', letterSpacing: 0.3 },
  pillTextFilled: { color: colors.bg },
  hint: { fontSize: 12.5, lineHeight: 18 },
});
