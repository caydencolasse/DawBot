// Keys, chords, and reading a key and tempo from notes. Runs in plain Node for scripts/check-music.mjs.
import type { Mode, Note } from '../data/persist';

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PITCH = [0, 2, 4, 5, 7, 9, 11];
export const ROOTS = {
  major: ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'],
  minor: ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'],
} as const;
export const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] } as const;

export const keyName = (root: number, mode: Mode) => `${ROOTS[mode][root]} ${mode}`;

export function parseKey(text: string): { root: number; mode: Mode } | null {
  const m = /^\s*([A-Ga-g])\s*([#♯b♭]?)\s*(major|maj|minor|min|m)?\s*$/.exec(text);
  if (!m) return null;
  const base = LETTER_PITCH[LETTERS.indexOf(m[1].toUpperCase())];
  const shift = m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0;
  return { root: (base + shift + 12) % 12, mode: m[3] && /^m(in|inor)?$/.test(m[3]) ? 'minor' : 'major' };
}

// The seven notes of a key, one per letter, so F minor reads A♭ and never G♯.
export function spellScale(root: number, mode: Mode): string[] {
  const first = LETTERS.indexOf(ROOTS[mode][root][0]);
  return SCALES[mode].map((step, i) => {
    const letter = (first + i) % 7;
    const off = ((((root + step - LETTER_PITCH[letter]) % 12) + 18) % 12) - 6;
    return LETTERS[letter] + (off > 0 ? '♯'.repeat(off) : '♭'.repeat(-off));
  });
}

const ROMAN = { major: ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'], minor: ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'] } as const;

// The seven triads that belong to a key.
export function keyChords(root: number, mode: Mode): { roman: string; name: string; pitches: number[] }[] {
  const names = spellScale(root, mode);
  const scale = SCALES[mode];
  return names.map((name, d) => {
    const pitches = [0, 2, 4].map((k) => (root + scale[(d + k) % 7]) % 12);
    const third = (pitches[1] - pitches[0] + 12) % 12;
    const fifth = (pitches[2] - pitches[0] + 12) % 12;
    return { roman: ROMAN[mode][d], name: name + (third === 4 ? '' : fifth === 6 ? 'dim' : 'm'), pitches };
  });
}

// Puts each chord close to the one before it, like a player would, with its root in the bass.
export function voiceChords(chords: number[][]): number[][] {
  let centre = 63;
  return chords.map((pitches) => {
    let best: number[] = [];
    let bestGap = Infinity;
    for (let turn = 0; turn < 3; turn++) {
      for (const octave of [48, 60]) {
        const v = [0, 1, 2].map((k) => pitches[(turn + k) % 3] + octave);
        while (v[1] < v[0]) v[1] += 12;
        while (v[2] < v[1]) v[2] += 12;
        const gap = Math.abs((v[0] + v[1] + v[2]) / 3 - centre) + (v[0] < 54 || v[2] > 77 ? 12 : 0);
        if (gap < bestGap) [best, bestGap] = [v, gap];
      }
    }
    centre = (best[0] + best[1] + best[2] + 63) / 4;
    return [pitches[0] + (pitches[0] < 4 ? 48 : 36), ...best];
  });
}

// Common next chords in each key type, strongest first.
const NEXT = {
  major: [[4, 5, 3], [4, 6, 3], [5, 3, 1], [4, 0, 1], [0, 5, 3], [3, 1, 4], [0, 2, 5]],
  minor: [[5, 6, 3], [4, 0, 6], [5, 3, 6], [6, 4, 0], [0, 5, 2], [2, 6, 3], [0, 2, 5]],
};
export function suggestNext(degrees: number[], mode: Mode): number {
  if (!degrees.length) return 0;
  const options = NEXT[mode][degrees[degrees.length - 1]];
  return options.find((d) => !degrees.includes(d)) ?? options.find((d) => d !== degrees[degrees.length - 2]) ?? options[0];
}

// Which key fits best: Krumhansl and Kessler's ratings of how well each note sits in a key.
const PROFILE = {
  major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
};
export function estimateKey(notes: Pick<Note, 'pitch' | 'length'>[]): { root: number; mode: Mode } {
  const weight = new Array<number>(12).fill(0);
  for (const n of notes) weight[((n.pitch % 12) + 12) % 12] += Math.min(n.length, 2);
  const mean = weight.reduce((a, b) => a + b, 0) / 12;
  let best: { root: number; mode: Mode } = { root: 0, mode: 'major' };
  let top = -Infinity;
  for (const mode of ['major', 'minor'] as const) {
    const p = PROFILE[mode];
    const pMean = p.reduce((a, b) => a + b, 0) / 12;
    const size = Math.sqrt(p.reduce((a, b) => a + (b - pMean) ** 2, 0));
    for (let root = 0; root < 12; root++) {
      let fit = 0;
      for (let i = 0; i < 12; i++) fit += (weight[(i + root) % 12] - mean) * (p[i] - pMean);
      if (fit / size > top + 1e-9) [best, top] = [{ root, mode }, fit / size];
    }
  }
  return best;
}

// Which tempo puts the note starts (in seconds) closest to the beat. Null when there is too little to go on.
export function estimateTempo(starts: number[]): number | null {
  if (starts.length < 4) return null;
  const from = starts[0];
  let best = null;
  let top = Infinity;
  for (let bpm = 65; bpm <= 160; bpm++) {
    let off = 0;
    for (const s of starts) {
      const beats = ((s - from) * bpm) / 60;
      // Landing on a whole beat is better evidence than on a half or a quarter of one.
      off += Math.min(
        Math.abs(beats - Math.round(beats)),
        Math.abs(beats - Math.round(beats * 2) / 2) + 0.06,
        Math.abs(beats - Math.round(beats * 4) / 4) + 0.13,
      );
    }
    const score = off / starts.length + 0.05 * Math.abs(Math.log2(bpm / 105));
    if (score < top) [best, top] = [bpm, score];
  }
  return best;
}

export function snapToKey(pitch: number, root: number, mode: Mode): number {
  const scale = SCALES[mode] as readonly number[];
  for (const d of [0, -1, 1]) if (scale.includes((((pitch + d - root) % 12) + 12) % 12)) return pitch + d;
  return pitch;
}

const SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const pitchName = (pitch: number) => `${SHARP[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
// "E" or "G♯" on the piano to a MIDI number in the octave from middle C.
export const pitchOf = (name: string) => 60 + SHARP.indexOf(name);
