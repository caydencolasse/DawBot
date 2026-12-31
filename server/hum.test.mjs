import test from 'node:test';
import assert from 'node:assert/strict';
import { RATE, humToNotes } from './hum.mjs';

// A voice-like tone: harmonics, vibrato, soft attack and a little breath noise.
function sing(list, { vibrato = 0.25, noise = 0.003 } = {}) {
  const out = [];
  let phase = 0;
  let seed = 1;
  for (const [midi, seconds] of list) {
    const n = Math.round(seconds * RATE);
    for (let i = 0; i < n; i++) {
      seed = (seed * 16807) % 2147483647;
      const hiss = (seed / 2147483647 - 0.5) * 2 * noise;
      if (midi === null) { out.push(hiss); continue; }
      const t = i / RATE;
      phase += (2 * Math.PI * 440 * 2 ** ((midi - 69 + vibrato * Math.sin(2 * Math.PI * 5.5 * t)) / 12)) / RATE;
      const level = Math.min(1, t / 0.03, (n - i) / (0.03 * RATE));
      out.push(0.2 * level * (Math.sin(phase) + 0.6 * Math.sin(2 * phase) + 0.35 * Math.sin(3 * phase)) + hiss);
    }
  }
  return Float32Array.from(out);
}

test('finds the notes, timing and pitch of a hummed line', async () => {
  const notes = await humToNotes(sing([[null, 0.3], [57, 0.4], [60, 0.4], [64, 0.4], [null, 0.3], [62, 0.8], [null, 0.2]]));
  assert.deepEqual(notes.map((n) => n.pitch), [57, 60, 64, 62]);
  [0.3, 0.7, 1.1, 1.8].forEach((at, i) => assert.ok(Math.abs(notes[i].start - at) < 0.06, `note ${i} starts near ${at}, got ${notes[i].start}`));
  assert.ok(Math.abs(notes[3].length - 0.8) < 0.1);
});
test('low and high voices do not slip an octave', async () => {
  for (const base of [41, 48, 60, 72, 79]) assert.deepEqual((await humToNotes(sing([[base, 0.5], [base + 2, 0.5]]))).map((n) => n.pitch), [base, base + 2], `from ${base}`);
});
test('the same note sung twice is two notes, and silence or hiss is none', async () => {
  assert.deepEqual((await humToNotes(sing([[60, 0.4], [60, 0.4]]))).map((n) => n.pitch), [60, 60]);
  assert.deepEqual(await humToNotes(new Float32Array(RATE)), []);
  assert.deepEqual(await humToNotes(sing([[null, 1]], { noise: 0.05 })), []);
  assert.deepEqual(await humToNotes(new Float32Array(0)), []);
});
