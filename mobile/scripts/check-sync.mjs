// Checks for combining two phones' data. Run with `npm run test:sync`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeStates, sameState } from '../src/data/sync.ts';

const base = { name: '', onboarded: true, daw: 'unsure', level: 'new', topics: [], dailyMinutes: 10, streak: 0, bestStreak: 0, lastActiveDay: null, xp: 0, minutesToday: 0, completed: [], ideas: [], projects: [], changedAt: 0, deleted: {} };
const idea = (id, updatedAt, more = {}) => ({ id, kind: 'note', title: `${id}@${updatedAt}`, meta: '', projectId: null, createdAt: 1, updatedAt, ...more });
const project = (id, updatedAt) => ({ id, name: id, daw: '', bpm: 120, key: 'C major', status: 'phone', sections: [], createdAt: 1, updatedAt });
// Every merge must give the same answer from either phone, and again when repeated.
function merge(a, b) {
  const m = mergeStates({ ...base, ...a }, { ...base, ...b });
  const byId = (s) => ({ ...s, ideas: [...s.ideas].sort((x, y) => x.id.localeCompare(y.id)) });
  assert.ok(sameState(byId(m), byId(mergeStates({ ...base, ...b }, { ...base, ...a }))), 'same from either phone');
  assert.ok(sameState(m, mergeStates(m, { ...base, ...b })), 'same when repeated');
  return m;
}

test('keeps what was made on both phones, newest edit of each', () => {
  const m = merge({ ideas: [idea('a', 5), idea('b', 1)] }, { ideas: [idea('b', 9), idea('c', 2)] });
  assert.deepEqual(m.ideas.map((i) => i.title).sort(), ['a@5', 'b@9', 'c@2']);
});
test('a deletion sticks, unless the item was changed later', () => {
  assert.deepEqual(merge({ deleted: { a: 10 } }, { ideas: [idea('a', 5)] }).ideas, []);
  assert.equal(merge({ deleted: { a: 10 } }, { ideas: [idea('a', 15)] }).ideas.length, 1);
});
test('deleting a project keeps its ideas, unsorted', () => {
  const m = merge({ deleted: { p: 10 } }, { projects: [project('p', 5)], ideas: [idea('a', 20, { projectId: 'p', section: 'Hook' })] });
  assert.equal(m.projects.length, 0);
  assert.equal(m.ideas[0].projectId, null);
  assert.equal('section' in m.ideas[0], false);
});
test('choices come from whichever phone changed them last; progress never goes down', () => {
  const m = merge({ name: 'New', changedAt: 9, xp: 10, completed: ['x'], streak: 1, bestStreak: 1, lastActiveDay: '2026-12-30' }, { name: 'Old', changedAt: 2, xp: 40, completed: ['y'], streak: 5, bestStreak: 8, lastActiveDay: '2026-12-29' });
  assert.equal(m.name, 'New');
  assert.equal(m.xp, 40);
  assert.deepEqual(m.completed, ['x', 'y']);
  assert.equal(m.streak, 1);
  assert.equal(m.bestStreak, 8);
});
test('an empty phone takes everything from the backup', () => {
  const full = { name: 'Sam', changedAt: 3, ideas: [idea('a', 5)], projects: [project('p', 5)], xp: 5 };
  assert.ok(sameState(merge({}, full), { ...base, ...full }));
});
