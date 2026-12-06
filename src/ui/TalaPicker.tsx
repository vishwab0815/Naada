import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COMMON_TALAS, EXTRA_CHAPU, JATI_ORDER, SULADI_ORDER, suladiTala, type Tala } from '../carnatic/talas';
import { CloseIcon } from './icons';
import { colors, fonts } from './theme';

interface Props {
  visible: boolean;
  selected: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}

/** Suladi talas better known by another name. */
const ALSO: Record<string, string> = {
  'triputa-chatusra': 'Adi',
  'rupaka-chatusra': 'Rupaka',
  'ata-khanda': 'Khanda Ata',
  'jhampa-misra': 'Misra Jhampa',
  'triputa-tisra': 'Tisra Triputa',
  'eka-chatusra': 'Chatusra Eka',
};

const SULADI_TITLE: Record<string, string> = {
  dhruva: 'Dhruva',
  matya: 'Matya',
  rupaka: 'Rupaka',
  jhampa: 'Jhampa',
  triputa: 'Triputa',
  ata: 'Ata',
  eka: 'Eka',
};

/** All talas: the common ones, the 35 suladi talas by family, and the chapus. */
export function TalaPicker({ visible, selected, onSelect, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const row = (t: Tala) => (
    <Pressable
      key={t.id}
      onPress={() => {
        onSelect(t.id);
        onClose();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: t.id === selected }}
      style={({ pressed }) => [styles.row, t.id === selected && styles.rowOn, pressed && { backgroundColor: colors.surfaceRaised }]}
    >
      <Text style={styles.name}>{t.name}</Text>
      <Text style={[styles.meta, fonts.numeric]}>
        {ALSO[t.id] ? `= ${ALSO[t.id]} · ` : ''}
        {t.structure} · {t.beats.length} beats
      </Text>
    </Pressable>
  );
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close tala list" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 8 }]}>
        <View style={styles.header}>
          <Text style={styles.title}>Tala</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <CloseIcon color={colors.textDim} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.section}>Common</Text>
          {COMMON_TALAS.map(row)}
          <Text style={styles.section}>Chapu</Text>
          {EXTRA_CHAPU.map(row)}
          {SULADI_ORDER.map((id) => (
            <View key={id}>
              <Text style={styles.section}>{SULADI_TITLE[id]} family</Text>
              {JATI_ORDER.map((j) => row(suladiTala(id, j)))}
            </View>
          ))}
          <Text style={styles.foot}>Laghu (l) = a clap and finger counts, its length set by the jati; drutam (O) = clap + wave; anudrutam (U) = one clap.</Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    height: '85%',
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
  content: { paddingHorizontal: 16, paddingBottom: 20 },
  section: { color: colors.textFaint, fontSize: 11.5, letterSpacing: 0.8, textTransform: 'uppercase', marginTop: 16, marginBottom: 4, marginLeft: 12 },
  row: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 },
  rowOn: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.accentDeep },
  name: { color: colors.text, fontSize: 15, flexShrink: 1 },
  meta: { color: colors.textDim, fontSize: 12.5 },
  foot: { color: colors.textFaint, fontSize: 12, lineHeight: 17, marginTop: 18, marginHorizontal: 12 },
});
