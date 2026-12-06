import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BUILT_IN_EXERCISES, type Exercise, type ExerciseGroup } from '../carnatic/exercises';
import { findRaga } from '../carnatic/ragas';
import { findTala } from '../carnatic/talas';
import { useSettings, type LessonScore } from '../settings/SettingsContext';
import { Card, Chip, Hint, PillButton } from '../ui/controls';
import { ChevronIcon } from '../ui/icons';
import { colors, fonts } from '../ui/theme';

const GROUPS: { key: ExerciseGroup; title: string; note: string }[] = [
  { key: 'sarali', title: 'Sarali varisai', note: 'Straight patterns up and down the scale — the first lessons.' },
  { key: 'janta', title: 'Janta varisai', note: 'Every swara twice: clean, even bowing on each.' },
  { key: 'alankaram', title: 'Alankarams', note: 'Patterns set in the suladi talas.' },
];

function scoreColor(score: number): string {
  return score >= 85 ? colors.good : score >= 60 ? colors.near : colors.off;
}

function LessonRow({ exercise, score, onEdit }: { exercise: Exercise; score?: LessonScore; onEdit?: () => void }) {
  const raga = findRaga(exercise.ragaId);
  const tala = findTala(exercise.talaId);
  return (
    <Pressable
      onPress={() => router.push(`/lesson/${exercise.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${exercise.title}${score ? `, best ${score.best} percent` : ''}`}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceRaised }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowTitle}>{exercise.title}</Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {exercise.subtitle ?? tala.name} · {raga?.name ?? 'any raga'}
        </Text>
      </View>
      {onEdit ? <Chip label="Edit" onPress={onEdit} /> : null}
      {score ? (
        <View style={[styles.badge, { borderColor: scoreColor(score.best) }]}>
          <Text style={[styles.badgeText, fonts.numeric, { color: scoreColor(score.best) }]}>{score.best}%</Text>
        </View>
      ) : null}
      <ChevronIcon color={colors.textFaint} size={16} />
    </Pressable>
  );
}

/** Built-in sarali, janta and alankaram lessons, plus the player's own. */
export function LessonsScreen() {
  const { settings } = useSettings();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - 24, 560);
  const scores = settings.lessonScores;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={[styles.content, { width: contentWidth }]} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>Lessons</Text>
          <Text style={styles.subtitle}>Play along with the tala; every swara is checked for pitch and timing.</Text>
        </View>

        {GROUPS.map((g) => (
          <Card key={g.key} title={g.title}>
            <Hint>{g.note}</Hint>
            <View>
              {BUILT_IN_EXERCISES.filter((e) => e.group === g.key).map((e) => (
                <LessonRow key={e.id} exercise={e} score={scores[e.id]} />
              ))}
            </View>
          </Card>
        ))}

        <Card
          title="My exercises"
          right={<PillButton label="New" onPress={() => router.push('/lesson/edit')} style={styles.newBtn} accessibilityLabel="New exercise" />}
        >
          {settings.customExercises.length === 0 ? (
            <Hint>Type in a varnam line, a geetham or your teacher’s exercise in swara notation, and practise it with scoring.</Hint>
          ) : (
            <View>
              {settings.customExercises.map((e) => (
                <LessonRow
                  key={e.id}
                  exercise={e}
                  score={scores[e.id]}
                  onEdit={() => router.push({ pathname: '/lesson/edit', params: { id: e.id } })}
                />
              ))}
            </View>
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { alignSelf: 'center', gap: 14, paddingBottom: 28 },
  header: { paddingTop: 8, paddingBottom: 2, paddingHorizontal: 4 },
  title: { color: colors.text, fontSize: 28, fontFamily: fonts.display, letterSpacing: 1 },
  subtitle: { color: colors.textDim, fontSize: 12.5, marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12 },
  rowTitle: { color: colors.text, fontSize: 15 },
  rowSub: { color: colors.textFaint, fontSize: 12 },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  newBtn: { height: 34, paddingHorizontal: 14 },
});
