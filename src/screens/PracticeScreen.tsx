import { useIsFocused } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LAYOUT_NAME } from '../carnatic/layouts';
import { MELA_NAMES } from '../carnatic/ragas';
import { formatCents, KATTAI } from '../carnatic/shruti';
import { NOTE_NAMES } from '../dsp/notes';
import { useSettings } from '../settings/SettingsContext';
import { useCarnatic } from '../settings/useCarnatic';
import { Card, Chip, Hint } from '../ui/controls';
import { FingerboardMap } from '../ui/FingerboardMap';
import { GamakaGraph } from '../ui/GamakaGraph';
import { RagaPicker, scaleText } from '../ui/RagaPicker';
import { ShrutiSheet } from '../ui/ShrutiSheet';
import { TalaCard } from '../ui/TalaCard';
import { TamburaCard } from '../ui/TamburaCard';
import { colors, fonts } from '../ui/theme';

/** Raga, gamaka graph, tambura, tala and the fingerboard map. */
export function PracticeScreen() {
  const { settings, update } = useSettings();
  const carnatic = useCarnatic();
  const focused = useIsFocused();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - 24, 560);
  const inner = contentWidth - 32;
  const [ragaOpen, setRagaOpen] = useState(false);
  const [shrutiOpen, setShrutiOpen] = useState(false);
  const { raga } = carnatic;
  const { shruti, script } = settings;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={[styles.content, { width: contentWidth }]} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>Practice</Text>
          <Pressable onPress={() => setShrutiOpen(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Shruti and strings">
            <Text style={[styles.subtitle, fonts.numeric]}>
              Sa {NOTE_NAMES[shruti.pc]}
              {shruti.cents ? ` ${formatCents(shruti.cents)}¢` : ''} · {KATTAI[shruti.pc]} kattai · {LAYOUT_NAME[settings.layout]}{' '}
              <Text style={{ color: colors.accent }}>›</Text>
            </Text>
          </Pressable>
        </View>

        <Card title="Raga" right={<Chip label={raga ? 'Change' : 'Choose a raga'} onPress={() => setRagaOpen(true)} />}>
          {raga ? (
            <View style={styles.raga}>
              <View style={styles.ragaHead}>
                <Text style={styles.ragaName}>{raga.name}</Text>
                <Text style={[styles.ragaMeta, fonts.numeric]}>{raga.isMela ? `Melakarta ${raga.mela}` : `Janya of ${MELA_NAMES[raga.mela - 1]}`}</Text>
              </View>
              <Text style={styles.scale}>↑ {scaleText(raga, script, 'aro')}</Text>
              <Text style={styles.scale}>↓ {scaleText(raga, script, 'ava')}</Text>
              <View style={styles.ragaFoot}>
                <View style={{ flex: 1 }}>
                  <Hint>Only its swaras are drawn below; a note outside it is flagged as an anya swara.</Hint>
                </View>
                <Chip label="All 12" onPress={() => update({ ragaId: null })} />
              </View>
            </View>
          ) : (
            <Hint>Showing all 12 swarasthanas. Choose a raga to see only its swaras and have stray notes flagged.</Hint>
          )}
        </Card>

        <Card
          title="Gamaka graph"
          right={
            <Chip
              label="Fast tracking"
              on={settings.fastTracking}
              onPress={() => update({ fastTracking: !settings.fastTracking })}
              accessibilityLabel={settings.fastTracking ? 'Fast tracking on' : 'Fast tracking off'}
            />
          }
        >
          <GamakaGraph
            width={inner}
            madhyaSa={carnatic.madhyaSa}
            naming={carnatic.naming}
            intonation={carnatic.intonation}
            script={script}
            fast={settings.fastTracking}
            active={focused}
          />
          <Hint>
            {settings.fastTracking
              ? 'A new reading every 12 ms: you can see each kampitam, jaru and nokku, where a note starts and where it lands.'
              : 'Steady: the tuner’s smoothed pitch. Calmer, for long held notes.'}
          </Hint>
        </Card>

        <TamburaCard madhyaSa={carnatic.madhyaSa} />
        <TalaCard />

        <Card title="Fingerboard">
          <Hint>
            Where each swara{raga ? ` of ${raga.name}` : ''} falls in first position with your {LAYOUT_NAME[settings.layout]} strings, thickest string on the
            left. Gaps shrink as you go up the string. The note you play lights up.
          </Hint>
          <FingerboardMap
            width={inner}
            plan={carnatic.plan}
            naming={carnatic.naming}
            intonation={carnatic.intonation}
            script={script}
            active={focused}
          />
        </Card>
      </ScrollView>
      <RagaPicker
        visible={ragaOpen}
        selected={settings.ragaId}
        script={script}
        onSelect={(id) => update({ ragaId: id })}
        onClose={() => setRagaOpen(false)}
      />
      <ShrutiSheet visible={shrutiOpen} onClose={() => setShrutiOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { alignSelf: 'center', gap: 14, paddingBottom: 28 },
  header: { paddingTop: 8, paddingBottom: 2, paddingHorizontal: 4 },
  title: { color: colors.text, fontSize: 28, fontFamily: fonts.display, letterSpacing: 1 },
  subtitle: { color: colors.textDim, fontSize: 12.5, marginTop: 2 },
  raga: { gap: 4 },
  ragaHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  ragaName: { color: colors.text, fontSize: 20, fontFamily: fonts.display },
  ragaMeta: { color: colors.textFaint, fontSize: 12 },
  scale: { color: colors.textDim, fontSize: 14 },
  ragaFoot: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6, justifyContent: 'space-between' },
});
