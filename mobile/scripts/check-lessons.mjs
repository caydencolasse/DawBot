// Lesson data check: every chord option must highlight its own notes, on keys the <Piano> can draw.
// Run with `npm run test:data` (plain Node with type stripping, no test framework).
import assert from 'node:assert/strict';
import { CHORD_QUESTION as q } from '../src/data/lessons.ts';
import { BLACK_KEYS, WHITE_KEYS } from '../src/data/piano.ts';

const keys = new Set([...WHITE_KEYS, ...BLACK_KEYS.map(([note]) => note)]);

assert.equal(q.notes.length, q.options.length, 'one notes entry per option');
assert.ok(q.answer >= 0 && q.answer < q.options.length, 'answer points at an option');
q.options.forEach((label, i) => {
  assert.deepEqual(q.notes[i], label.split(' · '), `option ${i} "${label}" highlights its own notes`);
  for (const note of q.notes[i]) assert.ok(keys.has(note), `piano can highlight ${note}`);
});
assert.deepEqual(q.notes[q.answer], ['E', 'G', 'B'], 'the answer is E minor');

console.log(`lesson data ok: ${q.options.length} chord options match their piano notes`);
