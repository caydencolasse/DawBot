// Persistence checks with synthetic storage. Run with `npm run test:persist` (plain Node, no test framework).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  KEPT_PREFIX,
  SAVE_VERSION,
  STORE_KEY,
  canSave,
  KEPT_PREVIEW_LIMIT,
  commitRecovery,
  describeKeptKey,
  isKeptKey,
  keepCopy,
  listKeptCopyKeys,
  readKeptCopy,
  utf8Length,
  keptKeyFor,
  loadState,
  localDay,
  readState,
  requestTabOwnership,
  saveState,
  statusAfterOwnership,
  watchOwnership,
} from '../src/data/persist.ts';
import { PENDING_MESSAGE, storageMessage } from '../src/data/storageMessages.ts';

const NOW = new Date(2026, 11, 17, 18, 30);
const TODAY = localDay(NOW);

const defaults = () => ({
  name: 'Sam',
  onboarded: true,
  daw: 'ableton',
  level: 'tracks',
  topics: ['beats', 'chords'],
  dailyMinutes: 10,
  streak: 13,
  bestStreak: 21,
  lastActiveDay: TODAY,
  xp: 340,
  minutesToday: 6,
  completed: ['chords-e-minor'],
  ideas: [{ id: 'i9', kind: 'hum', title: 'Hummed hook', meta: 'Today', projectId: 'p9', section: 'Hook' }],
  projects: [{ id: 'p9', name: 'Night Drive', daw: 'Ableton Live 12', bpm: 92, key: 'F minor', status: 'synced', sections: [{ name: 'Intro', sketched: true }] }],
  changedAt: 0,
  deleted: {},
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
  assert.equal(r.state.projects[0].id, 'p9');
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

test('only newer, read-only and the web tab states block saving', () => {
  for (const kind of ['ok', 'recovered', 'partial', 'saveFailed']) assert.equal(canSave({ kind, keptKey: 'k', dropped: 1 }), true, kind);
  for (const kind of ['newer', 'readOnly', 'waiting', 'otherTab', 'noTabLock']) assert.equal(canSave({ kind, version: 2 }), false, kind);
});

test('minutes today reset on a new day only', () => {
  const s = fakeStorage({ [STORE_KEY]: envelope({ ...defaults(), minutesToday: 9 }, SAVE_VERSION, '2026-12-16') });
  assert.equal(loadState(s, defaults(), NOW).state.minutesToday, 0);
  const same = fakeStorage({ [STORE_KEY]: envelope({ ...defaults(), minutesToday: 9 }) });
  assert.equal(loadState(same, defaults(), NOW).state.minutesToday, 9);
});

const NOTE = { pitch: 60, start: 0.5, length: 1, velocity: 90 };
const GRID = { kick: [0, 4], snare: [], clap: [], hat: [15], open: [], perc: [] };
const DATA = [
  { type: 'chords', root: 5, mode: 'minor', bpm: 92, sound: 'piano', slots: [0, 5, 2, 6] },
  { type: 'beat', bpm: 124, swing: 12, kit: 'club', a: GRID, b: GRID },
  { type: 'hum', file: 'i-abcdefgh12345678.m4a', seconds: 8, notes: [NOTE], bpm: 92, root: 5, mode: 'minor', grid: 0.25, snap: true },
  { type: 'midi', prompt: 'moody bass', bpm: 120, beats: 16, sound: 'bass', notes: [NOTE] },
  { type: 'clip', source: 'library', file: 'i-abcdefgh12345678.mp3', seconds: 3.2, credit: 'Rain by Ana' },
  { type: 'note', text: 'a line' },
];

test('what is inside each kind of idea round-trips', () => {
  const s = fakeStorage();
  const ideas = DATA.map((data, n) => ({ id: `i-${n}`, kind: data.type, title: 'x', meta: '', projectId: null, data, createdAt: 5, updatedAt: 6 }));
  const state = { ...defaults(), ideas, changedAt: 7, deleted: { gone: 8 } };
  saveState(s, state, NOW);
  const r = loadState(s, defaults(), NOW);
  assert.equal(r.status.kind, 'ok');
  assert.deepEqual(r.state, state);
});

test('an idea with broken contents is left out and the original kept', () => {
  const broken = [
    { ...DATA[0], slots: [9] },
    { ...DATA[1], a: { kick: [16] } },
    { ...DATA[2], file: '../../etc/passwd' },
    { ...DATA[3], notes: [{ pitch: 200 }] },
    { ...DATA[4], seconds: 'long' },
    { type: 'mystery' },
  ];
  const ideas = broken.map((data, n) => ({ id: `i-${n}`, kind: data.type, title: 'x', meta: '', projectId: null, data }));
  const s = fakeStorage({ [STORE_KEY]: envelope({ ...defaults(), ideas }) });
  const r = loadState(s, defaults(), NOW);
  assert.equal(r.status.kind, 'partial');
  assert.equal(r.status.dropped, broken.length);
  assert.deepEqual(r.state.ideas, []);
});

test('version 2 saves load unchanged', () => {
  const { changedAt: _c, deleted: _d, ...v2 } = defaults();
  const r = loadState(fakeStorage({ [STORE_KEY]: envelope(v2, 2) }), defaults(), NOW);
  assert.equal(r.status.kind, 'ok');
  assert.deepEqual(r.state, defaults());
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
  assert.equal(storageMessage({ kind: 'waiting' }), null, 'no flash while the browser answers');
  const cases = {
    recovered: [true, false], partial: [true, false], newer: [false, false], readOnly: [false, false], saveFailed: [false, true],
    otherTab: [false, false], noTabLock: [false, false],
  };
  for (const [kind, [dismissable, retry]] of Object.entries(cases)) {
    const status = { kind, keptKey: 'k', dropped: 2, version: 2 };
    const m = storageMessage(status);
    assert.ok(m && m.title && m.body, kind);
    assert.equal(m.dismissable, dismissable, `${kind} dismissable`);
    assert.equal(m.retry, retry, `${kind} retry`);
    assert.equal(m.readOnly, !canSave(status), `${kind}: the notice says read-only exactly when saving is off`);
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

// ---- Web tabs: a synthetic Web Locks manager (one exclusive holder, ifAvailable, async callbacks, release on
// close or crash, steal) and synthetic tabs that run the store's sequence over one shared storage.
function fakeLocks({ never = false } = {}) {
  let holder = null;
  const requests = [];
  return {
    requests,
    get held() { return holder !== null; },
    request(name, options, callback) {
      requests.push(name);
      if (never) return new Promise(() => {});
      return new Promise((resolve, reject) => {
        queueMicrotask(async () => {
          if (holder && options.ifAvailable) return resolve(await callback(null));
          const entry = { reject, release: () => { if (holder === entry) holder = null; } };
          holder = entry;
          const held = callback({ name });
          if (!held || typeof held.then !== 'function') { entry.release(); return resolve(held); }
          entry.close = () => entry.release(); // tab closed or crashed: the browser releases, the page is gone
          held.then((v) => { entry.release(); resolve(v); }, (e) => { entry.release(); reject(e); });
        });
      });
    },
    closeHolder() { holder?.close?.(); },
    steal() { const h = holder; holder = null; h?.reject(new DOMException('stolen', 'AbortError')); },
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

// One tab, running what the store does: read, wait, apply the answer, then try an edit and save it.
async function openTab(storage, locks, { timeoutMs = 50 } = {}) {
  const read = readState(storage, defaults(), NOW);
  const tab = { read, state: read.state, status: canSave(read.status) ? { kind: 'waiting' } : read.status, writesAtStart: storage.writes.length };
  const ownership = requestTabOwnership(locks, timeoutMs);
  tab.ownership = ownership;
  tab.stop = watchOwnership(
    ownership,
    (o) => { if (tab.status.kind === 'waiting') tab.status = statusAfterOwnership(storage, o, read, tab.state, NOW); },
    () => { tab.status = { kind: 'otherTab' }; },
  );
  tab.edit = (xp) => {
    if (!canSave(tab.status)) return false; // read-only: refused, like the store's update()
    tab.state = { ...tab.state, xp };
    return saveState(storage, tab.state, NOW);
  };
  await tick();
  return tab;
}

test('web: the first tab owns and saves; a second tab is read-only, refuses edits and never writes', async () => {
  const s = fakeStorage({ [STORE_KEY]: envelope(defaults()) });
  const locks = fakeLocks();
  const a = await openTab(s, locks);
  const b = await openTab(s, locks);
  assert.equal(a.status.kind, 'ok');
  assert.equal(b.status.kind, 'otherTab');
  const before = s.writes.length;
  assert.equal(b.edit(5), false, 'edit refused, not kept on screen and lost');
  assert.equal(s.writes.length, before);
  assert.equal(a.edit(6), true);
  assert.equal(JSON.parse(s.data.get(STORE_KEY)).state.xp, 6);
  assert.equal(locks.requests.length, 2, 'each tab asked exactly once');
});

test('web: two tabs on a broken save: only the owner keeps the copy and replaces it, once', async () => {
  const raw = '{"v":1,"state":{';
  const s = fakeStorage({ [STORE_KEY]: raw });
  const locks = fakeLocks();
  const [a, b] = await Promise.all([openTab(s, locks), openTab(s, locks)]);
  const kinds = [a.status.kind, b.status.kind].sort();
  assert.deepEqual(kinds, ['otherTab', 'recovered']);
  assert.equal(s.writes.filter((k) => k.startsWith(KEPT_PREFIX)).length, 1, 'the copy is written exactly once');
  assert.equal(s.writes.filter((k) => k === STORE_KEY).length, 1, 'the main save is replaced exactly once');
  assert.equal(s.data.get(keptKeyFor(raw)), raw);
});

test('web: closing or crashing the owner releases the lock; only a freshly opened tab takes over', async () => {
  for (const ending of ['close', 'crash']) {
    const s = fakeStorage({ [STORE_KEY]: envelope(defaults()) });
    const locks = fakeLocks();
    const a = await openTab(s, locks);
    const b = await openTab(s, locks);
    a.edit(10);
    locks.closeHolder(); // closing and crashing look the same to the browser: the page is gone
    assert.equal(locks.held, false, `${ending}: lock released`);
    await tick();
    assert.equal(b.status.kind, 'otherTab', `${ending}: an open read-only tab doesn't take over by itself`);
    const c = await openTab(s, locks); // a reload: a fresh read, then the lock
    assert.equal(c.status.kind, 'ok', `${ending}: the reloaded tab owns`);
    assert.equal(c.state.xp, 10, `${ending}: and starts from the latest save`);
  }
});

test('web: a tab whose save changed between its read and getting the lock stays read-only, writing nothing', async () => {
  const s = fakeStorage({ [STORE_KEY]: envelope(defaults()) });
  const locks = fakeLocks();
  const a = await openTab(s, locks);
  // Tab B reads now, but A saves and closes before B's lock request is answered.
  const read = readState(s, defaults(), NOW);
  a.edit(42);
  locks.closeHolder();
  const before = s.writes.length;
  const ownership = requestTabOwnership(locks, 50);
  const status = statusAfterOwnership(s, await ownership.result, read, read.state, NOW);
  assert.equal(await ownership.result, 'owner', 'B does get the lock');
  assert.equal(status.kind, 'otherTab', 'but its read is stale, so it stays read-only');
  assert.equal(s.writes.length, before);
  assert.equal(JSON.parse(s.data.get(STORE_KEY)).state.xp, 42, "A's save survives");
});

test('web: stale broken-save read: the owner re-reads under the lock and does not recover over a newer save', async () => {
  const raw = 'not json';
  const s = fakeStorage({ [STORE_KEY]: raw });
  const read = readState(s, defaults(), NOW); // this tab saw the broken save
  s.data.set(STORE_KEY, envelope({ ...defaults(), xp: 99 })); // another tab fixed it and saved before our lock
  const ownership = requestTabOwnership(fakeLocks(), 50);
  const status = statusAfterOwnership(s, await ownership.result, read, read.state, NOW);
  assert.equal(status.kind, 'otherTab');
  assert.equal(JSON.parse(s.data.get(STORE_KEY)).state.xp, 99);
  assert.equal(keptKeys(s).length, 0, 'no copy of text that is no longer there');
});

test('web: no Web Locks, a failing request, or no answer in time: read-only, no writes', async () => {
  const throwing = { request() { throw new Error('nope'); } };
  const rejecting = { request: () => Promise.reject(new Error('nope')) };
  for (const [name, locks] of [['missing', undefined], ['throws', throwing], ['rejects', rejecting], ['never answers', fakeLocks({ never: true })]]) {
    const s = fakeStorage({ [STORE_KEY]: '{broken' });
    const tab = await openTab(s, locks, { timeoutMs: 20 });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(tab.status.kind, 'noTabLock', name);
    assert.equal(tab.edit(1), false, `${name}: edits refused`);
    assert.equal(s.writes.length, 0, `${name}: nothing written, not even recovery`);
  }
});

test('web: an answer that arrives after the timeout is released at once, so it never locks out other tabs', async () => {
  let grant;
  const locks = fakeLocks();
  const slow = { request: (n, o, cb) => new Promise((res) => { grant = () => locks.request(n, o, cb).then(res); }) };
  const ownership = requestTabOwnership(slow, 10);
  assert.equal(await ownership.result, 'unsupported');
  grant();
  await tick();
  await tick();
  assert.equal(locks.held, false, 'the late grant was released');
  const next = requestTabOwnership(locks, 50);
  assert.equal(await next.result, 'owner', 'a new tab can still own');
});

test('web: losing the lock while open (another script steals it) makes the tab read-only before any further write', async () => {
  const s = fakeStorage({ [STORE_KEY]: envelope(defaults()) });
  const locks = fakeLocks();
  const a = await openTab(s, locks);
  assert.equal(a.edit(1), true);
  locks.steal();
  await tick();
  assert.equal(a.status.kind, 'otherTab');
  const before = s.writes.length;
  assert.equal(a.edit(2), false);
  assert.equal(s.writes.length, before);
});

test('React lifecycle: mount, unmount, mount again, async answer: one request, one answer applied, no stale callback', async () => {
  const raw = '{"v":1,"state":{';
  const s = fakeStorage({ [STORE_KEY]: raw });
  const locks = fakeLocks();
  const ownership = requestTabOwnership(locks, 50); // once per page, like the store's globalThis cache
  const applied = [];
  let status = { kind: 'waiting' };
  const read = readState(s, defaults(), NOW);
  const mount = (name) =>
    watchOwnership(
      ownership,
      (o) => {
        applied.push(name);
        if (status.kind === 'waiting') status = statusAfterOwnership(s, o, read, read.state, NOW);
      },
      () => applied.push(`${name} lost`),
    );
  const stopFirst = mount('first'); // StrictMode: mount, unmount, mount again, all before the answer
  stopFirst();
  const stopSecond = mount('second');
  await tick();
  assert.deepEqual(applied, ['second'], 'the unmounted copy ignores the answer');
  assert.equal(status.kind, 'recovered');
  assert.equal(locks.requests.length, 1, 'the lock was requested once');
  assert.equal(s.writes.filter((k) => k.startsWith(KEPT_PREFIX)).length, 1, 'recovery ran once');
  stopSecond(); // full unmount, then a later remount reuses the answer and the held lock
  const stopThird = mount('third');
  await tick();
  assert.equal(applied.at(-1), 'third');
  assert.equal(s.writes.filter((k) => k.startsWith(KEPT_PREFIX)).length, 1, 'still recovered only once');
  locks.steal();
  await tick();
  assert.equal(applied.at(-1), 'third lost', 'only the mounted copy hears about a lost lock');
  assert.ok(!applied.includes('second lost') && !applied.includes('first lost'));
  stopThird();
});

// openTab without waiting for the answer, so edits can be tried while ownership is pending.
function startTab(storage, locks, timeoutMs) {
  const read = readState(storage, defaults(), NOW);
  const tab = { state: read.state, status: canSave(read.status) ? { kind: 'waiting' } : read.status, tried: [] };
  const ownership = requestTabOwnership(locks, timeoutMs);
  watchOwnership(ownership, (o) => { if (tab.status.kind === 'waiting') tab.status = statusAfterOwnership(storage, o, read, tab.state, NOW); }, () => { tab.status = { kind: 'otherTab' }; });
  tab.edit = (xp) => {
    tab.tried.push(xp);
    if (!canSave(tab.status)) return false;
    tab.state = { ...tab.state, xp };
    return saveState(storage, tab.state, NOW);
  };
  tab.ownership = ownership;
  return tab;
}
const delayedLocks = (ms) => {
  const real = fakeLocks();
  return { real, request: (n, o, cb) => new Promise((res, rej) => setTimeout(() => real.request(n, o, cb).then(res, rej), ms)) };
};

for (const [name, grantMs, timeoutMs, expected] of [
  ['delayed grant inside the timeout', 30, 50, 'ok'],
  ['grant after the timeout', 60, 20, 'noTabLock'],
]) {
  test(`web, ${name}: edits while pending are refused, not queued, and never applied later`, async () => {
    const s = fakeStorage({ [STORE_KEY]: envelope({ ...defaults(), xp: 5 }) });
    const tab = startTab(s, delayedLocks(grantMs), timeoutMs);
    assert.equal(tab.status.kind, 'waiting');
    assert.equal(tab.edit(111), false, 'refused while pending');
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(tab.edit(222), false, 'still refused');
    assert.equal(s.writes.length, 0, 'nothing written while pending');
    await new Promise((r) => setTimeout(r, grantMs + 20));
    assert.equal(tab.status.kind, expected);
    assert.equal(tab.state.xp, 5, 'the refused edits were not applied when the answer came');
    assert.equal(JSON.parse(s.data.get(STORE_KEY)).state.xp, 5, 'nor saved');
    assert.equal(tab.edit(333), expected === 'ok', 'a new edit after the answer works only if this tab owns');
    assert.equal(JSON.parse(s.data.get(STORE_KEY)).state.xp, expected === 'ok' ? 333 : 5);
  });
}

test('pending has a full-screen message instead of a banner', () => {
  assert.equal(storageMessage({ kind: 'waiting' }), null);
  assert.ok(PENDING_MESSAGE.length > 0);
});

// ---- Kept copies screen: read-only listing and viewing, with synthetic enumerable storage.
function listable(entries, { failLength = false, failKey = false, failRead = () => false } = {}) {
  const data = new Map(Object.entries(entries));
  const log = { reads: [], writes: 0 };
  return {
    data,
    log,
    get length() {
      if (failLength) throw new Error('length failed');
      return data.size;
    },
    key(i) {
      if (failKey) throw new Error('key failed');
      return [...data.keys()][i] ?? null;
    },
    getItem(k) {
      log.reads.push(k);
      if (failRead(k)) throw new Error('read failed');
      return data.has(k) ? data.get(k) : null;
    },
    setItem() {
      log.writes++;
      throw new Error('the kept copies screen must never write');
    },
  };
}
const contentKey = keptKeyFor('{broken');
const OLD = KEPT_PREFIX + '2026-12-17T02:00:00.000Z';
const mixed = () => ({
  [STORE_KEY]: envelope(defaults()),
  [contentKey]: '{broken',
  [OLD]: 'older text',
  [OLD + '-2']: 'older text, second',
  'dawbot.store.keptx': 'near miss',
  [KEPT_PREFIX]: 'prefix only',
  'other.app': 'not ours',
});

test('kept copies: lists only dawbot.store.kept.* keys, old time-named ones included, without reading contents', () => {
  const s = listable(mixed());
  const r = listKeptCopyKeys(s);
  assert.equal(r.ok, true);
  assert.deepEqual(r.keys, [contentKey, OLD, OLD + '-2'].sort());
  assert.deepEqual(s.log.reads, [], 'listing reads no contents');
  assert.equal(s.log.writes, 0);
});

test('kept copies: empty, and listing errors, are reported rather than thrown', () => {
  assert.deepEqual(listKeptCopyKeys(listable({ [STORE_KEY]: 'x', other: 'y' })), { ok: true, keys: [] });
  assert.deepEqual(listKeptCopyKeys(listable(mixed(), { failLength: true })), { ok: false });
  assert.deepEqual(listKeptCopyKeys(listable(mixed(), { failKey: true })), { ok: false });
  assert.deepEqual(listKeptCopyKeys(undefined), { ok: false });
});

test('kept copies: names are described by kind', () => {
  assert.equal(describeKeptKey(contentKey).kind, 'content');
  assert.deepEqual(describeKeptKey(OLD), { kind: 'time', at: '2026-12-17T02:00:00.000Z' });
  assert.equal(describeKeptKey(OLD + '-2').kind, 'time');
  assert.equal(describeKeptKey(KEPT_PREFIX + 'hand-made').kind, 'other');
  assert.equal(describeKeptKey(KEPT_PREFIX + '2026-13-45T99:99:99Z').kind, 'other', 'an impossible date is not a time name');
});

test('kept copies: one selected copy shows exact text and sizes', () => {
  const text = 'G♯ · 🎹 ünïcödé\n';
  const s = listable({ [contentKey]: text });
  const r = readKeptCopy(s, contentKey);
  assert.deepEqual(r, { ok: true, characters: text.length, bytes: Buffer.byteLength(text, 'utf8'), preview: text, truncated: false });
  assert.deepEqual(s.log.reads, [contentKey], 'only the selected key is read');
  assert.equal(readKeptCopy(listable({ [contentKey]: '' }), contentKey).preview, '');
});

test('kept copies: refuses keys outside the prefix, and reports missing or unreadable copies', () => {
  const s = listable(mixed(), { failRead: (k) => k === OLD });
  for (const key of [STORE_KEY, 'dawbot.store.keptx', KEPT_PREFIX, 'other.app']) assert.deepEqual(readKeptCopy(s, key), { ok: false, reason: 'notKept' }, key);
  assert.deepEqual(s.log.reads, [], 'refused keys are not even read');
  assert.deepEqual(readKeptCopy(s, KEPT_PREFIX + 'gone'), { ok: false, reason: 'missing' });
  assert.deepEqual(readKeptCopy(s, OLD), { ok: false, reason: 'unreadable' });
  assert.deepEqual(readKeptCopy(undefined, OLD), { ok: false, reason: 'unreadable' });
});

test('kept copies: large copies show a bounded preview that never splits a character', () => {
  const big = 'x'.repeat(50000);
  const r = readKeptCopy(listable({ [contentKey]: big }), contentKey);
  assert.equal(r.preview.length, KEPT_PREVIEW_LIMIT);
  assert.equal(r.truncated, true);
  assert.equal(r.characters, 50000);
  const straddle = 'a'.repeat(KEPT_PREVIEW_LIMIT - 1) + '🎹' + 'b'.repeat(10); // the emoji's two halves cross the limit
  const s = readKeptCopy(listable({ [contentKey]: straddle }), contentKey);
  assert.equal(s.preview.length, KEPT_PREVIEW_LIMIT - 1);
  assert.equal(s.preview.at(-1), 'a', 'the emoji is left out whole, not cut in half');
  assert.equal(s.truncated, true);
  assert.equal(readKeptCopy(listable({ [contentKey]: 'x'.repeat(KEPT_PREVIEW_LIMIT) }), contentKey).truncated, false, 'exactly at the limit is shown whole');
});

test('kept copies: UTF-8 byte counts match Node on random text, including lone surrogates', () => {
  const pool = ['a', 'é', '♯', '🎹', '\ud800', '\udc00', '\u0000', '中', '\n'];
  for (let n = 0; n < 500; n++) {
    let t = '';
    for (let i = 0; i < (n % 40) + 1; i++) t += pool[(n * 7 + i * 13) % pool.length];
    assert.equal(utf8Length(t), Buffer.byteLength(t, 'utf8'), JSON.stringify(t));
  }
});

test('kept copies: listing and viewing everything never writes and leaves every byte as it was', () => {
  const s = listable(mixed());
  const before = new Map(s.data);
  const { keys } = listKeptCopyKeys(s);
  for (const k of keys) readKeptCopy(s, k);
  for (const k of [...before.keys()]) readKeptCopy(s, k);
  assert.equal(s.log.writes, 0);
  assert.deepEqual(s.data, before);
  assert.ok(keys.every(isKeptKey));
});

test('version 1 saves drop the sample content but keep what the person made', () => {
  const v1 = {
    daw: 'logic', level: 'tracks', topics: ['beats'], dailyMinutes: 15, streak: 13, xp: 340, minutesToday: 6,
    ideas: [
      { id: 'i1', kind: 'hum', title: 'Hummed hook', meta: 'Today', projectId: 'night-drive', section: 'Hook' },
      { id: 'i101', kind: 'note', title: 'My lyric', meta: 'Today', projectId: null },
    ],
    projects: [
      { id: 'night-drive', name: 'Night Drive', daw: 'Ableton Live 12', bpm: 92, key: 'F minor', status: 'synced', sections: [] },
      { id: 'my-song-102', name: 'My song', daw: 'Logic Pro', bpm: 90, key: 'C major', status: 'phone', sections: [] },
    ],
  };
  const s = fakeStorage({ [STORE_KEY]: envelope(v1, 1) });
  const fresh = { ...defaults(), name: '', onboarded: false, streak: 0, bestStreak: 0, lastActiveDay: null, xp: 0, minutesToday: 0, completed: [], ideas: [], projects: [] };
  const r = loadState(s, fresh, NOW);
  assert.equal(r.status.kind, 'ok');
  assert.deepEqual(r.state.ideas.map((i) => i.id), ['i101']);
  assert.deepEqual(r.state.projects.map((p) => p.id), ['my-song-102']);
  assert.equal(r.state.daw, 'logic');
  assert.equal(r.state.dailyMinutes, 15);
  assert.equal(r.state.streak, 0);
  assert.equal(r.state.xp, 0);
  assert.equal(r.state.onboarded, false);
});

test('a streak ends when the last lesson was before yesterday', () => {
  const yesterday = localDay(new Date(2026, 11, 16));
  const older = localDay(new Date(2026, 11, 14));
  const kept = loadState(fakeStorage({ [STORE_KEY]: envelope({ ...defaults(), lastActiveDay: yesterday }) }), defaults(), NOW);
  assert.equal(kept.state.streak, 13);
  const ended = loadState(fakeStorage({ [STORE_KEY]: envelope({ ...defaults(), lastActiveDay: older }) }), defaults(), NOW);
  assert.equal(ended.state.streak, 0);
  assert.equal(ended.state.bestStreak, 21);
});
