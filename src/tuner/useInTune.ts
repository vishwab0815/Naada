import * as Haptics from 'expo-haptics';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/** How long the pitch must stay inside the window before it counts. */
const SETTLE_MS = 300;

/**
 * Lock state machine: becomes locked once the pitch has stayed within
 * ±tolerance for SETTLE_MS, and unlocks only past a slightly wider window
 * (hysteresis) so it doesn't flicker at the edge.
 */
class InTuneLock {
  private locked = false;
  private enteredAt: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<() => void>();
  private haptics = true;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.locked;

  update(cents: number | null, live: boolean, tolerance: number, haptics: boolean): void {
    this.haptics = haptics;
    if (cents === null) {
      this.clearTimer();
      this.enteredAt = null;
      this.set(false);
      return;
    }
    if (!live) {
      // Holding the last reading after the bow stopped: keep the verdict.
      this.clearTimer();
      this.enteredAt = null;
      return;
    }
    const abs = Math.abs(cents);
    if (this.locked) {
      if (abs > tolerance + Math.max(0.5, tolerance * 0.5)) {
        this.enteredAt = null;
        this.set(false);
      }
      return;
    }
    if (abs <= tolerance) {
      if (this.enteredAt === null) {
        this.enteredAt = Date.now();
        this.clearTimer();
        this.timer = setTimeout(() => this.settle(), SETTLE_MS);
      }
    } else {
      this.enteredAt = null;
      this.clearTimer();
    }
  }

  dispose(): void {
    this.clearTimer();
    this.listeners.clear();
  }

  private settle(): void {
    this.timer = null;
    if (this.enteredAt === null || this.locked) return;
    this.set(true);
    if (this.haptics && Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
  }

  private set(locked: boolean): void {
    if (locked === this.locked) return;
    this.locked = locked;
    this.listeners.forEach((l) => l());
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

/** True while the string is held in tune; fires one success haptic per lock. */
export function useInTune(cents: number | null, live: boolean, tolerance: number, haptics: boolean): boolean {
  const [lock] = useState(() => new InTuneLock());
  useEffect(() => {
    lock.update(cents, live, tolerance, haptics);
  }, [lock, cents, live, tolerance, haptics]);
  useEffect(() => () => lock.dispose(), [lock]);
  return useSyncExternalStore(lock.subscribe, lock.getSnapshot, lock.getSnapshot);
}
