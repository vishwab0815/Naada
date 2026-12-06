import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { chakraOf, findRaga, MELA_NAMES, searchRagas, type Raga } from '../carnatic/ragas';
import { swaraLabel, type SwaraScript } from '../carnatic/swaras';
import { Chip } from './controls';
import { CloseIcon } from './icons';
import { colors, fonts } from './theme';

interface Props {
  visible: boolean;
  selected: string | null;
  script: SwaraScript;
  onSelect: (id: string | null) => void;
  onClose: () => void;
}

type Filter = 'popular' | 'janya' | 'mela';

const POPULAR = ['mela-15', 'mela-29', 'mela-22', 'mela-65', 'mela-28', 'mela-8', 'mohanam', 'hamsadhwani', 'hindolam', 'madhyamavati', 'shuddha-saveri', 'abhogi', 'malahari', 'bilahari', 'shivaranjani', 'kalyana-vasantham'];

export function scaleText(r: Raga, script: SwaraScript, which: 'aro' | 'ava'): string {
  const list = which === 'aro' ? r.arohanam : r.avarohanam;
  return list
    .map((id, i) => {
      const top = (which === 'aro' && i === list.length - 1) || (which === 'ava' && i === 0);
      return swaraLabel(id, script, true) + (top && id === 'S' ? '̇' : '');
    })
    .join(' ');
}

export function RagaPicker({ visible, selected, script, onSelect, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('popular');

  const items = useMemo(() => {
    if (query.trim()) return searchRagas(query);
    if (filter === 'popular') return POPULAR.map((id) => findRaga(id)!).filter(Boolean);
    return searchRagas('').filter((r) => (filter === 'mela' ? r.isMela : !r.isMela));
  }, [query, filter]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close raga list" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 8 }]}>
        <View style={styles.header}>
          <Text style={styles.title}>Raga</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <CloseIcon color={colors.textDim} />
          </Pressable>
        </View>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search by name or melakarta number"
          placeholderTextColor={colors.textFaint}
          style={styles.search}
          autoCorrect={false}
          autoCapitalize="none"
        />
        <View style={styles.filters}>
          <Chip label="All 12 swaras" on={selected === null} onPress={() => { onSelect(null); onClose(); }} />
          <Chip label="Popular" on={filter === 'popular' && !query} onPress={() => { setQuery(''); setFilter('popular'); }} />
          <Chip label="72 melakartas" on={filter === 'mela' && !query} onPress={() => { setQuery(''); setFilter('mela'); }} />
          <Chip label="Janyas" on={filter === 'janya' && !query} onPress={() => { setQuery(''); setFilter('janya'); }} />
        </View>
        <FlatList
          data={items}
          keyExtractor={(r) => r.id}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={14}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                onSelect(item.id);
                onClose();
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: item.id === selected }}
              style={({ pressed }) => [styles.row, item.id === selected && styles.rowOn, pressed && { backgroundColor: colors.surfaceRaised }]}
            >
              <View style={styles.rowHead}>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={[styles.meta, fonts.numeric]}>
                  {item.isMela ? `Mela ${item.mela} · ${chakraOf(item.mela)}` : `Janya of ${MELA_NAMES[item.mela - 1]} (${item.mela})`}
                </Text>
              </View>
              <Text style={styles.scale}>↑ {scaleText(item, script, 'aro')}</Text>
              <Text style={styles.scale}>↓ {scaleText(item, script, 'ava')}</Text>
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    height: '88%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 18, paddingBottom: 8 },
  title: { color: colors.text, fontSize: 22, fontFamily: fonts.display },
  search: {
    marginHorizontal: 16,
    height: 42,
    borderRadius: 12,
    paddingHorizontal: 14,
    color: colors.text,
    backgroundColor: colors.surfaceHigh,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    fontSize: 15,
  },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  row: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, gap: 2 },
  rowOn: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.accentDeep },
  rowHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600', flexShrink: 1 },
  meta: { color: colors.textFaint, fontSize: 11.5 },
  scale: { color: colors.textDim, fontSize: 13 },
});
