export interface RecordingMeta {
  id: string;
  name: string;
  /** ms since epoch. */
  createdAt: number;
  /** Seconds. */
  duration: number;
  sampleRate: number;
  /** Madhya Sa at the time of recording, for the pitch graph. */
  madhyaSa: number;
  ragaId: string | null;
  /** Lesson this take belongs to, if any. */
  exerciseId?: string;
}

export interface RecordingStore {
  list(): Promise<RecordingMeta[]>;
  save(meta: RecordingMeta, samples: Float32Array): Promise<void>;
  load(id: string): Promise<{ meta: RecordingMeta; samples: Float32Array } | null>;
  remove(id: string): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  /** Where takes are kept, for the privacy note. */
  readonly location: string;
}
