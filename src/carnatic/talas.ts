/**
 * Carnatic talas: the suladi sapta talas in all five jatis (35 talas) and
 * the chapu talas, expanded into beats with their hand actions (kriyas).
 */

export type Jati = 'tisra' | 'chatusra' | 'khanda' | 'misra' | 'sankeerna';

export const JATI_COUNT: Record<Jati, number> = { tisra: 3, chatusra: 4, khanda: 5, misra: 7, sankeerna: 9 };

export const JATI_NAME: Record<Jati, string> = {
  tisra: 'Tisra',
  chatusra: 'Chatusra',
  khanda: 'Khanda',
  misra: 'Misra',
  sankeerna: 'Sankeerna',
};

/** Laghu (l), drutam (O), anudrutam (U). */
type Anga = 'l' | 'O' | 'U';

export type SuladiId = 'dhruva' | 'matya' | 'rupaka' | 'jhampa' | 'triputa' | 'ata' | 'eka';

const SULADI: Record<SuladiId, { name: string; angas: Anga[] }> = {
  dhruva: { name: 'Dhruva', angas: ['l', 'O', 'l', 'l'] },
  matya: { name: 'Matya', angas: ['l', 'O', 'l'] },
  rupaka: { name: 'Rupaka', angas: ['O', 'l'] },
  jhampa: { name: 'Jhampa', angas: ['l', 'U', 'O'] },
  triputa: { name: 'Triputa', angas: ['l', 'O', 'O'] },
  ata: { name: 'Ata', angas: ['l', 'l', 'O', 'O'] },
  eka: { name: 'Eka', angas: ['l'] },
};

export const SULADI_ORDER: SuladiId[] = ['dhruva', 'matya', 'rupaka', 'jhampa', 'triputa', 'ata', 'eka'];
export const JATI_ORDER: Jati[] = ['tisra', 'chatusra', 'khanda', 'misra', 'sankeerna'];

/** What the hand does on a beat. */
export type Kriya = 'clap' | 'wave' | 'finger' | 'rest';

export interface TalaBeat {
  kriya: Kriya;
  /** Finger count within a laghu (2, 3, …) for display; 0 otherwise. */
  count: number;
  /** True on the first beat of each anga / group (drawn with a divider). */
  angaStart: boolean;
}

export interface Tala {
  id: string;
  name: string;
  /** Short structure, e.g. "l₄ O O" or "3 + 2 + 2". */
  structure: string;
  beats: TalaBeat[];
}

function laghu(count: number): TalaBeat[] {
  const beats: TalaBeat[] = [{ kriya: 'clap', count: 0, angaStart: true }];
  for (let i = 2; i <= count; i++) beats.push({ kriya: 'finger', count: i, angaStart: false });
  return beats;
}

const DRUTAM: TalaBeat[] = [
  { kriya: 'clap', count: 0, angaStart: true },
  { kriya: 'wave', count: 0, angaStart: false },
];
const ANUDRUTAM: TalaBeat[] = [{ kriya: 'clap', count: 0, angaStart: true }];

const SUB = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];

export function suladiTala(id: SuladiId, jati: Jati): Tala {
  const def = SULADI[id];
  const n = JATI_COUNT[jati];
  const beats = def.angas.flatMap((a) => (a === 'l' ? laghu(n) : a === 'O' ? DRUTAM : ANUDRUTAM));
  const structure = def.angas.map((a) => (a === 'l' ? `l${SUB[n]}` : a)).join(' ');
  return { id: `${id}-${jati}`, name: `${JATI_NAME[jati]} jati ${def.name}`, structure, beats };
}

function chapu(id: string, name: string, groups: number[]): Tala {
  const beats: TalaBeat[] = [];
  for (const g of groups) {
    for (let i = 0; i < g; i++) beats.push({ kriya: i === 0 ? 'clap' : 'rest', count: 0, angaStart: i === 0 });
  }
  return { id, name, structure: groups.join(' + '), beats };
}

/** Talas shown first: what students actually meet. */
export const COMMON_TALAS: Tala[] = [
  { ...suladiTala('triputa', 'chatusra'), id: 'adi', name: 'Adi' },
  { ...suladiTala('rupaka', 'chatusra'), id: 'rupaka', name: 'Rupaka' },
  chapu('misra-chapu', 'Misra Chapu', [3, 2, 2]),
  chapu('khanda-chapu', 'Khanda Chapu', [2, 3]),
  { ...suladiTala('ata', 'khanda'), id: 'khanda-ata', name: 'Khanda Ata' },
  { ...suladiTala('jhampa', 'misra'), id: 'misra-jhampa', name: 'Misra Jhampa' },
  { ...suladiTala('triputa', 'tisra'), id: 'tisra-triputa', name: 'Tisra Triputa' },
  { ...suladiTala('eka', 'chatusra'), id: 'chatusra-eka', name: 'Chatusra Eka' },
];

export const SULADI_TALAS: Tala[] = SULADI_ORDER.flatMap((id) => JATI_ORDER.map((j) => suladiTala(id, j)));

export const EXTRA_CHAPU: Tala[] = [
  chapu('tisra-chapu', 'Tisra Chapu', [1, 2]),
  chapu('sankeerna-chapu', 'Sankeerna Chapu', [4, 5]),
];

const ALL = new Map<string, Tala>([...COMMON_TALAS, ...SULADI_TALAS, ...EXTRA_CHAPU].map((t) => [t.id, t]));

export function findTala(id: string): Tala {
  return ALL.get(id) ?? COMMON_TALAS[0];
}

export function allTalas(): Tala[] {
  return [...ALL.values()];
}

/** Kalam (speed): swaras per beat for 1st, 2nd and 3rd speed. */
export const KALAM_SUBDIVISIONS = { 1: 1, 2: 2, 3: 4 } as const;
export type Kalam = keyof typeof KALAM_SUBDIVISIONS;
