import { useCallback, useSyncExternalStore } from 'react';

interface Player {
  readonly playing: boolean;
  onChange(listener: (playing: boolean) => void): () => void;
}

/** Re-renders when the tambura or tala starts or stops. */
export function usePlaying(player: Player): boolean {
  const subscribe = useCallback((cb: () => void) => player.onChange(() => cb()), [player]);
  const get = useCallback(() => player.playing, [player]);
  return useSyncExternalStore(subscribe, get, get);
}
