// Checks for humming to MIDI. Run with `npm run test:hum`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RATE, humToNotes } from '../src/music/hum.ts';
import { toWav } from '../src/music/synth.ts';
import { readWav, resample } from '../src/music/wav.ts';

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

test('reads the WAV files the phone and the synth write, and finds the same notes after resampling', async () => {
  const line = sing([[null, 0.2], [57, 0.5], [64, 0.5], [null, 0.2]]);
  const at48 = resample(line, RATE, 48000);
  const wav = new DataView(new ArrayBuffer(44 + 8 + at48.length * 2));
  const ascii = (at, s) => [...s].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, 'RIFF'); ascii(8, 'WAVEfmt ');
  wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, 48000, true); wav.setUint16(34, 16, true);
  ascii(36, 'JUNK'); // an extra block before the audio, as some phones write
  ascii(44, 'data'); wav.setUint32(48, 0, true); // size never filled in: the recording was cut off
  at48.forEach((v, i) => { if (52 + i * 2 < wav.byteLength) wav.setInt16(52 + i * 2, v * 32767, true); });
  const read = readWav(new Uint8Array(wav.buffer));
  assert.equal(read.rate, 48000);
  assert.deepEqual((await humToNotes(resample(read.samples, read.rate, RATE))).map((n) => n.pitch), [57, 64]);
  const back = readWav(toWav(new Float32Array(100).fill(0.5)));
  assert.ok(Math.abs(back.samples[50] - 0.5) < 0.001);
  assert.throws(() => readWav(new Uint8Array(100)));
});
test('a full minute is quick enough for a phone', async () => {
  const long = sing(Array.from({ length: 100 }, (_, i) => [48 + (i % 12), 0.6]));
  const t = performance.now();
  await humToNotes(long);
  assert.ok(performance.now() - t < 3000, `took ${performance.now() - t} ms`);
});
