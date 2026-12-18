// Persistence checks with synthetic storage. Run with `npm run test:persist` (plain Node, no test framework).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  KEPT_PREFIX,
  SAVE_VERSION,
  STORE_KEY,
  canSave,
  keepCopy,
  keptKeyFor,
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
function fakeStorage(initial = {}, { failRead = false, failWrite = () => false, corrupt = () => false, onWrite = () => {} } = {}) {
  const data = new Map(Object.entries(initial));
  const writes = [];
  return {
    data,
    writes,
    getItem(key) {
      if (failRead === true || (typeof failRead === 'function' && failRead(key))) throw new Error('read failed');
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      if (failWrite(key)) throw new Error('write failed');
      onWrite(key, data);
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

test('different texts get separate copies; neither overwrites the other', () => {
  const s = fakeStorage();
  const a = keepCopy(s, 'first');
  const b = keepCopy(s, 'second');
  assert.notEqual(a, b);
  assert.equal(s.data.get(a), 'first');
  assert.equal(s.data.get(b), 'second');
  assert.equal(keptKeys(s).length, 2);
});

test('keeping identical text again reuses the verified copy with no write', () => {
  const s = fakeStorage();
  const a = keepCopy(s, 'same text');
  const writes = s.writes.length;
  assert.equal(keepCopy(s, 'same text'), a);
  assert.equal(s.writes.length, writes);
  assert.equal(keptKeys(s).length, 1);
});

for (const [name, raw] of [
  ['unreadable', '{"v":1,"state":{'],
  ['partly invalid', envelope({ ...defaults(), daw: 'reaper' })],
]) {
  test(`${name} save, cleanup write keeps failing: repeated launches keep exactly one copy`, () => {
    const s = fakeStorage({ [STORE_KEY]: raw }, { failWrite: (k) => k === STORE_KEY });
    const keys = [];
    for (let launch = 0; launch < 3; launch++) {
      const r = loadState(s, defaults(), NOW);
      assert.ok(r.status.kind === 'recovered' || r.status.kind === 'partial', r.status.kind);
      keys.push(r.status.keptKey);
    }
    assert.equal(new Set(keys).size, 1, 'every launch points at the same copy');
    assert.equal(keptKeys(s).length, 1);
    assert.equal(s.writes.filter((k) => k === keys[0]).length, 1, 'the copy is written once, on the first launch');
    assert.equal(s.data.get(keys[0]), raw);
    assert.equal(s.data.get(STORE_KEY), raw, 'the main key still holds the original bytes');
  });
}

test('a later launch where cleanup works: copy reused, main key becomes readable', () => {
  const raw = 'not json';
  let failing = true;
  const s = fakeStorage({ [STORE_KEY]: raw }, { failWrite: (k) => failing && k === STORE_KEY });
  const first = loadState(s, defaults(), NOW).status.keptKey;
  failing = false;
  const second = loadState(s, defaults(), NOW);
  assert.equal(second.status.keptKey, first);
  assert.equal(keptKeys(s).length, 1);
  assert.equal(s.data.get(first), raw);
  assert.equal(loadState(s, defaults(), NOW).status.kind, 'ok', 'the third launch reads the cleaned-up save');
});

for (const [name, other] of [
  ['other text at the copy key (collision)', 'something else entirely'],
  ['existing copy differs by one byte', 'not jsoN'],
]) {
  test(`${name}: refuses, nothing written or removed`, () => {
    const raw = 'not json';
    const s = fakeStorage({ [STORE_KEY]: raw, [keptKeyFor(raw)]: other });
    const r = loadState(s, defaults(), NOW);
    assert.equal(r.status.kind, 'readOnly');
    assert.equal(s.writes.length, 0);
    assert.equal(s.data.get(keptKeyFor(raw)), other);
    assert.equal(s.data.get(STORE_KEY), raw);
    assert.equal(keepCopy(s, raw), null);
  });
}

test('the copy cannot be read: refuses, nothing written', () => {
  const raw = 'not json';
  const s = fakeStorage({ [STORE_KEY]: raw }, { failRead: (k) => k.startsWith(KEPT_PREFIX) });
  assert.equal(loadState(s, defaults(), NOW).status.kind, 'readOnly');
  assert.equal(s.writes.length, 0);
  assert.equal(s.data.get(STORE_KEY), raw);
});

test('a copy that read back wrong is never overwritten on later launches', () => {
  const raw = 'not json';
  const s = fakeStorage({ [STORE_KEY]: raw }, { corrupt: (k) => k.startsWith(KEPT_PREFIX) });
  assert.equal(loadState(s, defaults(), NOW).status.kind, 'readOnly');
  const damaged = s.data.get(keptKeyFor(raw));
  const writes = s.writes.length;
  for (let launch = 0; launch < 2; launch++) assert.equal(loadState(s, defaults(), NOW).status.kind, 'readOnly');
  assert.equal(s.writes.length, writes, 'no further writes');
  assert.equal(s.data.get(keptKeyFor(raw)), damaged);
  assert.equal(s.data.get(STORE_KEY), raw);
});

test('copies keep exact text: unicode, whitespace and a large save', () => {
  const s = fakeStorage();
  for (const raw of ['G♯ · 🎹 ünïcödé', ' \n\t trailing space ', '\u0000nul', 'x'.repeat(200000) + '{']) {
    const key = keepCopy(s, raw);
    assert.ok(key, JSON.stringify(raw.slice(0, 12)));
    assert.equal(s.data.get(key), raw);
  }
  assert.equal(keptKeys(s).length, 4);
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

// Invariant over every original x storage fault x 3 launches, each followed by the app's own save when
// allowed: the main save is replaced only while an exact copy of the unusable original is kept; kept
// copies are never overwritten or removed; read-only and newer-version launches write nothing.
test('invariant: no unpreserved original is replaced and no kept copy is ever changed', () => {
  const originals = {
    unreadable: '{"v":1,"state":{',
    partial: envelope({ ...defaults(), daw: 'reaper' }),
    newer: envelope({ daw: 'logic' }, SAVE_VERSION + 1),
    valid: envelope({ ...defaults(), xp: 7 }),
  };
  const faults = {
    none: () => ({}),
    copyReadFails: () => ({ failRead: (k) => k.startsWith(KEPT_PREFIX) }),
    copyWriteFails: () => ({ failWrite: (k) => k.startsWith(KEPT_PREFIX) }),
    mainWriteFails: () => ({ failWrite: (k) => k === STORE_KEY }),
    copyCorrupted: () => ({ corrupt: (k) => k.startsWith(KEPT_PREFIX) }),
    identicalCopyExists: (raw) => ({ preset: { [keptKeyFor(raw)]: raw } }),
    otherTextAtCopyKey: (raw) => ({ preset: { [keptKeyFor(raw)]: 'unrelated bytes' } }),
    oldTimestampCopies: (raw) => ({ preset: { [KEPT_PREFIX + '2026-12-17T02:00:00.000Z']: raw, [KEPT_PREFIX + '2026-12-17T02:00:00.000Z-2']: 'older text' } }),
  };
  let combinations = 0;
  // Hooks run inside setItem, where the code under test catches exceptions, so violations are recorded, not thrown.
  const violations = [];
  const expect = (ok, message) => ok || violations.push(message);
  for (const [originalName, raw] of Object.entries(originals)) {
    for (const [faultName, fault] of Object.entries(faults)) {
      const where = `${originalName} + ${faultName}`;
      const { preset = {}, ...options } = fault(raw);
      const unusable = originalName === 'unreadable' || originalName === 'partial';
      const keptBefore = new Map(Object.entries(preset));
      const keptWrites = new Map();
      const s = fakeStorage({ [STORE_KEY]: raw, ...preset }, {
        ...options,
        onWrite: (key, data) => {
          if (key.startsWith(KEPT_PREFIX)) {
            expect(!keptBefore.has(key), `${where}: an existing kept copy was written`);
            expect(!keptWrites.has(key), `${where}: a kept copy was written twice`);
            keptWrites.set(key, true);
          }
          if (key === STORE_KEY && unusable && data.get(STORE_KEY) === raw) {
            const exact = [...data].some(([k, v]) => k.startsWith(KEPT_PREFIX) && v === raw);
            expect(exact, `${where}: the original was replaced without an exact kept copy`);
          }
        },
      });
      for (let launch = 0; launch < 3; launch++) {
        const before = s.writes.length;
        const keysBefore = new Set(s.data.keys());
        const { status } = loadState(s, defaults(), NOW);
        const written = s.writes.slice(before);
        if (status.kind === 'newer') assert.equal(written.length, 0, `${where}: a newer-version launch wrote something`);
        if (status.kind === 'readOnly') {
          // A read-only launch may have attempted one new copy (kept, never removed), but nothing else.
          assert.ok(!written.includes(STORE_KEY), `${where}: a read-only launch replaced the main save`);
          assert.ok(written.every((k) => k.startsWith(KEPT_PREFIX) && !keysBefore.has(k)), `${where}: a read-only launch wrote an existing key`);
          assert.ok(written.length <= 1, `${where}: a read-only launch wrote more than one copy`);
        }
        if (status.kind === 'readOnly' || status.kind === 'newer') assert.equal(canSave(status), false, where);
        if (originalName === 'newer') assert.equal(status.kind, 'newer', where);
        if (canSave(status)) saveState(s, { ...defaults(), xp: 1000 + launch }, NOW); // the app's next change
      }
      for (const [key, value] of keptBefore) assert.equal(s.data.get(key), value, `${where}: a kept copy changed`);
      if (originalName === 'newer') assert.equal(s.data.get(STORE_KEY), raw, `${where}: newer save changed`);
      if (unusable && s.data.get(STORE_KEY) !== raw) {
        assert.ok([...s.data].some(([k, v]) => k.startsWith(KEPT_PREFIX) && v === raw), `${where}: original lost`);
      }
      combinations++;
    }
  }
  assert.deepEqual(violations, []);
  assert.equal(combinations, 32);
});

// Web tabs share one localStorage with no cross-tab lock. Tab B's whole launch plus one save is run at every
// point between tab A's storage calls (the only places another tab can interleave with synchronous code).
function interleaved(base, at, other) {
  let calls = 0;
  const step = () => calls++ === at && other();
  return {
    get calls() { return calls; },
    getItem: (k) => (step(), base.getItem(k)),
    setItem: (k, v) => (step(), base.setItem(k, v)),
  };
}

for (const [name, raw] of [
  ['unreadable', '{"v":1,"state":{'],
  ['partly invalid', envelope({ ...defaults(), daw: 'reaper' })],
]) {
  test(`two tabs start on a ${name} save: every interleaving keeps the original; only one point can lose tab B's save`, () => {
    const solo = interleaved(fakeStorage({ [STORE_KEY]: raw }), -1, () => {});
    loadState(solo, defaults(), NOW);
    const losing = [];
    for (let at = 0; at <= solo.calls; at++) {
      const violations = [];
      const base = fakeStorage({ [STORE_KEY]: raw }, {
        onWrite: (key, data) => {
          if (key.startsWith(KEPT_PREFIX) && data.has(key) && data.get(key) !== raw) violations.push(`changed kept ${key}`);
          if (key === STORE_KEY && data.get(STORE_KEY) === raw && ![...data].some(([k, v]) => k.startsWith(KEPT_PREFIX) && v === raw)) violations.push('original replaced without a copy');
        },
      });
      let bSaved = null;
      const tabA = interleaved(base, at, () => {
        const b = loadState(base, defaults(), NOW);
        if (canSave(b.status)) {
          bSaved = envelope({ ...b.state, xp: 777 });
          saveState(base, { ...b.state, xp: 777 }, NOW);
        }
      });
      loadState(tabA, defaults(), NOW);
      assert.deepEqual(violations, [], `interleaving at call ${at}`);
      assert.equal(base.data.get(keptKeyFor(raw)), raw, `exact copy kept, interleaving at ${at}`);
      assert.equal(keptKeys(base).length, 1, `one copy, interleaving at ${at}`);
      if (bSaved !== null && JSON.parse(base.data.get(STORE_KEY)).state.xp !== 777) losing.push(at);
    }
    // The only losing point is tab B saving between tab A's re-check of the main save and A's cleanup write.
    assert.equal(losing.length, 1, `losing interleavings: ${losing.join(', ')}`);
    assert.equal(losing[0], solo.calls - 1, 'it is the call that writes the cleaned-up save');
  });
}

test('known limit: two healthy web tabs saving in turn keep only the last save (no cross-tab merge)', () => {
  const s = fakeStorage({ [STORE_KEY]: envelope(defaults()) });
  const tabA = loadState(s, defaults(), NOW).state;
  const tabB = loadState(s, defaults(), NOW).state;
  saveState(s, { ...tabA, projects: [...tabA.projects, { ...tabA.projects[0], id: 'from-tab-a-100' }] }, NOW);
  saveState(s, { ...tabB, xp: 1 }, NOW);
  const final = JSON.parse(s.data.get(STORE_KEY)).state;
  assert.equal(final.xp, 1);
  assert.ok(!final.projects.some((p) => p.id === 'from-tab-a-100'), 'tab A’s project is overwritten by tab B’s save');
});
