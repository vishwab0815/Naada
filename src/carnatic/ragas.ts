import { DEFAULT_SWARA, SWARA_SEMITONE, type SwaraId } from './swaras';

export interface Raga {
  id: string;
  name: string;
  /** Melakarta number (1–72) for a mela, or its parent mela for a janya. */
  mela: number;
  isMela: boolean;
  /** Ascent and descent within one octave, written low → high / high → low. */
  arohanam: SwaraId[];
  avarohanam: SwaraId[];
  /** Other names people use (for search). */
  aliases?: string[];
}

/** The 72 melakarta names, in order (1 = Kanakangi … 72 = Rasikapriya). */
export const MELA_NAMES = [
  'Kanakangi', 'Ratnangi', 'Ganamurti', 'Vanaspati', 'Manavati', 'Tanarupi',
  'Senavati', 'Hanumatodi', 'Dhenuka', 'Natakapriya', 'Kokilapriya', 'Rupavati',
  'Gayakapriya', 'Vakulabharanam', 'Mayamalavagowla', 'Chakravakam', 'Suryakantam', 'Hatakambari',
  'Jhankaradhvani', 'Natabhairavi', 'Keeravani', 'Kharaharapriya', 'Gourimanohari', 'Varunapriya',
  'Mararanjani', 'Charukesi', 'Sarasangi', 'Harikambhoji', 'Dheerasankarabharanam', 'Naganandini',
  'Yagapriya', 'Ragavardhini', 'Gangeyabhushani', 'Vagadheeswari', 'Shulini', 'Chalanata',
  'Salagam', 'Jalarnavam', 'Jhalavarali', 'Navaneetam', 'Pavani', 'Raghupriya',
  'Gavambodhi', 'Bhavapriya', 'Shubhapantuvarali', 'Shadvidamargini', 'Suvarnangi', 'Divyamani',
  'Dhavalambari', 'Namanarayani', 'Kamavardhini', 'Ramapriya', 'Gamanashrama', 'Vishwambari',
  'Shamalangi', 'Shanmukhapriya', 'Simhendramadhyamam', 'Hemavati', 'Dharmavati', 'Neetimati',
  'Kantamani', 'Rishabhapriya', 'Latangi', 'Vachaspati', 'Mechakalyani', 'Chitrambari',
  'Sucharitra', 'Jyotiswarupini', 'Dhatuvardhani', 'Nasikabhushani', 'Kosalam', 'Rasikapriya',
] as const;

const MELA_ALIASES: Record<number, string[]> = {
  8: ['Todi', 'Thodi'],
  15: ['Mayamalavagaula', 'Malavagowla'],
  29: ['Shankarabharanam', 'Sankarabharanam', 'Dhirasankarabharanam'],
  51: ['Pantuvarali', 'Kamavardhani'],
  65: ['Kalyani'],
};

/** The six chakras (R/G pairs) and six D/N pairs, in melakarta order. */
const RG: [SwaraId, SwaraId][] = [['R1', 'G1'], ['R1', 'G2'], ['R1', 'G3'], ['R2', 'G2'], ['R2', 'G3'], ['R3', 'G3']];
const DN: [SwaraId, SwaraId][] = [['D1', 'N1'], ['D1', 'N2'], ['D1', 'N3'], ['D2', 'N2'], ['D2', 'N3'], ['D3', 'N3']];

export const CHAKRA_NAMES = ['Indu', 'Netra', 'Agni', 'Veda', 'Bana', 'Rutu', 'Rishi', 'Vasu', 'Brahma', 'Disi', 'Rudra', 'Aditya'];

/** Scale of melakarta `n` (1–72), from the Katapayadi/chakra structure. */
export function melaScale(n: number): SwaraId[] {
  if (!Number.isInteger(n) || n < 1 || n > 72) throw new RangeError(`No melakarta ${n}`);
  const i = (n - 1) % 36;
  const [r, g] = RG[Math.floor(i / 6)];
  const [d, nn] = DN[i % 6];
  const m: SwaraId = n <= 36 ? 'M1' : 'M2';
  return ['S', r, g, m, 'P', d, nn];
}

export function chakraOf(n: number): string {
  return CHAKRA_NAMES[Math.floor((n - 1) / 6)];
}

function mela(n: number): Raga {
  const scale = melaScale(n);
  return {
    id: `mela-${n}`,
    name: MELA_NAMES[n - 1],
    mela: n,
    isMela: true,
    arohanam: [...scale, 'S'],
    avarohanam: ['S', ...[...scale].reverse()],
    aliases: MELA_ALIASES[n],
  };
}

const s = (text: string) => text.split(' ') as SwaraId[];

function janya(id: string, name: string, parent: number, aro: string, avaro: string, aliases?: string[]): Raga {
  return { id, name, mela: parent, isMela: false, arohanam: s(aro), avarohanam: s(avaro), aliases };
}

/** Common janya ragas (beginner and concert repertoire). */
export const JANYAS: Raga[] = [
  janya('mohanam', 'Mohanam', 28, 'S R2 G3 P D2 S', 'S D2 P G3 R2 S'),
  janya('hamsadhwani', 'Hamsadhwani', 29, 'S R2 G3 P N3 S', 'S N3 P G3 R2 S'),
  janya('hindolam', 'Hindolam', 20, 'S G2 M1 D1 N2 S', 'S N2 D1 M1 G2 S'),
  janya('shuddha-saveri', 'Shuddha Saveri', 29, 'S R2 M1 P D2 S', 'S D2 P M1 R2 S'),
  janya('madhyamavati', 'Madhyamavati', 22, 'S R2 M1 P N2 S', 'S N2 P M1 R2 S'),
  janya('abhogi', 'Abhogi', 22, 'S R2 G2 M1 D2 S', 'S D2 M1 G2 R2 S'),
  janya('shriranjani', 'Shriranjani', 22, 'S R2 G2 M1 D2 N2 S', 'S N2 D2 M1 G2 R2 S', ['Sriranjani']),
  janya('malahari', 'Malahari', 15, 'S R1 M1 P D1 S', 'S D1 P M1 G3 R1 S'),
  janya('saveri', 'Saveri', 15, 'S R1 M1 P D1 S', 'S N3 D1 P M1 G3 R1 S'),
  janya('bowli', 'Bowli', 15, 'S R1 G3 P D1 S', 'S N3 D1 P G3 R1 S', ['Bauli']),
  janya('lalitha', 'Lalitha', 15, 'S R1 G3 M1 D1 N3 S', 'S N3 D1 M1 G3 R1 S'),
  janya('bilahari', 'Bilahari', 29, 'S R2 G3 P D2 S', 'S N3 D2 P M1 G3 R2 S'),
  janya('arabhi', 'Arabhi', 29, 'S R2 M1 P D2 S', 'S N3 D2 P M1 G3 R2 S'),
  janya('kadanakuthuhalam', 'Kadanakuthuhalam', 29, 'S R2 M1 D2 N3 G3 P S', 'S N3 D2 P M1 G3 R2 S'),
  janya('hamsanandi', 'Hamsanandi', 53, 'S R1 G3 M2 D2 N3 S', 'S N3 D2 M2 G3 R1 S'),
  janya('revati', 'Revati', 2, 'S R1 M1 P N2 S', 'S N2 P M1 R1 S'),
  janya('shivaranjani', 'Shivaranjani', 22, 'S R2 G2 P D2 S', 'S D2 P G2 R2 S'),
  janya('amritavarshini', 'Amritavarshini', 66, 'S G3 M2 P N3 S', 'S N3 P M2 G3 S'),
  janya('valaji', 'Valaji', 28, 'S G3 P D2 N2 S', 'S N2 D2 P G3 S'),
  janya('bhupalam', 'Bhupalam', 8, 'S R1 G2 P D1 S', 'S D1 P G2 R1 S', ['Bhoopalam']),
  janya('shuddha-dhanyasi', 'Shuddha Dhanyasi', 22, 'S G2 M1 P N2 S', 'S N2 P M1 G2 S', ['Udayaravichandrika']),
  janya('gambhiranata', 'Gambhiranata', 36, 'S G3 M1 P N3 S', 'S N3 P M1 G3 S'),
  janya('kedaragowla', 'Kedaragowla', 28, 'S R2 M1 P N2 S', 'S N2 D2 P M1 G3 R2 S'),
  janya('kambhoji', 'Kambhoji', 28, 'S R2 G3 M1 P D2 S', 'S N2 D2 P M1 G3 R2 S'),
  janya('sama', 'Sama', 28, 'S R2 M1 P D2 S', 'S D2 P M1 G3 R2 S'),
  janya('vasantha', 'Vasantha', 17, 'S M1 G3 M1 D2 N3 S', 'S N3 D2 M1 G3 R1 S'),
  janya('kalyana-vasantham', 'Kalyana Vasantham', 21, 'S G2 M1 D1 N3 S', 'S N3 D1 P M1 G2 R2 S'),
  janya('nalinakanti', 'Nalinakanti', 27, 'S G3 R2 M1 P N3 S', 'S N3 P M1 G3 R2 S'),
  janya('andolika', 'Andolika', 22, 'S R2 M1 P N2 S', 'S N2 D2 M1 R2 S'),
];

export const MELAKARTAS: Raga[] = Array.from({ length: 72 }, (_, i) => mela(i + 1));

export const ALL_RAGAS: Raga[] = [...MELAKARTAS, ...JANYAS];

const BY_ID = new Map(ALL_RAGAS.map((r) => [r.id, r]));

export function findRaga(id: string | null | undefined): Raga | null {
  return id ? BY_ID.get(id) ?? null : null;
}

/** Swaras used anywhere in the raga, by name, ordered by pitch. */
export function ragaSwaras(r: Raga): SwaraId[] {
  const set = new Set<SwaraId>([...r.arohanam, ...r.avarohanam]);
  return [...set].sort((a, b) => SWARA_SEMITONE[a] - SWARA_SEMITONE[b]);
}

/**
 * Name to use for each of the 12 swarasthanas: the raga's own names where
 * it has them (G1 rather than R2 in Kanakangi), the usual names elsewhere.
 * `inRaga[semitone]` tells whether the swarasthana belongs to the raga.
 */
export function swaraNaming(r: Raga | null): { names: SwaraId[]; inRaga: boolean[] } {
  const names = [...DEFAULT_SWARA];
  const inRaga = new Array<boolean>(12).fill(r === null);
  if (r) {
    for (const id of ragaSwaras(r)) {
      const st = SWARA_SEMITONE[id];
      names[st] = id;
      inRaga[st] = true;
    }
  }
  return { names, inRaga };
}

export function searchRagas(query: string): Raga[] {
  const q = query.trim().toLowerCase();
  if (!q) return ALL_RAGAS;
  const num = Number(q);
  if (Number.isInteger(num) && num >= 1 && num <= 72) {
    return ALL_RAGAS.filter((r) => r.mela === num);
  }
  return ALL_RAGAS.filter(
    (r) => r.name.toLowerCase().includes(q) || r.aliases?.some((a) => a.toLowerCase().includes(q)),
  );
}
