/**
 * Carnatic swaras: the 12 swarasthanas, their 16 names, just-intonation
 * targets, display in six scripts and a small notation parser.
 */

export type SwaraId =
  | 'S' | 'R1' | 'R2' | 'R3' | 'G1' | 'G2' | 'G3' | 'M1' | 'M2'
  | 'P' | 'D1' | 'D2' | 'D3' | 'N1' | 'N2' | 'N3';

export type SwaraLetter = 'S' | 'R' | 'G' | 'M' | 'P' | 'D' | 'N';

export type SwaraScript = 'latin' | 'tamil' | 'telugu' | 'kannada' | 'malayalam' | 'devanagari';

/** Semitones above Sa for every swara name (R2 = G1, R3 = G2, D2 = N1, D3 = N2). */
export const SWARA_SEMITONE: Record<SwaraId, number> = {
  S: 0, R1: 1, R2: 2, R3: 3, G1: 2, G2: 3, G3: 4, M1: 5, M2: 6,
  P: 7, D1: 8, D2: 9, D3: 10, N1: 9, N2: 10, N3: 11,
};

/** The usual name of each swarasthana when no raga says otherwise. */
export const DEFAULT_SWARA: readonly SwaraId[] = ['S', 'R1', 'R2', 'G2', 'G3', 'M1', 'M2', 'P', 'D1', 'D2', 'N2', 'N3'];

export const SWARA_FULL_NAME: Record<SwaraId, string> = {
  S: 'Shadjam',
  R1: 'Shuddha Rishabham',
  R2: 'Chatushruti Rishabham',
  R3: 'Shatshruti Rishabham',
  G1: 'Shuddha Gandharam',
  G2: 'Sadharana Gandharam',
  G3: 'Antara Gandharam',
  M1: 'Shuddha Madhyamam',
  M2: 'Prati Madhyamam',
  P: 'Panchamam',
  D1: 'Shuddha Dhaivatam',
  D2: 'Chatushruti Dhaivatam',
  D3: 'Shatshruti Dhaivatam',
  N1: 'Shuddha Nishadam',
  N2: 'Kaisiki Nishadam',
  N3: 'Kakali Nishadam',
};

/**
 * 5-limit just ratios for the 12 swarasthanas. Each one is a pure interval
 * from Sa or from Pa, so it sounds beatless against a Sa–Pa tambura:
 * R2 9/8 (fourth below Pa), G2 6/5, G3 5/4, M1 4/3, M2 45/32, D1 8/5,
 * D2 5/3, N2 9/5 (minor third above Pa), N3 15/8 (major third above Pa).
 */
export const JUST_RATIO: readonly (readonly [number, number])[] = [
  [1, 1], [16, 15], [9, 8], [6, 5], [5, 4], [4, 3], [45, 32], [3, 2], [8, 5], [5, 3], [9, 5], [15, 8],
];

export const JUST_CENTS: readonly number[] = JUST_RATIO.map(([n, d]) => 1200 * Math.log2(n / d));

export type Intonation = 'pure' | 'equal';

/** Cents above Sa of swarasthana `semitone` (0..11) for the chosen intonation. */
export function swaraCents(semitone: number, intonation: Intonation): number {
  const s = ((semitone % 12) + 12) % 12;
  const octave = Math.floor(semitone / 12);
  return 1200 * octave + (intonation === 'pure' ? JUST_CENTS[s] : s * 100);
}

export function swaraLetter(id: SwaraId): SwaraLetter {
  return id[0] as SwaraLetter;
}

/** 1, 2, 3 for R/G/D/N variants and M1/M2; 0 for Sa and Pa. */
export function swaraVariant(id: SwaraId): number {
  return id.length > 1 ? Number(id[1]) : 0;
}

const LETTERS: Record<SwaraScript, Record<SwaraLetter, string>> = {
  latin: { S: 'Sa', R: 'Ri', G: 'Ga', M: 'Ma', P: 'Pa', D: 'Dha', N: 'Ni' },
  tamil: { S: 'ஸ', R: 'ரி', G: 'க', M: 'ம', P: 'ப', D: 'த', N: 'நி' },
  telugu: { S: 'స', R: 'రి', G: 'గ', M: 'మ', P: 'ప', D: 'ద', N: 'ని' },
  kannada: { S: 'ಸ', R: 'ರಿ', G: 'ಗ', M: 'ಮ', P: 'ಪ', D: 'ದ', N: 'ನಿ' },
  malayalam: { S: 'സ', R: 'രി', G: 'ഗ', M: 'മ', P: 'പ', D: 'ധ', N: 'നി' },
  devanagari: { S: 'स', R: 'रि', G: 'ग', M: 'म', P: 'प', D: 'ध', N: 'नि' },
};

const LATIN_SHORT: Record<SwaraLetter, string> = { S: 'S', R: 'R', G: 'G', M: 'M', P: 'P', D: 'D', N: 'N' };

export const SCRIPT_LABEL: Record<SwaraScript, string> = {
  latin: 'Sa Ri Ga',
  tamil: 'தமிழ்',
  telugu: 'తెలుగు',
  kannada: 'ಕನ್ನಡ',
  malayalam: 'മലയാളം',
  devanagari: 'देवनागरी',
};

const SUBSCRIPT = ['', '₁', '₂', '₃'];

/**
 * Display parts of a swara: the syllable in the chosen script and the
 * variant number (shown as a subscript). `short` uses single Latin letters
 * (S R G M P D N) for dense notation.
 */
export function swaraParts(id: SwaraId, script: SwaraScript, short = false): { text: string; variant: string } {
  const letter = swaraLetter(id);
  const text = short && script === 'latin' ? LATIN_SHORT[letter] : LETTERS[script][letter];
  const v = swaraVariant(id);
  return { text, variant: v ? String(v) : '' };
}

/** Single-string label, e.g. "Ga₃". */
export function swaraLabel(id: SwaraId, script: SwaraScript, short = false): string {
  const p = swaraParts(id, script, short);
  return p.text + (p.variant ? SUBSCRIPT[Number(p.variant)] : '');
}

export const STHAYI_NAME: Record<number, string> = {
  [-2]: 'anumandra',
  [-1]: 'mandra',
  0: 'madhya',
  1: 'tara',
  2: 'atitara',
};

export function sthayiName(sthayi: number): string {
  return STHAYI_NAME[sthayi] ?? (sthayi < 0 ? 'anumandra' : 'atitara');
}

// ── Notation ────────────────────────────────────────────────────────────────

/** One position in an exercise: a swara to play, or a karvai (hold). */
export type NoteToken =
  | { kind: 'swara'; letter: SwaraLetter; variant: number | null; sthayi: number }
  | { kind: 'karvai' };

const LETTER_SET = new Set(['s', 'r', 'g', 'm', 'p', 'd', 'n']);

/**
 * Parses swara notation:
 * - letters s r g m p d n (any case), optionally with a variant: r1 g3 m2
 * - tara sthayi: a trailing apostrophe (s') or a dot above (ṡ); two for atitara
 * - mandra sthayi: a dot before or after (.n or n.); two for anumandra
 * - "," is a karvai (the previous swara is held for one more slot)
 * - bar lines (| and ||) and spaces are ignored
 * Returns null and the offending text if something cannot be read.
 */
export function parseNotation(text: string): { tokens: NoteToken[]; error: string | null } {
  const tokens: NoteToken[] = [];
  const src = text.normalize('NFD');
  let i = 0;
  let pendingMandra = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === ' ' || ch === '|' || ch === '\n' || ch === '\t' || ch === '-') {
      i++;
      continue;
    }
    if (ch === ',' || ch === ';') {
      // ";" is an old-style double karvai
      tokens.push({ kind: 'karvai' });
      if (ch === ';') tokens.push({ kind: 'karvai' });
      i++;
      continue;
    }
    if (ch === '.') {
      pendingMandra++;
      i++;
      continue;
    }
    const lower = ch.toLowerCase();
    if (!LETTER_SET.has(lower)) {
      return { tokens, error: `Can't read “${ch}”` };
    }
    i++;
    let variant: number | null = null;
    let sthayi = pendingMandra ? -pendingMandra : 0;
    pendingMandra = 0;
    while (i < src.length) {
      const c = src[i];
      if (c >= '1' && c <= '3' && variant === null) {
        variant = Number(c);
      } else if (c === "'" || c === '’' || c === '̇') {
        sthayi++;
      } else if (c === '̣') {
        sthayi--;
      } else if (c === '.' && (i + 1 >= src.length || !LETTER_SET.has(src[i + 1].toLowerCase()))) {
        // trailing dot: mandra (a dot followed by a letter belongs to that letter)
        sthayi--;
      } else {
        break;
      }
      i++;
    }
    const letter = lower.toUpperCase() as SwaraLetter;
    if ((letter === 'S' || letter === 'P') && variant !== null) {
      return { tokens, error: `${letter} has no variants` };
    }
    if (letter === 'M' && variant === 3) return { tokens, error: 'Ma has only M1 and M2' };
    tokens.push({ kind: 'swara', letter, variant, sthayi });
  }
  return { tokens, error: null };
}
