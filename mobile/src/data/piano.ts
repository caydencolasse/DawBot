// One octave of note names drawn by <Piano>. No imports, so scripts/check-lessons.mjs can load it with plain Node.
export const WHITE_KEYS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
export const BLACK_KEYS = [['C♯', 9.8], ['D♯', 24.1], ['F♯', 52.6], ['G♯', 66.9], ['A♯', 81.2]] as const; // [note, left %]
