// Saving and restoring the app state on the device. No imports, so scripts/check-persist.mjs can
// test it with plain Node. Saved data that can't be used as-is is copied to a "kept" key before
// anything overwrites it, and a save from a newer app version is never written over.

export const DAW_IDS = ['ableton', 'logic', 'fl', 'protools', 'studiopro', 'cubase', 'garageband', 'unsure'] as const;
export const LEVELS = ['new', 'starting', 'tracks', 'releasing'] as const;
export const TOPICS = ['beats', 'chords', 'vocals', 'sound', 'mixing', 'arrangement', 'theory', 'daw'] as const;
export const IDEA_KINDS = ['hum', 'chords', 'beat', 'note', 'clip', 'midi'] as const;
export const PROJECT_STATUSES = ['synced', 'phone', 'studio'] as const;

export type DawId = (typeof DAW_IDS)[number];
export type Level = (typeof LEVELS)[number];
export type Topic = (typeof TOPICS)[number];
export type IdeaKind = (typeof IDEA_KINDS)[number];

export const MODES = ['major', 'minor'] as const;
export const SOUNDS = ['piano', 'pad', 'pluck', 'bass', 'club', '808'] as const; // the last two are drum kits
export const DRUM_ROW_IDS = ['kick', 'snare', 'clap', 'hat', 'open', 'perc'] as const;
export const CLIP_SOURCES = ['music', 'sound', 'library', 'youtube'] as const;
export type Mode = (typeof MODES)[number];
export type Sound = (typeof SOUNDS)[number];
export type DrumRow = (typeof DRUM_ROW_IDS)[number];
export type ClipSource = (typeof CLIP_SOURCES)[number];

export type Note = { pitch: number; start: number; length: number; velocity: number }; // MIDI pitch; start and length in beats
export type Pattern = Record<DrumRow, number[]>; // which of the 16 steps play
export type ChordsData = { type: 'chords'; root: number; mode: Mode; bpm: number; sound: Sound; slots: number[] }; // slots: 0-6, the chord on that step of the key, one per bar
export type BeatData = { type: 'beat'; bpm: number; swing: number; kit: Sound; a: Pattern; b: Pattern };
export type HumData = {
  type: 'hum';
  file: string; // the recording itself
  seconds: number;
  notes: Note[]; // as sung: start and length in SECONDS. humNotes() lines them up to beats.
  bpm: number;
  root: number;
  mode: Mode;
  grid: number; // in beats; 0 leaves the timing as sung
  snap: boolean;
};
export type MidiData = { type: 'midi'; prompt: string; bpm: number; beats: number; sound: Sound; notes: Note[] };
export type ClipData = { type: 'clip'; source: ClipSource; file: string; seconds: number; bpm?: number; prompt?: string; credit?: string; parts?: boolean };
export type NoteData = { type: 'note'; text: string };
export type IdeaData = ChordsData | BeatData | HumData | MidiData | ClipData | NoteData;

export type Idea = {
  id: string;
  kind: IdeaKind;
  title: string;
  meta: string;
  projectId: string | null;
  section?: string;
  data?: IdeaData; // missing on ideas saved before version 3, which kept only their description
  createdAt?: number; // milliseconds
  updatedAt?: number;
};

export type Project = {
  id: string;
  name: string;
  daw: string;
  bpm: number;
  key: string;
  status: (typeof PROJECT_STATUSES)[number];
  sections: { name: string; sketched: boolean }[];
  createdAt?: number;
  updatedAt?: number;
};

export type State = {
  name: string;
  onboarded: boolean;
  daw: DawId;
  level: Level;
  topics: Topic[];
  dailyMinutes: number;
  streak: number;
  bestStreak: number;
  lastActiveDay: string | null; // local YYYY-MM-DD of the last finished lesson
  xp: number;
  minutesToday: number;
  completed: string[]; // ids of finished lessons
  ideas: Idea[];
  projects: Project[];
  changedAt: number; // when the name or a choice (DAW, level, topics, goal) last changed, for syncing
  deleted: Record<string, number>; // ids of deleted ideas and projects, and when, so a sync doesn't bring them back
};

export const STORE_KEY = 'dawbot.store';
export const KEPT_PREFIX = 'dawbot.store.kept.';
export const SAVE_VERSION = 3;

// The subset of the Web Storage API we use; globalThis.localStorage on device (expo-sqlite) and web.
export type KeyValueStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

export type PersistStatus =
  | { kind: 'ok' }
  | { kind: 'recovered'; keptKey: string } // saved data was unreadable; a copy was kept, started from defaults
  | { kind: 'partial'; keptKey: string; dropped: number } // some saved values were invalid; a copy was kept
  | { kind: 'newer'; version: number } // saved by a newer app; never written over
  | { kind: 'readOnly' } // storage could not be read, or a copy could not be kept
  | { kind: 'saveFailed' } // the last save failed; the next change or a retry tries again
  | { kind: 'waiting' } // web: asking the browser whether this tab may save
  | { kind: 'otherTab' } // web: another tab saves, or saved since this tab started; this tab never writes
  | { kind: 'noTabLock' }; // web: tabs can't be coordinated here, so this tab never writes

const NO_SAVE: PersistStatus['kind'][] = ['newer', 'readOnly', 'waiting', 'otherTab', 'noTabLock'];
export const canSave = (s: PersistStatus) => !NO_SAVE.includes(s.kind);

// Sample content that test builds (save version 1) started with. Version 2 starts empty.
const SAMPLE_IDEA_IDS = ['i1', 'i2', 'i3', 'i4'];
const SAMPLE_PROJECT_IDS = ['night-drive', 'summer-flip', 'sunday-samples'];

// Older save versions convert step by step to SAVE_VERSION. A version with no step here is unreadable.
const MIGRATIONS: Record<number, (state: unknown) => unknown> = {
  // 1 → 2: drop the sample ideas, projects and progress; keep everything the person made and chose.
  1: (state) => {
    if (!isObj(state)) return state;
    const keep = (list: unknown, sample: string[]) =>
      Array.isArray(list) ? list.filter((x) => !(isObj(x) && isStr(x.id) && sample.includes(x.id))) : list;
    const { streak: _streak, xp: _xp, minutesToday: _minutes, ...rest } = state;
    return { ...rest, ideas: keep(state.ideas, SAMPLE_IDEA_IDS), projects: keep(state.projects, SAMPLE_PROJECT_IDS) };
  },
  // 2 → 3: only adds fields (what's inside an idea, times, deletions). Missing ones take defaults.
  2: (state) => state,
};

export const localDay = (now: Date) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

export const dayBefore = (now: Date) => localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

// A streak survives only while the last lesson was today or yesterday.
export const settleStreak = (s: State, now: Date): State =>
  s.streak > 0 && s.lastActiveDay !== localDay(now) && s.lastActiveDay !== dayBefore(now) ? { ...s, streak: 0 } : s;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => isStr(v) && (list as readonly string[]).includes(v);

const within = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
const isStep = (v: unknown, max: number) => within(v, 0, max) && Number.isInteger(v);
const isTempo = (v: unknown): v is number => within(v, 20, 300);
const isNote = (v: unknown): v is Note =>
  isObj(v) && isStep(v.pitch, 127) && within(v.start, 0, 1e5) && within(v.length, 0, 1e5) && within(v.velocity, 1, 127);
const isNotes = (v: unknown): v is Note[] => Array.isArray(v) && v.length <= 5000 && v.every(isNote);
const isPattern = (v: unknown): v is Pattern =>
  isObj(v) && DRUM_ROW_IDS.every((row) => Array.isArray(v[row]) && (v[row] as unknown[]).every((x) => isStep(x, 15)));
const optional = (v: unknown, ok: (x: unknown) => boolean) => v === undefined || ok(v);

// Recordings and sounds are files next to the save, named after their idea. The server takes the same names.
export const isFileName = (v: unknown): v is string => isStr(v) && /^[a-z0-9-]{8,64}\.(wav|mp3|m4a|webm)$/.test(v);

export function isIdeaData(v: unknown): v is IdeaData {
  if (!isObj(v)) return false;
  const key = isStep(v.root, 11) && oneOf(MODES, v.mode);
  switch (v.type) {
    case 'chords':
      return key && isTempo(v.bpm) && oneOf(SOUNDS, v.sound) && Array.isArray(v.slots) && v.slots.length <= 16 && v.slots.every((x) => isStep(x, 6));
    case 'beat':
      return isTempo(v.bpm) && within(v.swing, 0, 100) && oneOf(SOUNDS, v.kit) && isPattern(v.a) && isPattern(v.b);
    case 'hum':
      return key && isTempo(v.bpm) && isFileName(v.file) && isCount(v.seconds) && isNotes(v.notes) && within(v.grid, 0, 4) && typeof v.snap === 'boolean';
    case 'midi':
      return isTempo(v.bpm) && isStr(v.prompt) && within(v.beats, 1, 256) && oneOf(SOUNDS, v.sound) && isNotes(v.notes);
    case 'clip':
      return oneOf(CLIP_SOURCES, v.source) && isFileName(v.file) && isCount(v.seconds) && optional(v.bpm, isTempo) && optional(v.prompt, isStr) && optional(v.credit, isStr) && optional(v.parts, (x) => typeof x === 'boolean');
    case 'note':
      return isStr(v.text);
    default:
      return false;
  }
}

function toIdea(v: unknown): Idea | null {
  if (!isObj(v)) return null;
  const { id, kind, title, meta, projectId, section, data, createdAt, updatedAt } = v;
  if (!isStr(id) || !oneOf(IDEA_KINDS, kind) || !isStr(title) || !isStr(meta)) return null;
  if (projectId !== null && !isStr(projectId)) return null;
  if (section !== undefined && !isStr(section)) return null;
  if (data !== undefined && !(isIdeaData(data) && data.type === kind)) return null;
  if ((createdAt !== undefined && !isCount(createdAt)) || (updatedAt !== undefined && !isCount(updatedAt))) return null;
  const idea: Idea = { id, kind, title, meta, projectId };
  if (section !== undefined) idea.section = section;
  if (data !== undefined) idea.data = data as IdeaData;
  if (createdAt !== undefined) idea.createdAt = createdAt;
  if (updatedAt !== undefined) idea.updatedAt = updatedAt;
  return idea;
}

function toProject(v: unknown): Project | null {
  if (!isObj(v)) return null;
  const { id, name, daw, bpm, key, status, sections, createdAt, updatedAt } = v;
  if (!isStr(id) || !isStr(name) || !isStr(daw) || !isCount(bpm) || !isStr(key) || !oneOf(PROJECT_STATUSES, status)) return null;
  if (!Array.isArray(sections) || !sections.every((s) => isObj(s) && isStr(s.name) && typeof s.sketched === 'boolean')) return null;
  if ((createdAt !== undefined && !isCount(createdAt)) || (updatedAt !== undefined && !isCount(updatedAt))) return null;
  const project: Project = { id, name, daw, bpm, key, status, sections: sections.map((s) => ({ name: s.name as string, sketched: s.sketched as boolean })) };
  if (createdAt !== undefined) project.createdAt = createdAt;
  if (updatedAt !== undefined) project.updatedAt = updatedAt;
  return project;
}

// Keeps valid items with unique ids; counts everything left out.
function toList<T extends { id: string }>(v: unknown, parse: (x: unknown) => T | null, fallback: T[], drop: () => void): T[] {
  if (v === undefined) return fallback;
  if (!Array.isArray(v)) {
    drop();
    return fallback;
  }
  const seen = new Set<string>();
  const out: T[] = [];
  for (const x of v) {
    const item = parse(x);
    if (item === null || seen.has(item.id)) {
      drop();
      continue;
    }
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

// Missing fields take defaults (nothing is lost). Present but invalid values count as dropped.
export function restoreState(v: Obj, defaults: State): { state: State; dropped: number } {
  let dropped = 0;
  const drop = () => void dropped++;
  const pick = <T>(value: unknown, ok: (x: unknown) => x is T, fallback: T): T => {
    if (value === undefined) return fallback;
    if (ok(value)) return value;
    drop();
    return fallback;
  };
  let topics = defaults.topics;
  if (v.topics !== undefined) {
    if (!Array.isArray(v.topics)) drop();
    else {
      topics = [];
      for (const t of v.topics) {
        if (oneOf(TOPICS, t) && !topics.includes(t)) topics.push(t);
        else drop();
      }
    }
  }
  let completed = defaults.completed;
  if (v.completed !== undefined) {
    if (!Array.isArray(v.completed)) drop();
    else {
      completed = [];
      for (const c of v.completed) {
        if (isStr(c) && !completed.includes(c)) completed.push(c);
        else drop();
      }
    }
  }
  return {
    state: {
      name: pick(v.name, isStr, defaults.name),
      onboarded: pick(v.onboarded, (x): x is boolean => typeof x === 'boolean', defaults.onboarded),
      daw: pick(v.daw, (x): x is DawId => oneOf(DAW_IDS, x), defaults.daw),
      level: pick(v.level, (x): x is Level => oneOf(LEVELS, x), defaults.level),
      topics,
      dailyMinutes: pick(v.dailyMinutes, isCount, defaults.dailyMinutes),
      streak: pick(v.streak, isCount, defaults.streak),
      bestStreak: pick(v.bestStreak, isCount, defaults.bestStreak),
      lastActiveDay: pick(v.lastActiveDay, (x): x is string | null => x === null || isDay(x), defaults.lastActiveDay),
      xp: pick(v.xp, isCount, defaults.xp),
      minutesToday: pick(v.minutesToday, isCount, defaults.minutesToday),
      completed,
      ideas: toList(v.ideas, toIdea, defaults.ideas, drop),
      projects: toList(v.projects, toProject, defaults.projects, drop),
      changedAt: pick(v.changedAt, isCount, defaults.changedAt),
      deleted: pick(v.deleted, (x): x is Record<string, number> => isObj(x) && Object.values(x).every(isCount), defaults.deleted),
    },
    dropped,
  };
}

// 53-bit string hash (cyrb53). Only names kept copies; every use compares the full text.
function hash53(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// Kept copies are named after their content, so keeping the same text twice reuses one copy.
export const keptKeyFor = (raw: string) => `${KEPT_PREFIX}${raw.length}-${hash53(raw)}`;

// Keeps an exact copy of raw saved text and returns its key, or null if it can't be kept safely.
// An existing copy is reused only if its text is identical; any other text at that key is left alone
// and keeping fails, so nothing is ever overwritten or deleted.
export function keepCopy(storage: KeyValueStorage, raw: string): string | null {
  try {
    const key = keptKeyFor(raw);
    const existing = storage.getItem(key);
    if (existing !== null) return existing === raw ? key : null;
    storage.setItem(key, raw);
    return storage.getItem(key) === raw ? key : null;
  } catch {
    return null;
  }
}

// What a launch found. `raw` is the main save's text as read (undefined if it couldn't be read).
// `recover` is set when that text must be kept before anything replaces it.
export type ReadResult = {
  state: State;
  status: PersistStatus;
  raw: string | null | undefined;
  recover: { raw: string; readable: boolean; dropped: number } | null;
};

// Reads the saved state. Never writes.
export function readState(storage: KeyValueStorage | undefined, defaults: State, now: Date): ReadResult {
  const none = { raw: undefined, recover: null };
  if (storage === undefined) return { state: defaults, status: { kind: 'readOnly' }, ...none };
  let raw: string | null;
  try {
    raw = storage.getItem(STORE_KEY);
  } catch {
    return { state: defaults, status: { kind: 'readOnly' }, ...none };
  }
  if (raw === null) return { state: defaults, status: { kind: 'ok' }, raw, recover: null };

  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    envelope = undefined;
  }
  let version = isObj(envelope) ? envelope.v : undefined;
  if (typeof version === 'number' && Number.isInteger(version) && version > SAVE_VERSION) {
    return { state: defaults, status: { kind: 'newer', version }, raw, recover: null };
  }

  let saved: unknown = isObj(envelope) ? envelope.state : undefined;
  while (typeof version === 'number' && Number.isInteger(version) && version >= 1 && version < SAVE_VERSION && MIGRATIONS[version]) {
    saved = MIGRATIONS[version](saved);
    version++;
  }
  const readable = isObj(envelope) && version === SAVE_VERSION && isObj(saved);
  const restored = readable ? restoreState(saved as Obj, defaults) : { state: defaults, dropped: 0 };
  let state = restored.state;
  // Minutes practised only count for the day they were saved on.
  if (readable && isObj(envelope) && envelope.day !== localDay(now)) state = { ...state, minutesToday: 0 };
  state = settleStreak(state, now);

  if (readable && restored.dropped === 0) return { state, status: { kind: 'ok' }, raw, recover: null };
  return { state, status: { kind: 'ok' }, raw, recover: { raw, readable, dropped: restored.dropped } };
}

const mainUnchanged = (storage: KeyValueStorage, raw: string | null | undefined) => {
  try {
    return raw !== undefined && storage.getItem(STORE_KEY) === raw;
  } catch {
    return false;
  }
};

// Keeps an exact copy of a broken save, then replaces it with `state`. Nothing is written until the copy
// is verified, and the main save is replaced only if it still holds the copied text.
// If that write fails, the next launch finds the same text and reuses the same verified copy.
export function commitRecovery(storage: KeyValueStorage, recover: NonNullable<ReadResult['recover']>, state: State, now: Date): PersistStatus {
  const keptKey = keepCopy(storage, recover.raw);
  if (keptKey === null) return { kind: 'readOnly' };
  if (mainUnchanged(storage, recover.raw)) saveState(storage, state, now);
  return recover.readable ? { kind: 'partial', keptKey, dropped: recover.dropped } : { kind: 'recovered', keptKey };
}

// One launch where no other instance can write at the same time (iOS, Android, or the web tab that owns the lock).
export function loadState(storage: KeyValueStorage | undefined, defaults: State, now: Date): { state: State; status: PersistStatus } {
  const read = readState(storage, defaults, now);
  if (read.recover === null || storage === undefined) return { state: read.state, status: read.status };
  return { state: read.state, status: commitRecovery(storage, read.recover, read.state, now) };
}

// Web tabs share one storage. Only the tab holding this browser lock writes; the browser releases it
// when that tab closes. Other tabs never queue for it, since they'd then write data read before it changed.
export const TAB_LOCK = 'dawbot.store';
export type TabLocks = {
  request(name: string, options: { ifAvailable: boolean }, callback: (lock: unknown) => Promise<void> | void): Promise<unknown>;
};
export type Ownership = 'owner' | 'otherTab' | 'unsupported';

export type TabOwnership = {
  result: Promise<Ownership>;
  // Called if ownership ends while the tab is open (another script took the lock with `steal`). Returns an unsubscribe.
  onLost(listener: () => void): () => void;
};

// Asks once whether this tab may write. The lock is held until the tab closes, unless the answer came too late,
// in which case it's released straight away so it can't lock out other tabs.
export function requestTabOwnership(locks: TabLocks | undefined, timeoutMs = 3000): TabOwnership {
  const listeners = new Set<() => void>();
  let owned = false;
  let lost = false;
  const markLost = () => {
    if (!owned || lost) return;
    lost = true;
    for (const l of [...listeners]) l();
  };
  const result = new Promise<Ownership>((resolve) => {
    let settled = false;
    const done = (o: Ownership) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(o);
    };
    // No answer in time: treat as unsupported, so this tab never writes.
    const timer = setTimeout(() => done('unsupported'), timeoutMs);
    if (!locks) return done('unsupported');
    try {
      locks
        .request(TAB_LOCK, { ifAvailable: true }, (lock) => {
          if (settled) return; // answered too late: release it again
          if (lock === null) return done('otherTab');
          owned = true;
          done('owner');
          return new Promise<void>(() => {}); // held until this tab closes
        })
        // The request settles only when a held lock ends early; before a grant it means the API failed.
        .then(markLost, () => (owned ? markLost() : done('unsupported')));
    } catch {
      done('unsupported');
    }
  });
  return {
    result,
    onLost: (listener) => {
      listeners.add(listener);
      if (lost) listener();
      return () => listeners.delete(listener);
    },
  };
}

// Connects one mounted store to the tab's ownership. Safe to mount, unmount and mount again (React StrictMode,
// fast refresh): callbacks from an unmounted store do nothing, and its listener is removed.
export function watchOwnership(ownership: TabOwnership, onResult: (o: Ownership) => void, onLost: () => void): () => void {
  let live = true;
  void ownership.result.then((o) => {
    if (live) onResult(o);
  });
  const unsubscribe = ownership.onLost(() => {
    if (live) onLost();
  });
  return () => {
    live = false;
    unsubscribe();
  };
}

// What a web tab may do once the browser has answered. Only the owner writes, and only if the save is
// still exactly what this tab read at startup.
export function statusAfterOwnership(storage: KeyValueStorage | undefined, ownership: Ownership, read: ReadResult, state: State, now: Date): PersistStatus {
  if (ownership === 'otherTab') return { kind: 'otherTab' };
  if (ownership === 'unsupported' || storage === undefined) return { kind: 'noTabLock' };
  if (!canSave(read.status)) return read.status;
  if (!mainUnchanged(storage, read.raw)) {
    try {
      storage.getItem(STORE_KEY);
    } catch {
      return { kind: 'readOnly' };
    }
    return { kind: 'otherTab' };
  }
  return read.recover ? commitRecovery(storage, read.recover, state, now) : read.status;
}

export function saveState(storage: KeyValueStorage | undefined, state: State, now: Date): boolean {
  if (storage === undefined) return false;
  try {
    storage.setItem(STORE_KEY, JSON.stringify({ v: SAVE_VERSION, day: localDay(now), state }));
    return true;
  } catch {
    return false;
  }
}

// ---- Kept copies, read-only. Nothing here writes, so it needs no tab lock.

export type ListableStorage = { readonly length: number; key(index: number): string | null; getItem(key: string): string | null };
export const isKeptKey = (key: string) => key.startsWith(KEPT_PREFIX) && key.length > KEPT_PREFIX.length;

// Every kept copy's key, both content-named and older time-named ones. Contents are not read here.
export function listKeptCopyKeys(storage: ListableStorage | undefined): { ok: true; keys: string[] } | { ok: false } {
  if (storage === undefined) return { ok: false };
  try {
    const keys = new Set<string>();
    const count = storage.length;
    for (let i = 0; i < count; i++) {
      const key = storage.key(i);
      if (key !== null && isKeptKey(key)) keys.add(key);
    }
    return { ok: true, keys: [...keys].sort() };
  } catch {
    return { ok: false };
  }
}

// How a kept key was named: after its content (current), at a time (older builds), or neither.
export function describeKeptKey(key: string): { kind: 'content'; hash: string } | { kind: 'time'; at: string } | { kind: 'other' } {
  const name = key.slice(KEPT_PREFIX.length);
  const content = /^\d+-([0-9a-z]+)$/.exec(name);
  if (content) return { kind: 'content', hash: content[1] };
  const time = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)(?:-\d+)?$/.exec(name);
  if (time && !Number.isNaN(Date.parse(time[1]))) return { kind: 'time', at: time[1] };
  return { kind: 'other' };
}

export const utf8Length = (text: string) => {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
};

// Most characters of a kept copy shown at once, so a large copy can't freeze the screen.
export const KEPT_PREVIEW_LIMIT = 20000;

export type KeptCopyView =
  | { ok: true; characters: number; bytes: number; preview: string; truncated: boolean }
  | { ok: false; reason: 'notKept' | 'missing' | 'unreadable' };

// Reads one selected kept copy. Refuses any key outside the kept prefix. Never writes.
export function readKeptCopy(storage: ListableStorage | undefined, key: string, limit = KEPT_PREVIEW_LIMIT): KeptCopyView {
  if (!isKeptKey(key)) return { ok: false, reason: 'notKept' };
  if (storage === undefined) return { ok: false, reason: 'unreadable' };
  let text: string | null;
  try {
    text = storage.getItem(key);
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  if (text === null) return { ok: false, reason: 'missing' };
  let end = Math.min(limit, text.length);
  if (end < text.length && end > 0 && (text.charCodeAt(end - 1) & 0xfc00) === 0xd800) end--; // don't split a surrogate pair
  return { ok: true, characters: text.length, bytes: utf8Length(text), preview: text.slice(0, end), truncated: end < text.length };
}
