import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { tala, type TalaTick } from '../audio/players';
import { usePlaying } from '../audio/usePlayers';
import { COMMON_TALAS, findTala, KALAM_SUBDIVISIONS, type Kalam } from '../carnatic/talas';
import { useSettings, type Settings } from '../settings/SettingsContext';
import { Card, Chip, Hint, PillButton, Stepper } from './controls';
import { PlayIcon, StopIcon } from './icons';
import { Segmented } from './Segmented';
import { TalaBeats, TalaLegend } from './TalaBeats';
import { TalaPicker } from './TalaPicker';
import { colors, fonts } from './theme';

function paramsOf(s: Settings) {
  return { beats: findTala(s.talaId).beats, bpm: s.talaBpm, subdivisions: KALAM_SUBDIVISIONS[s.kalam], volume: s.talaVolume };
}

/** Tala keeper: any tala, tempo, kalam, with the kriyas shown as they sound. */
export function TalaCard() {
  const { settings, update } = useSettings();
  const playing = usePlaying(tala);
  const mine = playing && tala.owner === 'practice';
  const [tick, setTick] = useState<TalaTick | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = findTala(settings.talaId);

  useEffect(() => tala.onTick(setTick), []);

  /** Applies a change and, if this card's tala is playing, carries it on. */
  const change = (patch: Partial<Settings>) => {
    update(patch);
    if (!tala.playing || tala.owner !== 'practice') return;
    const next = { ...settings, ...patch };
    if (Object.keys(patch).length === 1 && 'talaVolume' in patch) tala.setVolume(next.talaVolume);
    else tala.start(paramsOf(next), 'practice').catch(() => {});
  };

  const toggle = async () => {
    if (playing) {
      tala.stop();
      setTick(null);
      return;
    }
    setError(null);
    try {
      await tala.start(paramsOf(settings), 'practice');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the audio output');
    }
  };

  const current = mine && tick && tick.beat >= 0 ? tick.beat : null;
  const bpm = settings.talaBpm;
  const commonIds = new Set(COMMON_TALAS.map((c) => c.id));

  return (
    <Card
      title="Tala"
      right={
        <PillButton
          label={playing ? 'Stop' : 'Play'}
          icon={playing ? <StopIcon color={colors.bg} size={16} /> : <PlayIcon color={colors.bg} size={16} />}
          onPress={toggle}
          primary
          accessibilityLabel={playing ? 'Stop tala' : 'Play tala'}
          style={styles.playBtn}
        />
      }
    >
      <View style={styles.chips}>
        {COMMON_TALAS.slice(0, 5).map((c) => (
          <Chip key={c.id} label={c.name} on={settings.talaId === c.id} onPress={() => change({ talaId: c.id })} />
        ))}
        <Chip
          label={commonIds.has(t.id) && COMMON_TALAS.findIndex((c) => c.id === t.id) < 5 ? 'All talas…' : `${t.name} ▾`}
          on={!(commonIds.has(t.id) && COMMON_TALAS.findIndex((c) => c.id === t.id) < 5)}
          onPress={() => setPickerOpen(true)}
        />
      </View>
      <View style={styles.nameRow}>
        <Text style={styles.name}>{t.name}</Text>
        <Text style={[styles.meta, fonts.numeric]}>
          {t.structure} · {t.beats.length} beats{mine && tick && tick.avartana >= 0 ? ` · āvartana ${tick.avartana + 1}` : ''}
        </Text>
      </View>
      <TalaBeats beats={t.beats} current={current} />
      <TalaLegend />
      <View style={styles.steppers}>
        <Stepper
          label="Tempo"
          value={`${bpm} bpm`}
          onMinus={() => change({ talaBpm: Math.max(30, bpm - 2) })}
          onPlus={() => change({ talaBpm: Math.min(200, bpm + 2) })}
          onLongMinus={() => change({ talaBpm: Math.max(30, bpm - 10) })}
          onLongPlus={() => change({ talaBpm: Math.min(200, bpm + 10) })}
          minusDisabled={bpm <= 30}
          plusDisabled={bpm >= 200}
        />
        <Stepper
          label="Volume"
          value={`${Math.round(settings.talaVolume * 100)}%`}
          onMinus={() => change({ talaVolume: Math.round((settings.talaVolume - 0.1) * 10) / 10 })}
          onPlus={() => change({ talaVolume: Math.round((settings.talaVolume + 0.1) * 10) / 10 })}
          minusDisabled={settings.talaVolume <= 0}
          plusDisabled={settings.talaVolume >= 1}
        />
      </View>
      <Segmented<Kalam>
        size="sm"
        options={[
          { value: 1, label: '1st kalam' },
          { value: 2, label: '2nd · ×2' },
          { value: 3, label: '3rd · ×4' },
        ]}
        value={settings.kalam}
        onChange={(kalam) => change({ kalam })}
      />
      {playing && !mine ? <Hint tone="warn">A lesson is using the tala.</Hint> : null}
      {error ? <Hint tone="warn">{error}</Hint> : null}
      <TalaPicker visible={pickerOpen} selected={settings.talaId} onSelect={(id) => change({ talaId: id })} onClose={() => setPickerOpen(false)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  playBtn: { height: 36, paddingHorizontal: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  name: { color: colors.text, fontSize: 15, fontWeight: '600' },
  meta: { color: colors.textDim, fontSize: 12.5 },
  steppers: { flexDirection: 'row', justifyContent: 'space-around', flexWrap: 'wrap', gap: 12 },
});
