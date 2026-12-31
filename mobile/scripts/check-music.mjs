// Checks for the music engine: theory, songs, MIDI and WAV files. Run with `npm run test:music`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateKey, estimateTempo, keyChords, keyName, parseKey, pitchOf, snapToKey, spellScale, suggestNext, voiceChords } from '../src/music/theory.ts';
import { beatSong, chordSong, describe, humNotes, ideaSong } from '../src/music/song.ts';
import { songToMidi } from '../src/music/midi.ts';
import { RATE, renderSong, toWav, wavPeaks } from '../src/music/synth.ts';
import { zip } from '../src/music/zip.ts';

const names = (root, mode) => keyChords(root, mode).map((c) => c.name);
const EMPTY = { kick: [], snare: [], clap: [], hat: [], open: [], perc: [] };
const beat = (a, b = {}) => ({ type: 'beat', bpm: 120, swing: 0, kit: 'club', a: { ...EMPTY, ...a }, b: { ...EMPTY, ...b } });
const noWait = async () => {};

test('chords in a key are named the way a musician writes them', () => {
  assert.deepEqual(names(5, 'minor'), ['Fm', 'Gdim', 'A♭', 'B♭m', 'Cm', 'D♭', 'E♭']);
  assert.deepEqual(names(0, 'major'), ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim']);
  assert.deepEqual(names(4, 'minor'), ['Em', 'F♯dim', 'G', 'Am', 'Bm', 'C', 'D']);
});

test('every key uses each letter once', () => {
  for (const mode of ['major', 'minor'])
    for (let root = 0; root < 12; root++) {
      const scale = spellScale(root, mode);
      assert.equal(new Set(scale.map((n) => n[0])).size, 7, `${keyName(root, mode)}: ${scale}`);
      assert.ok(scale.every((n) => n.length <= 2), `${keyName(root, mode)} needs no double sharps or flats: ${scale}`);
    }
});

test('typed keys are understood', () => {
  assert.deepEqual(parseKey('F minor'), { root: 5, mode: 'minor' });
  assert.deepEqual(parseKey('Bb'), { root: 10, mode: 'major' });
  assert.deepEqual(parseKey('c#m'), { root: 1, mode: 'minor' });
  assert.equal(parseKey('H major'), null);
  for (const mode of ['major', 'minor']) for (let root = 0; root < 12; root++) assert.deepEqual(parseKey(keyName(root, mode)), { root, mode });
});

test('chords are voiced close together with the root in the bass', () => {
  const voiced = voiceChords([0, 5, 2, 6].map((d) => keyChords(5, 'minor')[d].pitches));
  voiced.forEach((v, i) => {
    assert.equal(v[0] % 12, keyChords(5, 'minor')[[0, 5, 2, 6][i]].pitches[0]);
    assert.ok(v[0] < v[1] && v[3] <= 80 && v[0] >= 36, String(v));
    if (i) assert.ok(Math.abs(v[2] - voiced[i - 1][2]) <= 5, 'the middle of the hand barely moves');
  });
});

test('a suggestion always fits the key and changes the chord', () => {
  for (const mode of ['major', 'minor'])
    for (let a = 0; a < 7; a++) for (let b = 0; b < 7; b++) {
      const next = suggestNext([a, b], mode);
      assert.ok(next >= 0 && next < 7 && next !== b);
    }
  assert.equal(suggestNext([], 'major'), 0);
});

test('key and tempo are read from a melody', () => {
  const melody = [69, 72, 76, 74, 72, 71, 69, 68, 69].map((pitch, i) => ({ pitch, length: i === 8 ? 2 : 1 }));
  assert.deepEqual(estimateKey(melody), { root: 9, mode: 'minor' });
  const scale = [60, 64, 67, 65, 64, 62, 60].map((pitch, i) => ({ pitch, length: i % 6 ? 1 : 2 }));
  assert.deepEqual(estimateKey(scale), { root: 0, mode: 'major' });
  for (const bpm of [80, 96, 120]) {
    const wobble = [0.01, -0.012, 0.008, -0.006, 0.011, 0, -0.01, 0.005];
    const found = estimateTempo([0, 1, 2, 2.5, 3, 4, 5, 6].map((b, i) => (b * 60) / bpm + wobble[i]));
    assert.ok(Math.abs(found - bpm) <= 3, `${bpm} read as ${found}`);
  }
  assert.equal(estimateTempo([0, 1]), null);
  assert.equal(snapToKey(61, 0, 'major'), 60);
  assert.equal(snapToKey(64, 0, 'major'), 64);
  assert.equal(pitchOf('G♯'), 68);
});

test('sung notes line up with the beat, in key, without overlapping', () => {
  const hum = { type: 'hum', file: 'x', seconds: 3, bpm: 120, root: 0, mode: 'major', grid: 0.25, snap: true, notes: [
    { pitch: 61, start: 1.02, length: 0.5, velocity: 90 },
    { pitch: 64, start: 1.51, length: 0.55, velocity: 90 },
    { pitch: 67, start: 2.0, length: 0.2, velocity: 90 },
  ] };
  const notes = humNotes(hum);
  assert.deepEqual(notes.map((n) => [n.pitch, n.start, n.length]), [[60, 0, 1], [64, 1, 1], [67, 2, 0.25]]);
  const raw = humNotes({ ...hum, grid: 0, snap: false });
  assert.equal(raw[0].pitch, 61);
  assert.ok(Math.abs(raw[1].start - 0.98) < 1e-9);
  assert.equal(ideaSong(hum).beats, 4);
  assert.equal(ideaSong({ ...hum, notes: [] }), null);
});

test('beats play pattern A then B, with swing only on off steps', () => {
  assert.equal(beatSong(beat({ kick: [0] })).beats, 4);
  const both = beatSong({ ...beat({ kick: [0, 1] }, { snare: [4] }), swing: 60 });
  assert.equal(both.beats, 8);
  assert.deepEqual(both.tracks[0].notes.map((n) => [n.pitch, n.start]), [[36, 0], [36, 0.325], [38, 5]]);
  assert.equal(ideaSong(beat({})), null);
});

test('descriptions come from what is really inside', () => {
  assert.equal(describe({ type: 'chords', root: 5, mode: 'minor', bpm: 92, sound: 'piano', slots: [0, 5] }), 'Fm D♭ · 92 BPM');
  assert.equal(describe(beat({ kick: [0] })), '120 BPM · 1 bar');
  assert.equal(describe({ type: 'clip', source: 'library', file: 'x', seconds: 63.4 }), 'Sample · 1:03');
});

// Reads a MIDI file back, independently of how it was written.
function readMidi(b) {
  const u32 = (o) => (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3];
  assert.equal(String.fromCharCode(...b.slice(0, 4)), 'MThd');
  const division = (b[12] << 8) | b[13];
  let at = 14, tempo = 0;
  const tracks = [];
  while (at < b.length) {
    assert.equal(String.fromCharCode(...b.slice(at, at + 4)), 'MTrk');
    const end = at + 8 + u32(at + 4);
    let p = at + 8, tick = 0, ended = false;
    const notes = [], open = new Map();
    const vlq = () => { let n = 0, c; do { c = b[p++]; n = (n << 7) | (c & 127); } while (c & 128); return n; };
    while (p < end) {
      tick += vlq();
      const s = b[p++];
      if (s === 0xff) {
        const type = b[p++], len = vlq();
        if (type === 0x51) tempo = (b[p] << 16) | (b[p + 1] << 8) | b[p + 2];
        if (type === 0x2f) ended = true;
        p += len;
      } else {
        const pitch = b[p++], velocity = b[p++];
        if (s >> 4 === 9) { assert.ok(!open.has(pitch), 'a note never starts twice'); open.set(pitch, { pitch, velocity, start: tick / division, channel: s & 15 }); }
        else { const n = open.get(pitch); open.delete(pitch); notes.push({ ...n, length: tick / division - n.start }); }
      }
    }
    assert.ok(ended && p === end && open.size === 0);
    tracks.push({ notes, beats: tick / division });
    at = end;
  }
  return { bpm: 6e7 / tempo, tracks };
}

test('MIDI files hold the same notes and tempo', () => {
  const song = chordSong({ type: 'chords', root: 5, mode: 'minor', bpm: 92, sound: 'piano', slots: [0, 0, 5] });
  const midi = readMidi(songToMidi(song, 'Chords ♯'));
  assert.ok(Math.abs(midi.bpm - 92) < 0.01);
  const sort = (n) => n.map((x) => `${x.start}:${x.pitch}:${x.length}:${x.velocity}`).sort();
  assert.deepEqual(sort(midi.tracks[1].notes), sort(song.tracks[0].notes));
  assert.equal(midi.tracks[1].beats, 12);
  const drums = readMidi(songToMidi(beatSong(beat({ kick: [0, 4], hat: [15] }))));
  assert.ok(drums.tracks[1].notes.every((n) => n.channel === 9), 'drums use the drum channel');
  assert.equal(drums.tracks[1].beats, 4);
});

const loud = (s, from, to) => { let sum = 0; for (let i = Math.floor(from * RATE); i < Math.floor(to * RATE); i++) sum += s[i] ** 2; return Math.sqrt(sum / ((to - from) * RATE)); };
// How strong one frequency is in a stretch of sound.
const tone = (s, freq, n = 16384) => { let re = 0, im = 0; for (let i = 0; i < n; i++) { re += s[i + 2000] * Math.cos((2 * Math.PI * freq * i) / RATE); im += s[i + 2000] * Math.sin((2 * Math.PI * freq * i) / RATE); } return Math.hypot(re, im) / n; };

test('notes sound at the right pitch', async () => {
  for (const sound of ['piano', 'pad', 'pluck', 'bass']) {
    const s = await renderSong({ bpm: 60, beats: 1, tracks: [{ name: '', sound, notes: [{ pitch: 69, start: 0, length: 1, velocity: 100 }] }] }, noWait);
    assert.ok(tone(s, 440) > 5 * tone(s, 466) && tone(s, 440) > 5 * tone(s, 415), sound);
  }
});

test('a rendered loop is exactly its bars long, never clips, and every drum is heard', async () => {
  for (const kit of ['club', '808'])
    for (const row of Object.keys(EMPTY)) {
      const s = await renderSong(beatSong({ ...beat({ [row]: [0] }), kit }), noWait);
      assert.equal(s.length, 2 * RATE);
      assert.ok(loud(s, 0, 0.1) > 0.01, `${kit} ${row}`);
    }
  const full = await renderSong(beatSong(beat(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, [0, 1, 2, 3, 4, 5]])))), noWait);
  assert.ok(full.every((x) => Math.abs(x) <= 0.91 && Number.isFinite(x)));
});

test('sidechain: a ducked pad drops under the kick and comes back', async () => {
  const pad = { name: 'Pad', sound: 'pad', notes: [{ pitch: 60, start: 0, length: 4, velocity: 100 }] };
  const kick = { name: 'Drums', sound: 'club', notes: [{ pitch: 36, start: 2, length: 0.2, velocity: 1 }] };
  const level = async (duck) => { const s = await renderSong({ bpm: 120, beats: 4, tracks: [{ ...pad, duck }, kick] }, noWait); return loud(s, 1.0, 1.08) / loud(s, 0.7, 0.95); };
  assert.ok((await level(true)) < 0.35);
  assert.ok((await level(false)) > 0.7);
});

test('WAV files are valid, repeat cleanly and can be drawn', () => {
  const s = Float32Array.from({ length: 1000 }, (_, i) => (i < 500 ? 0.1 : 0.8) * Math.sin(i));
  const wav = toWav(s, 3);
  const v = new DataView(wav.buffer);
  assert.equal(v.getUint32(4, true), wav.length - 8);
  assert.equal(v.getUint32(40, true), 6000);
  assert.deepEqual(wav.slice(44, 2044), wav.slice(2044, 4044));
  const peaks = wavPeaks(toWav(s), 2);
  assert.ok(Math.abs(peaks[0] - 0.125) < 0.01 && peaks[1] === 1);
  assert.equal(wavPeaks(new Uint8Array(60), 4), null);
});

test('zip files can be opened', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  const dir = mkdtempSync('/tmp/dawbot-zip-');
  try {
    writeFileSync(`${dir}/a.zip`, zip([{ name: 'Verse/Chörds.mid', data: Uint8Array.of(1, 2, 3) }, { name: 'b.txt', data: new TextEncoder().encode('hello') }]));
    const out = execFileSync('python3', ['-I', '-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(z.namelist(), z.read("b.txt"))', `${dir}/a.zip`], { encoding: 'utf8' });
    assert.equal(out.trim(), "['Verse/Chörds.mid', 'b.txt'] b'hello'");
  } finally {
    rmSync(dir, { recursive: true });
  }
});
