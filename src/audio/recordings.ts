import { Directory, File, Paths } from 'expo-file-system';
import type { RecordingMeta, RecordingStore } from './recordingTypes';
import { decodeWav, encodeWav } from './wav';

export type { RecordingMeta } from './recordingTypes';

/** Native: WAV files plus a JSON index in the app's private documents folder. */
class FileRecordingStore implements RecordingStore {
  readonly location = 'this device (app storage)';
  private dir = new Directory(Paths.document, 'recordings');
  private index = new File(Paths.document, 'recordings', 'index.json');

  private ensure(): void {
    if (!this.dir.exists) this.dir.create({ intermediates: true, idempotent: true });
  }

  private async readIndex(): Promise<RecordingMeta[]> {
    this.ensure();
    if (!this.index.exists) return [];
    try {
      const parsed = JSON.parse(await this.index.text());
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private async writeIndex(items: RecordingMeta[]): Promise<void> {
    this.ensure();
    if (!this.index.exists) this.index.create();
    await this.index.write(JSON.stringify(items));
  }

  private file(id: string): File {
    return new File(Paths.document, 'recordings', `${id}.wav`);
  }

  async list(): Promise<RecordingMeta[]> {
    const items = await this.readIndex();
    return items.filter((m) => this.file(m.id).exists).sort((a, b) => b.createdAt - a.createdAt);
  }

  async save(meta: RecordingMeta, samples: Float32Array): Promise<void> {
    this.ensure();
    const f = this.file(meta.id);
    if (!f.exists) f.create();
    await f.write(encodeWav(samples, meta.sampleRate));
    const items = (await this.readIndex()).filter((m) => m.id !== meta.id);
    await this.writeIndex([meta, ...items]);
  }

  async load(id: string) {
    const meta = (await this.readIndex()).find((m) => m.id === id);
    const f = this.file(id);
    if (!meta || !f.exists) return null;
    const { samples } = decodeWav(await f.bytes());
    return { meta, samples };
  }

  async remove(id: string): Promise<void> {
    const f = this.file(id);
    if (f.exists) f.delete();
    await this.writeIndex((await this.readIndex()).filter((m) => m.id !== id));
  }

  async rename(id: string, name: string): Promise<void> {
    await this.writeIndex((await this.readIndex()).map((m) => (m.id === id ? { ...m, name } : m)));
  }
}

export const recordingStore: RecordingStore = new FileRecordingStore();
