import type { RecordingMeta, RecordingStore } from './recordingTypes';

export type { RecordingMeta } from './recordingTypes';

/** Web: takes live in memory for this browser tab only (nothing is uploaded). */
class MemoryRecordingStore implements RecordingStore {
  readonly location = 'this browser tab only (gone when you close it)';
  private items = new Map<string, { meta: RecordingMeta; samples: Float32Array }>();

  async list() {
    return [...this.items.values()].map((i) => i.meta).sort((a, b) => b.createdAt - a.createdAt);
  }

  async save(meta: RecordingMeta, samples: Float32Array) {
    this.items.set(meta.id, { meta, samples });
  }

  async load(id: string) {
    return this.items.get(id) ?? null;
  }

  async remove(id: string) {
    this.items.delete(id);
  }

  async rename(id: string, name: string) {
    const item = this.items.get(id);
    if (item) item.meta = { ...item.meta, name };
  }
}

export const recordingStore: RecordingStore = new MemoryRecordingStore();
