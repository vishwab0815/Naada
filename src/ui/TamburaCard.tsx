import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { tambura, tamburaSa, type DroneFirst } from '../audio/players';
import { usePlaying } from '../audio/usePlayers';
import { swaraLabel } from '../carnatic/swaras';
import { nearestNote } from '../dsp/notes';
import { useSettings } from '../settings/SettingsContext';
import { Card, Chip, Hint, PillButton, Stepper } from './controls';
import { HeadphonesIcon, PlayIcon, StopIcon } from './icons';
import { colors, fonts } from './theme';

const FIRST: { value: DroneFirst; id: 'P' | 'M1' | 'N3'; hint: string }[] = [
  { value: 'pa', id: 'P', hint: 'most ragas' },
  { value: 'ma', id: 'M1', hint: 'ragas without Pa' },
  { value: 'ni', id: 'N3', hint: 'ragas without Pa or Ma' },
];

/** Tambura drone on the chosen shruti: first string, speed, volume. */
export function TamburaCard({ madhyaSa }: { madhyaSa: number }) {
  const { settings, update } = useSettings();
  const playing = usePlaying(tambura);
  const mine = playing && tambura.owner === 'practice';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { droneFirst, droneCycle, droneVolume, script } = settings;

  const params = useMemo(
    () => ({ sa: madhyaSa, first: droneFirst, cycle: droneCycle, volume: droneVolume }),
    [madhyaSa, droneFirst, droneCycle, droneVolume],
  );
  // Keep a playing drone in step with the shruti and these controls.
  useEffect(() => {
    if (tambura.playing && tambura.owner === 'practice') tambura.update(params).catch(() => {});
  }, [params]);

  const toggle = async () => {
    if (playing) {
      tambura.stop();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await tambura.start(params, 'practice');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the audio output');
    } finally {
      setBusy(false);
    }
  };

  const saHz = tamburaSa(madhyaSa);
  const saNote = nearestNote(saHz, settings.a4);
  const firstSwara = FIRST.find((f) => f.value === droneFirst)!;

  return (
    <Card
      title="Tambura"
      right={
        <PillButton
          label={busy ? 'Tuning…' : playing ? 'Stop' : 'Play'}
          icon={playing ? <StopIcon color={colors.bg} size={16} /> : <PlayIcon color={colors.bg} size={16} />}
          onPress={toggle}
          primary
          disabled={busy}
          accessibilityLabel={playing ? 'Stop tambura' : 'Play tambura'}
          style={styles.playBtn}
        />
      }
    >
      <Text style={[styles.info, fonts.numeric]}>
        {swaraLabel(firstSwara.id, script)} · {swaraLabel('S', script)} · {swaraLabel('S', script)} · {swaraLabel('S', script)} (low) — Sa = {saNote.name}
        {saNote.octave} · {saHz.toFixed(1)} Hz
      </Text>
      <View style={styles.row}>
        <Text style={styles.label}>First string</Text>
        <View style={styles.chips}>
          {FIRST.map((f) => (
            <Chip
              key={f.value}
              label={swaraLabel(f.id, script)}
              sub={f.hint}
              on={droneFirst === f.value}
              onPress={() => update({ droneFirst: f.value })}
              accessibilityLabel={`First string ${f.value}`}
            />
          ))}
        </View>
      </View>
      <View style={styles.steppers}>
        <Stepper
          label="One round"
          value={`${droneCycle.toFixed(1)} s`}
          onMinus={() => update({ droneCycle: Math.round((droneCycle - 0.3) * 10) / 10 })}
          onPlus={() => update({ droneCycle: Math.round((droneCycle + 0.3) * 10) / 10 })}
          minusDisabled={droneCycle <= 2.5}
          plusDisabled={droneCycle >= 9}
        />
        <Stepper
          label="Volume"
          value={`${Math.round(droneVolume * 100)}%`}
          onMinus={() => update({ droneVolume: Math.round((droneVolume - 0.1) * 10) / 10 })}
          onPlus={() => update({ droneVolume: Math.round((droneVolume + 0.1) * 10) / 10 })}
          minusDisabled={droneVolume <= 0}
          plusDisabled={droneVolume >= 1}
        />
      </View>
      <View style={styles.hintRow}>
        <HeadphonesIcon color={colors.textDim} size={15} />
        <View style={{ flex: 1 }}>
          <Hint>Headphones keep the drone out of the microphone, so the tuner and graph hear only your violin.</Hint>
        </View>
      </View>
      {mine || !playing ? null : <Hint tone="warn">A lesson is using the tambura.</Hint>}
      {error ? <Hint tone="warn">{error}</Hint> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  playBtn: { height: 36, paddingHorizontal: 14 },
  info: { color: colors.textDim, fontSize: 12.5 },
  row: { gap: 8 },
  label: { color: colors.textFaint, fontSize: 11.5, letterSpacing: 0.6, textTransform: 'uppercase' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  steppers: { flexDirection: 'row', justifyContent: 'space-around', flexWrap: 'wrap', gap: 12 },
  hintRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
});
