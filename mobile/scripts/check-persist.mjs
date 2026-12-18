// Persistence checks with synthetic storage. Run with `npm run test:persist` (plain Node, no test framework).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  KEPT_PREFIX,
  SAVE_VERSION,
  STORE_KEY,
  canSave,
  keepCopy,
  loadState,
  localDay,
  nextIdAfter,
  saveState,
} from '../src/data/persist.ts';
import { storageMessage } from '../src/data/storageMessages.ts';

const NOW = new Date(2026, 11, 17, 18, 30);
const TODAY = localDay(NOW);

const defaults = () => ({
  daw: 'ableton',
  level: 'tracks',
  topics: ['beats', 'chords'],
  dailyMinutes: 10,
  streak: 13,
  xp: 340,
  minutesToday: 6,
  ideas: [{ id: 'i1', kind: 'hum', title: 'Hummed hook', meta: 'Today', projectId: 'night-drive', section: 'Hook' }],
  projects: [{ id: 'night-drive', name: 'Night Drive', daw: 'Ableton Live 12', bpm: 92, key: 'F minor', status: 'synced', sections: [{ name: 'Intro', sketched: true }] }],
});

// In-memory storage that records writes and can fail reads, fail writes for some keys, or corrupt stored text.
function fakeStorage(initial = {}, { failRead = false, failWrite = () => false, corrupt = () => false } = {}) {
  const data = new Map(Object.entries(initial));
  const writes = [];
  return {
    data,
    writes,
    getItem(key) {
      if (failRead) throw new Error('read failed');
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      if (failWrite(key)) throw new Error('write failed');
      writes.push(key);
      data.set(key, corrupt(key) ? value.slice(1) : value);
    },
  };
}
const envelope = (state, v = SAVE_VERSION, day = TODAY) => JSON.stringify({ v, day, state });
const keptKeys = (s) => [...s.data.keys()].filter((k) => k.startsWith(KEPT_PREFIX));

test('no save yet: sample data, ok, nothing written', () => {
  const s = fakeStorage();
  const r = loadState(s, defaults(), NOW);
  assert.deepEqual(r.state, defaults());
  assert.equal(r.status.kind, 'ok');
  assert.equal(s.writes.length, 0);
});

test('save then load round-trips every field', () => {
  const s = fakeStorage();
  const state = { ...defaults(), daw: 'logic', level: 'new', topics: ['theory'], xp: 999, ideas: [], projects: [] };
  assert.equal(saveState(s, state, NOW), true);
  const r = loadState(s, defaults(), NOW);
  assert.equal(r.status.kind, 'ok');
  assert.deepEqual(r.state, state);
  assert.equal(JSON.parse(s.data.get(STORE_KEY)).v, SAVE_VERSION);
});

test('missing fields are filled from defaults without counting as lost', () => {
  const s = fakeStorage({ [STORE_KEY]: envelope({ daw: 'fl' }) });
  const r = loadState(s, defaults(), NOW);
  assert.equal(r.status.kind, 'ok');
  assert.equal(r.state.daw, 'fl');
  assert.deepEqual(r.state.projects, defaults().projects);
  assert.equal(s.writes.length, 0, 'a fully readable save is not rewritten on load');
});

for (const [name, raw] of [
  ['unreadable JSON', '{"v":1,"state":{'],
  ['not an object', '"hello"'],
  ['no version', JSON.stringify({ state: defaults() })],
  ['state not an object', JSON.stringify({ v: 1, day: TODAY, state: [1, 2] })],
  ['old version with no migration', envelope(defaults(), 0)],
]) {
  test(`${name}: original kept byte-identical before anything is written`, () => {
    const s = fakeStorage({ [STORE_KEY]: raw });
    const r = loadState(s, defaults(), NOW);
    assert.equal(r.status.kind, 'recovered');
    assert.deepEqual(r.state, defaults());
    assert.equal(s.data.get(r.status.keptKey), raw, 'kept copy is exactly the original text');
    assert.ok(s.writes.indexOf(r.status.keptKey) < s.writes.indexOf(STORE_KEY), 'the copy is written before the main key');
    assert.equal(JSON.parse(s.data.get(STORE_KEY)).v, SAVE_VERSION, 'main key then holds a readable save');
  });
}

test('invalid values: valid parts load, bad parts are counted, original kept first', () => {
  const saved = {
    ...defaults(),
    daw: 'reaper', // unknown DAW
    topics: ['beats', 'beats', 'knitting'], // duplicate and unknown
    xp: -5, // negative
    ideas: [defaults().ideas[0], { id: 'i2', kind: 'kazoo', title: 'x', meta: 'y', projectId: null }],
    projects: [defaults().projects[0], defaults().projects[0]], // duplicate id
  };
  const raw = envelope(saved);
  const s = fakeStorage({ [STORE_KEY]: raw });
  const r = loadState(s, defaults(), NOW);
  assert.equal(r.status.kind, 'partial');
  assert.equal(r.status.dropped, 6);
  assert.equal(r.state.daw, 'ableton');
  assert.deepEqual(r.state.topics, ['beats']);
  assert.equal(r.state.xp, 340);
  assert.deepEqual(r.state.ideas, [defaults().ideas[0]]);
  assert.equal(r.state.projects.length, 1);
  assert.equal(s.data.get(r.status.keptKey), raw);
  assert.ok(s.writes.indexOf(r.status.keptKey) < s.writes.indexOf(STORE_KEY));
});

test('future version: never written, not even a copy', () => {
  const raw = envelope({ daw: 'logic', fancyNewField: true }, SAVE_VERSION + 1);
  const s = fakeStorage({ [STORE_KEY]: raw });
  const r = loadState(s, defaults(), NOW);
  assert.deepEqual(r.status, { kind: 'newer', version: SAVE_VERSION + 1 });
  assert.deepEqual(r.state, defaults());
  assert.equal(s.writes.length, 0);
  assert.equal(s.data.get(STORE_KEY), raw);
  assert.equal(canSave(r.status), false, 'the store never saves over it later either');
});

test('copy cannot be written: read-only, original untouched', () => {
  const raw = 'not json';
  const s = fakeStorage({ [STORE_KEY]: raw }, { failWrite: (k) => k.startsWith(KEPT_PREFIX) });
  const r = loadState(s, defaults(), NOW);
  assert.equal(r.status.kind, 'readOnly');
  assert.equal(s.data.get(STORE_KEY), raw);
  assert.equal(s.writes.length, 0);
  assert.equal(canSave(r.status), false);
});

test('copy reads back wrong: read-only, main key never written', () => {
  const raw = 'not json';
  const s = fakeStorage({ [STORE_KEY]: raw }, { corrupt: (k) => k.startsWith(KEPT_PREFIX) });
  const r = loadState(s, defaults(), NOW);
  assert.equal(r.status.kind, 'readOnly');
  assert.equal(s.data.get(STORE_KEY), raw);
  assert.ok(!s.writes.includes(STORE_KEY));
});

test('invalid values and the copy fails: valid parts show, nothing is written', () => {
  const raw = envelope({ ...defaults(), daw: 'reaper' });
  const s = fakeStorage({ [STORE_KEY]: raw }, { failWrite: (k) => k.startsWith(KEPT_PREFIX) });
  const r = loadState(s, defaults(), NOW);
  assert.equal(r.status.kind, 'readOnly');
  assert.equal(r.state.projects[0].id, 'night-drive');
  assert.equal(s.data.get(STORE_KEY), raw);
});

test('storage cannot be read, or is missing: read-only, nothing written', () => {
  const s = fakeStorage({ [STORE_KEY]: envelope(defaults()) }, { failRead: true });
  assert.equal(loadState(s, defaults(), NOW).status.kind, 'readOnly');
  assert.equal(s.writes.length, 0);
  assert.equal(loadState(undefined, defaults(), NOW).status.kind, 'readOnly');
  assert.equal(saveState(undefined, defaults(), NOW), false);
});

test('a failing save reports false and leaves the previous save in place', () => {
  const before = envelope(defaults());
  const s = fakeStorage({ [STORE_KEY]: before }, { failWrite: () => true });
  assert.equal(saveState(s, { ...defaults(), xp: 1 }, NOW), false);
  assert.equal(s.data.get(STORE_KEY), before);
});

test('only newer and read-only block saving', () => {
  for (const kind of ['ok', 'recovered', 'partial', 'saveFailed']) assert.equal(canSave({ kind, keptKey: 'k', dropped: 1 }), true, kind);
  for (const kind of ['newer', 'readOnly']) assert.equal(canSave({ kind, version: 2 }), false, kind);
});

test('minutes today reset on a new day only', () => {
  const s = fakeStorage({ [STORE_KEY]: envelope({ ...defaults(), minutesToday: 9 }, SAVE_VERSION, '2026-12-16') });
  assert.equal(loadState(s, defaults(), NOW).state.minutesToday, 0);
  const same = fakeStorage({ [STORE_KEY]: envelope({ ...defaults(), minutesToday: 9 }) });
  assert.equal(loadState(same, defaults(), NOW).state.minutesToday, 9);
});

test('new ids continue above every saved id', () => {
  assert.equal(nextIdAfter(defaults()), 100);
  const state = { ...defaults(), ideas: [{ ...defaults().ideas[0], id: 'i150' }], projects: [{ ...defaults().projects[0], id: 'beat-tape-201' }] };
  assert.equal(nextIdAfter(state), 202);
});

test('kept copies never overwrite each other', () => {
  const s = fakeStorage();
  const a = keepCopy(s, 'first', NOW);
  const b = keepCopy(s, 'second', NOW);
  assert.notEqual(a, b);
  assert.equal(s.data.get(a), 'first');
  assert.equal(s.data.get(b), 'second');
  assert.equal(keptKeys(s).length, 2);
});

test('every problem has visible text; only handled ones can be dismissed; only failed saves offer retry', () => {
  assert.equal(storageMessage({ kind: 'ok' }), null);
  const cases = { recovered: [true, false], partial: [true, false], newer: [false, false], readOnly: [false, false], saveFailed: [false, true] };
  for (const [kind, [dismissable, retry]] of Object.entries(cases)) {
    const m = storageMessage({ kind, keptKey: 'k', dropped: 2, version: 2 });
    assert.ok(m && m.title && m.body, kind);
    assert.equal(m.dismissable, dismissable, `${kind} dismissable`);
    assert.equal(m.retry, retry, `${kind} retry`);
  }
  assert.match(storageMessage({ kind: 'partial', keptKey: 'k', dropped: 1 }).title, /^1 saved item /);
});
