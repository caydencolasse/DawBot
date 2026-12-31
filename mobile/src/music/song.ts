// Turns saved ideas into notes on tracks: the one form that playback, WAV and MIDI export all use.
import type { BeatData, ChordsData, DrumRow, HumData, IdeaData, Note, Sound } from '../data/persist';
import { keyChords, keyName, snapToKey, voiceChords } from './theory.ts';

export type Track = { name: string; sound: Sound; notes: Note[]; duck?: boolean }; // duck: dips under every kick
export type Song = { bpm: number; beats: number; tracks: Track[] };

export const DRUM_ROWS: { id: DrumRow; label: string; pitch: number; velocity: number }[] = [
  { id: 'kick', label: 'Kick', pitch: 36, velocity: 112 },
  { id: 'snare', label: 'Snare', pitch: 38, velocity: 100 },
  { id: 'clap', label: 'Clap', pitch: 39, velocity: 96 },
  { id: 'hat', label: 'Hat', pitch: 42, velocity: 78 },
  { id: 'open', label: 'Open', pitch: 46, velocity: 76 },
  { id: 'perc', label: 'Perc', pitch: 47, velocity: 84 },
];

export function chordSong(d: ChordsData): Song {
  const chords = keyChords(d.root, d.mode);
  const notes = voiceChords(d.slots.map((s) => chords[s].pitches)).flatMap((v, bar) =>
    v.map((pitch, i) => ({ pitch, start: bar * 4, length: 4, velocity: i === 0 ? 88 : 80 })),
  );
  return { bpm: d.bpm, beats: d.slots.length * 4, tracks: [{ name: 'Chords', sound: d.sound, notes }] };
}

// Swing delays every second 16th: 0% is straight, 67% is a full triplet feel.
export const beatNotes = (pattern: BeatData['a'], swing: number, from = 0): Note[] =>
  DRUM_ROWS.flatMap((row) =>
    pattern[row.id].map((step) => ({
      pitch: row.pitch,
      start: from + step / 4 + (step % 2 ? (swing / 100) * 0.125 : 0),
      length: 0.2,
      velocity: Math.round(row.velocity * (row.id === 'hat' && step % 4 !== 2 ? 0.75 : 1)),
    })),
  );

export function beatSong(d: BeatData): Song {
  const both = Object.values(d.b).some((steps) => steps.length > 0);
  const notes = [...beatNotes(d.a, d.swing), ...(both ? beatNotes(d.b, d.swing, 4) : [])];
  return { bpm: d.bpm, beats: both ? 8 : 4, tracks: [{ name: 'Drums', sound: d.kit, notes }] };
}

// The sung notes in beats, starting on beat one, lined up and tuned as chosen. The raw timing stays saved.
export function humNotes(d: HumData): Note[] {
  if (!d.notes.length) return [];
  const from = d.notes[0].start;
  const perSecond = d.bpm / 60;
  const line = (beats: number) => (d.grid ? Math.round(beats / d.grid) * d.grid : beats);
  const out: Note[] = [];
  for (const n of d.notes) {
    const start = line((n.start - from) * perSecond);
    const end = Math.max(line((n.start - from + n.length) * perSecond), start + (d.grid || 0.05));
    const last = out[out.length - 1];
    if (last && last.start >= start) continue; // two notes landed on the same grid line: keep the first
    if (last && last.start + last.length > start) last.length = start - last.start;
    out.push({ pitch: d.snap ? snapToKey(n.pitch, d.root, d.mode) : n.pitch, start, length: end - start, velocity: n.velocity });
  }
  return out;
}

export function ideaSong(d: IdeaData): Song | null {
  switch (d.type) {
    case 'chords':
      return d.slots.length ? chordSong(d) : null;
    case 'beat':
      return Object.values(d.a).some((s) => s.length) || Object.values(d.b).some((s) => s.length) ? beatSong(d) : null;
    case 'hum': {
      const notes = humNotes(d);
      if (!notes.length) return null;
      const end = Math.max(...notes.map((n) => n.start + n.length));
      return { bpm: d.bpm, beats: Math.max(4, Math.ceil(end / 4 - 0.01) * 4), tracks: [{ name: 'Melody', sound: 'pluck', notes }] };
    }
    case 'midi':
      return { bpm: d.bpm, beats: d.beats, tracks: [{ name: 'Part', sound: d.sound, notes: d.notes }] };
    default:
      return null;
  }
}

const clock = (seconds: number) => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

// One line about an idea, shown under its title.
export function describe(d: IdeaData): string {
  switch (d.type) {
    case 'chords': {
      const chords = keyChords(d.root, d.mode);
      return `${d.slots.map((s) => chords[s].name).join(' ')} · ${d.bpm} BPM`;
    }
    case 'beat':
      return `${d.bpm} BPM · ${beatSong(d).beats / 4 === 1 ? '1 bar' : '2 bars'}`;
    case 'hum':
      return d.notes.length ? `${keyName(d.root, d.mode)} · ${d.bpm} BPM · ${d.notes.length} notes` : `Recording · ${clock(d.seconds)}`;
    case 'midi':
      return `${d.beats / 4} bars · ${d.bpm} BPM`;
    case 'clip':
      return [{ music: 'AI loop', sound: 'AI sound', library: 'Sample', youtube: 'YouTube sample' }[d.source], clock(d.seconds), d.bpm ? `${d.bpm} BPM` : ''].filter(Boolean).join(' · ');
    case 'note':
      return d.text.trim().replace(/\s+/g, ' ').slice(0, 120);
  }
}
