// Lesson data check: answers must agree with the music theory code, and everything must be drawable and playable.
// Run with `npm run test:data` (plain Node with type stripping, no test framework).
import assert from 'node:assert/strict';
import { E_MINOR, LESSONS, chordPitches, lessonStates } from '../src/data/lessons.ts';
import { BLACK_KEYS, WHITE_KEYS } from '../src/data/piano.ts';
import { pitchOf, spellScale } from '../src/music/theory.ts';

const drawn = new Set([...WHITE_KEYS, ...BLACK_KEYS.map(([note]) => note)]);
const scale = new Set(spellScale(4, 'minor'));
const triads = new Set(E_MINOR.map((c) => c.pitches.join()));
const playable = (song) => {
  assert.ok(song.beats > 0 && song.bpm >= 60 && song.tracks.length > 0);
  for (const t of song.tracks) for (const n of t.notes) {
    assert.ok(Number.isFinite(n.pitch) && n.pitch >= 21 && n.pitch <= 100, `pitch ${n.pitch}`);
    assert.ok(n.start >= 0 && n.start < song.beats && n.length > 0, `note at ${n.start}`);
  }
};
const drawable = (keys) => keys.forEach((k) => assert.ok(drawn.has(k), `piano can show ${k}`));
const isTriad = (keys) => triads.has(keys.map((k) => pitchOf(k) % 12).join());

let count = 0;
assert.equal(new Set(LESSONS.map((l) => l.id)).size, LESSONS.length, 'ids are unique');
for (const l of LESSONS) {
  assert.ok(l.exercises.length >= 8, `${l.id} is a full lesson`);
  for (const x of l.exercises) {
    count++;
    const name = `${l.id}: ${x.prompt ?? x.title}`;
    if (x.type === 'teach') {
      assert.ok(x.keys || x.song, `${name} has something to hear`);
      if (x.keys) drawable(x.keys);
      if (x.song) playable(x.song);
      continue;
    }
    assert.ok(x.why.length > 20, `${name} explains itself`);
    if (x.type === 'choose') {
      assert.ok(x.answer in x.options, name);
      assert.equal(new Set(x.options.map((o) => o.label)).size, x.options.length, name);
      x.options.forEach((o, i) => {
        if (!o.keys) return;
        drawable(o.keys);
        assert.equal(o.keys.join(' · '), o.label, `${name}: the label matches its keys`);
        assert.equal(isTriad(o.keys), i === x.answer, `${name}: only the answer is a chord in E minor`);
      });
    } else if (x.type === 'keys') {
      drawable(x.notes);
      x.notes.forEach((n) => assert.ok(scale.has(n), `${name}: ${n} is in E minor`));
      if (x.notes.length === 3) assert.ok(isTriad(x.notes), `${name} is a chord in E minor`);
    } else if (x.type === 'listen') {
      x.loops.forEach(playable);
      assert.notDeepEqual(x.loops[0], x.loops[1], `${name}: the loops differ`);
      if (/sidechain/.test(x.prompt)) x.loops.forEach((s, i) => assert.equal(s.tracks.some((t) => t.duck), i === x.answer, name));
    } else {
      assert.deepEqual([...x.start].sort(), x.steps.map((_, i) => i), `${name}: a shuffle of every step`);
      assert.notDeepEqual(x.start, x.steps.map((_, i) => i), `${name}: not already solved`);
    }
  }
}
assert.deepEqual(chordPitches(['A', 'C', 'E']), [69, 72, 76], 'chords stack upwards');
assert.deepEqual(lessonStates([]), ['current', 'locked', 'locked', 'locked']);
assert.deepEqual(lessonStates(['chords-e-minor']), ['done', 'current', 'locked', 'locked']);
assert.deepEqual(lessonStates(LESSONS.map((l) => l.id)), ['done', 'done', 'done', 'done']);

console.log(`lesson data ok: ${LESSONS.length} lessons, ${count} exercises`);
