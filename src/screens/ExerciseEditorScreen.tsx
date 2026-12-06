import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { buildTimeline, type Exercise } from '../carnatic/exercises';
import { findRaga } from '../carnatic/ragas';
import { findTala } from '../carnatic/talas';
import { useSettings } from '../settings/SettingsContext';
import { Card, Chip, Hint, PillButton } from '../ui/controls';
import { ChevronIcon, TrashIcon } from '../ui/icons';
import { NotationView } from '../ui/NotationView';
import { RagaPicker } from '../ui/RagaPicker';
import { TalaPicker } from '../ui/TalaPicker';
import { colors, fonts } from '../ui/theme';

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/lessons');
}

const EXAMPLE = "s , r g | m , | p , || d n s' , | s' n | d p";

/** Write (or change) an exercise in swara notation. */
export function ExerciseEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { settings, update } = useSettings();
  const existing = id ? (settings.customExercises.find((e) => e.id === id) ?? null) : null;
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - 24, 560);

  const [title, setTitle] = useState(existing?.title ?? '');
  const [ragaId, setRagaId] = useState(existing?.ragaId ?? settings.ragaId ?? 'mela-15');
  const [talaId, setTalaId] = useState(existing?.talaId ?? 'adi');
  const [notation, setNotation] = useState(existing?.notation ?? '');
  const [ragaOpen, setRagaOpen] = useState(false);
  const [talaOpen, setTalaOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const raga = findRaga(ragaId);
  const tala = findTala(talaId);
  const check = useMemo(
    () => (notation.trim() ? buildTimeline({ notation, ragaId, talaId }, 60, 1, settings.temperament) : null),
    [notation, ragaId, talaId, settings.temperament],
  );
  const timeline = check?.timeline ?? null;
  const canSave = !!timeline && !check?.error;

  const save = () => {
    if (!canSave) return;
    const exercise: Exercise = {
      id: existing?.id ?? `custom-${Date.now().toString(36)}`,
      group: 'custom',
      title: title.trim() || 'My exercise',
      ragaId,
      talaId,
      notation: notation.trim(),
    };
    update({
      customExercises: existing
        ? settings.customExercises.map((e) => (e.id === exercise.id ? exercise : e))
        : [...settings.customExercises, exercise],
    });
    goBack();
  };

  const remove = () => {
    if (!existing) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const scores = { ...settings.lessonScores };
    delete scores[existing.id];
    update({ customExercises: settings.customExercises.filter((e) => e.id !== existing.id), lessonScores: scores });
    goBack();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={[styles.content, { width: contentWidth }]} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Pressable onPress={goBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
            <ChevronIcon direction="left" color={colors.text} size={22} />
          </Pressable>
          <Text style={styles.title}>{existing ? 'Edit exercise' : 'New exercise'}</Text>
          {existing ? (
            <Pressable onPress={remove} hitSlop={8} accessibilityRole="button" accessibilityLabel="Delete exercise" style={styles.delete}>
              <TrashIcon color={confirmDelete ? colors.off : colors.textDim} />
              {confirmDelete ? <Text style={styles.deleteText}>Tap again</Text> : null}
            </Pressable>
          ) : null}
        </View>

        <Card>
          <Text style={styles.label}>Name</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Varnam pallavi, Geetham line 1"
            placeholderTextColor={colors.textFaint}
            style={styles.input}
            maxLength={60}
          />
          <View style={styles.pickRow}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={styles.label}>Raga</Text>
              <Chip label={raga ? raga.name : 'Choose'} onPress={() => setRagaOpen(true)} />
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={styles.label}>Tala</Text>
              <Chip label={tala.name} onPress={() => setTalaOpen(true)} />
            </View>
          </View>
        </Card>

        <Card title="Swaras">
          <TextInput
            value={notation}
            onChangeText={setNotation}
            placeholder={EXAMPLE}
            placeholderTextColor={colors.textFaint}
            style={[styles.input, styles.notation]}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            textAlignVertical="top"
          />
          <Hint>
            s r g m p d n — the raga decides which Ri, Ga… (write r1, g3, m2 to choose). s&apos; = tara sthayi, .n or n. = mandra, “,” holds the
            previous swara one more slot, | and || are bar lines (optional).
          </Hint>
          {check?.error ? (
            <Hint tone="warn">{check.error}</Hint>
          ) : timeline ? (
            <Hint tone="good">
              {timeline.notes.length} swaras · {timeline.beats / timeline.tala.beats.length} āvartana
              {timeline.beats / timeline.tala.beats.length === 1 ? '' : 's'} of {timeline.tala.name} in 1st kalam
            </Hint>
          ) : null}
        </Card>

        {timeline ? (
          <Card title="Preview">
            <NotationView timeline={timeline} script={settings.script} current={-1} />
          </Card>
        ) : null}

        <PillButton label={existing ? 'Save changes' : 'Save exercise'} primary onPress={save} disabled={!canSave} style={styles.saveBtn} />
      </ScrollView>
      <RagaPicker visible={ragaOpen} selected={ragaId} script={settings.script} onSelect={(r) => setRagaId(r ?? 'mela-15')} onClose={() => setRagaOpen(false)} />
      <TalaPicker visible={talaOpen} selected={talaId} onSelect={setTalaId} onClose={() => setTalaOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { alignSelf: 'center', gap: 14, paddingBottom: 28 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 6 },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceHigh,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  title: { color: colors.text, fontSize: 22, fontFamily: fonts.display, flex: 1 },
  delete: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 6 },
  deleteText: { color: colors.off, fontSize: 13, fontWeight: '700' },
  label: { color: colors.textFaint, fontSize: 11.5, letterSpacing: 0.6, textTransform: 'uppercase' },
  input: {
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: colors.text,
    backgroundColor: colors.surfaceHigh,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    fontSize: 15,
  },
  notation: { minHeight: 120, fontSize: 17, letterSpacing: 0.5 },
  pickRow: { flexDirection: 'row', gap: 12 },
  saveBtn: { alignSelf: 'center', minWidth: 180 },
});
