import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from './theme';

interface Option<T extends string | number> {
  value: T;
  label: string;
}

interface Props<T extends string | number> {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
  size?: 'sm' | 'md';
}

export function Segmented<T extends string | number>({ options, value, onChange, style, size = 'md' }: Props<T>) {
  return (
    <View style={[styles.wrap, style]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.item, size === 'sm' && styles.itemSm, on && styles.itemOn]}
          >
            <Text style={[styles.text, size === 'sm' && styles.textSm, on && styles.textOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    backgroundColor: colors.surfaceHigh,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  item: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  itemSm: { paddingVertical: 7 },
  itemOn: { backgroundColor: colors.surfaceRaised },
  text: { color: colors.textDim, fontSize: 14, fontWeight: '600' },
  textSm: { fontSize: 13 },
  textOn: { color: colors.text },
});
