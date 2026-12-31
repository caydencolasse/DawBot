// Hum to notes: finds the sung pitch over time (YIN) and groups it into notes. Runs on the phone, no AI service involved.
import type { Note } from '../data/persist';

export const RATE = 16000;
const WINDOW = 1024;
const HOP = 160; // 10 ms
const EVERY = 2; // pitch is measured every 20 ms, loudness every 10
const MIN_TAU = Math.floor(RATE / 1000); // highest pitch looked for: 1000 Hz
const MAX_TAU = Math.ceil(RATE / 70); // lowest: 70 Hz

// The first clear repeat in the sound is its pitch, so the search stops there. d is scratch space.
function pitchAt(x: Float32Array, at: number, d: Float32Array): number | null {
  let sum = 0;
  let dip = 0;
  d[0] = 1;
  for (let tau = 1; tau <= MAX_TAU; tau++) {
    let diff = 0;
    for (let i = at, end = at + WINDOW; i < end; i += 4) {
      const e = x[i] - x[i + tau];
      diff += e * e;
    }
    sum += diff;
    d[tau] = sum > 0 ? (diff * tau) / sum : 1;
    if (dip && d[tau] >= d[dip]) break;
    if (dip || (tau >= MIN_TAU && d[tau] < 0.18)) dip = tau;
  }
  if (!dip || dip >= MAX_TAU) return null;
  const a = d[dip - 1], b = d[dip], c = d[dip + 1];
  const bend = a - 2 * b + c;
  const exact = dip + (bend > 0 ? (a - c) / (2 * bend) : 0);
  return 69 + 12 * Math.log2(RATE / exact / 440);
}

const median = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1];

// samples: mono Float32Array at RATE. Returns [{ start, length, pitch, velocity }] in seconds and MIDI numbers.
export async function humToNotes(samples: Float32Array): Promise<Note[]> {
  const x = new Float32Array(samples.length + WINDOW + MAX_TAU);
  x.set(samples);
  const count = Math.floor(samples.length / HOP);
  const loud = new Float32Array(count);
  for (let f = 0; f < count; f++) {
    let e = 0;
    for (let i = 0; i < HOP * 2; i++) e += x[f * HOP + i] ** 2;
    loud[f] = Math.sqrt(e / (HOP * 2));
  }
  const peak = [...loud].sort((a, b) => a - b)[Math.floor(count * 0.95)] || 0;
  if (peak < 0.003) return [];
  const gate = Math.max(0.002, peak * 0.12);

  const raw: (number | null)[] = new Array(count).fill(null);
  const d = new Float32Array(MAX_TAU + 1);
  for (let f = 0; f < count; f++) {
    if (loud[f] >= gate) raw[f] = f % EVERY && raw[f - 1] !== null ? raw[f - 1] : pitchAt(x, f * HOP, d);
    if (f % 100 === 99) await new Promise((r) => setTimeout(r, 0)); // keep the screen moving meanwhile
  }
  // Drop one-off jumps (usually octave slips).
  const pitch = raw.map((p, f) => {
    if (p === null) return null;
    const near = raw.slice(Math.max(0, f - 3), f + 4).filter((v): v is number => v !== null);
    return near.length >= 3 ? median(near) : null;
  });

  const notes: Note[] = [];
  let from = -1;
  let held: number[] = [];
  let silent = 0;
  const finish = (to: number) => {
    if (from >= 0 && to - from >= 8) {
      const level = Math.max(...loud.slice(from, to));
      notes.push({
        start: (from * HOP) / RATE,
        length: ((to - from) * HOP) / RATE,
        pitch: Math.round(median(held)),
        velocity: Math.max(30, Math.min(120, Math.round(50 + 70 * Math.min(1, level / (peak * 1.2))))),
      });
    }
    from = -1;
    held = [];
    silent = 0;
  };
  for (let f = 0; f < count; f++) {
    const p = pitch[f];
    if (p === null) {
      if (from >= 0 && ++silent >= 4) finish(f - 3);
      continue;
    }
    silent = 0;
    if (from >= 0) {
      const centre = median(held.slice(-25));
      const ahead = pitch.slice(f, f + 6);
      const moved = ahead.length === 6 && ahead.every((v) => v !== null && Math.abs(v - centre) > 0.65);
      // The same note sung again: a clear dip in level, then louder.
      const hitAgain = f - from > 10 && f > 6 && f + 4 < count && loud[f] < loud[f - 6] * 0.5 && loud[f] < loud[f + 4] * 0.6;
      if (moved || hitAgain) finish(f);
    }
    if (from < 0) from = f;
    held.push(p);
  }
  finish(count);
  return notes;
}
