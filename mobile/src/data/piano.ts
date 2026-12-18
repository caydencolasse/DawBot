// One octave of note names drawn by <Piano>. No imports, so scripts/check-lessons.mjs can load it with plain Node.
export const WHITE_KEYS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
export const BLACK_KEYS = [['C♯', 10], ['D♯', 24.3], ['F♯', 52.9], ['G♯', 67.2], ['A♯', 81.5]] as const; // [note, left %]
