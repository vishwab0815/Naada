import * as Updates from 'expo-updates';
import { useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './theme';

/** Look again at most this often when the app comes back to the foreground. */
const RECHECK_MS = 10 * 60 * 1000;
let lastCheck = 0;

/** Downloads a newer version, if there is one, in the background. */
async function checkForUpdate(): Promise<void> {
  const now = Date.now();
  if (now - lastCheck < RECHECK_MS) return;
  lastCheck = now;
  try {
    const result = await Updates.checkForUpdateAsync();
    if (result.isAvailable) await Updates.fetchUpdateAsync();
  } catch {
    // Offline or the update server is unreachable: try again next time.
  }
}

/**
 * Over-the-air updates. expo-updates checks when the app starts; this also
 * checks when the app comes back to the foreground, and once a new version
 * has downloaded it offers to restart into it. Otherwise it is used the next
 * time the app starts.
 */
export function UpdateBanner() {
  return Platform.OS !== 'web' && Updates.isEnabled ? <Banner /> : null;
}

function Banner() {
  const { isUpdatePending } = Updates.useUpdates();
  const insets = useSafeAreaInsets();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    lastCheck = Date.now(); // expo-updates has just checked at launch
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void checkForUpdate();
    });
    return () => sub.remove();
  }, []);

  if (!isUpdatePending || dismissed) return null;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 8 }]}>
      <View style={styles.banner} accessibilityLiveRegion="polite">
        <Text style={styles.text}>A new version of Naada is ready.</Text>
        <Pressable onPress={() => setDismissed(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Update later">
          <Text style={styles.later}>Later</Text>
        </Pressable>
        <Pressable
          onPress={() => Updates.reloadAsync().catch(() => setDismissed(true))}
          style={styles.restart}
          accessibilityRole="button"
          accessibilityLabel="Restart to update"
        >
          <Text style={styles.restartText}>Restart</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, alignItems: 'center' },
  banner: {
    width: '100%',
    maxWidth: 520,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 9,
    paddingLeft: 16,
    paddingRight: 8,
    borderRadius: 18,
    backgroundColor: colors.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.accentDeep,
    elevation: 6,
  },
  text: { flex: 1, color: colors.text, fontSize: 14 },
  later: { color: colors.textDim, fontSize: 14 },
  restart: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 7, paddingHorizontal: 14 },
  restartText: { color: colors.bg, fontSize: 14, fontWeight: '700' },
});
