// Hum to notes: finds the sung pitch over time (YIN) and groups it into notes. No AI service involved.
export const RATE = 16000;
const WINDOW = 1024;
const HOP = 160; // 10 ms
const MIN_TAU = Math.floor(RATE / 1000); // highest pitch looked for: 1000 Hz
const MAX_TAU = Math.ceil(RATE / 70); // lowest: 70 Hz

function pitchAt(x, at, d) {
  let sum = 0;
  d[0] = 1;
  for (let tau = 1; tau <= MAX_TAU; tau++) {
    let diff = 0;
    for (let i = 0; i < WINDOW; i += 2) {
      const e = x[at + i] - x[at + i + tau];
      diff += e * e;
    }
    sum += diff;
    d[tau] = sum > 0 ? (diff * tau) / sum : 1;
  }
  for (let tau = MIN_TAU; tau < MAX_TAU; tau++) {
    if (d[tau] >= 0.18) continue;
    while (tau + 1 < MAX_TAU && d[tau + 1] < d[tau]) tau++;
    const a = d[tau - 1], b = d[tau], c = d[tau + 1];
    const bend = a - 2 * b + c;
    const exact = tau + (bend > 0 ? (a - c) / (2 * bend) : 0);
    return 69 + 12 * Math.log2(RATE / exact / 440);
  }
  return null;
}

const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

// samples: mono Float32Array at RATE. Returns [{ start, length, pitch, velocity }] in seconds and MIDI numbers.
export async function humToNotes(samples) {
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

  const raw = new Array(count).fill(null);
  const d = new Float32Array(MAX_TAU + 1);
  for (let f = 0; f < count; f++) {
    if (loud[f] >= gate) raw[f] = pitchAt(x, f * HOP, d);
    if (f % 100 === 99) await new Promise(setImmediate); // keep serving other people meanwhile
  }
  // Drop one-off jumps (usually octave slips).
  const pitch = raw.map((p, f) => {
    if (p === null) return null;
    const near = raw.slice(Math.max(0, f - 3), f + 4).filter((v) => v !== null);
    return near.length >= 3 ? median(near) : null;
  });

  const notes = [];
  let from = -1;
  let held = [];
  let silent = 0;
  const finish = (to) => {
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
