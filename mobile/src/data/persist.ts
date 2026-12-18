// Saving and restoring the app state on the device. No imports, so scripts/check-persist.mjs can
// test it with plain Node. Saved data that can't be used as-is is copied to a "kept" key before
// anything overwrites it, and a save from a newer app version is never written over.

export const DAW_IDS = ['ableton', 'logic', 'fl', 'protools', 'studiopro', 'cubase', 'garageband', 'unsure'] as const;
export const LEVELS = ['new', 'starting', 'tracks', 'releasing'] as const;
export const TOPICS = ['beats', 'chords', 'vocals', 'sound', 'mixing', 'arrangement', 'theory', 'daw'] as const;
export const IDEA_KINDS = ['hum', 'chords', 'beat', 'note'] as const;
export const PROJECT_STATUSES = ['synced', 'phone', 'studio'] as const;

export type DawId = (typeof DAW_IDS)[number];
export type Level = (typeof LEVELS)[number];
export type Topic = (typeof TOPICS)[number];
export type IdeaKind = (typeof IDEA_KINDS)[number];

export type Idea = {
  id: string;
  kind: IdeaKind;
  title: string;
  meta: string;
  projectId: string | null;
  section?: string;
};

export type Project = {
  id: string;
  name: string;
  daw: string;
  bpm: number;
  key: string;
  status: (typeof PROJECT_STATUSES)[number];
  sections: { name: string; sketched: boolean }[];
};

export type State = {
  daw: DawId;
  level: Level;
  topics: Topic[];
  dailyMinutes: number;
  streak: number;
  xp: number;
  minutesToday: number;
  ideas: Idea[];
  projects: Project[];
};

export const STORE_KEY = 'dawbot.store';
export const KEPT_PREFIX = 'dawbot.store.kept.';
export const SAVE_VERSION = 1;

// The subset of the Web Storage API we use; globalThis.localStorage on device (expo-sqlite) and web.
export type KeyValueStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

export type PersistStatus =
  | { kind: 'ok' }
  | { kind: 'recovered'; keptKey: string } // saved data was unreadable; a copy was kept, started from defaults
  | { kind: 'partial'; keptKey: string; dropped: number } // some saved values were invalid; a copy was kept
  | { kind: 'newer'; version: number } // saved by a newer app; never written over
  | { kind: 'readOnly' } // storage could not be read, or a copy could not be kept
  | { kind: 'saveFailed' }; // the last save failed; the next change or a retry tries again

export const canSave = (s: PersistStatus) => s.kind !== 'newer' && s.kind !== 'readOnly';

// Older save versions convert step by step to SAVE_VERSION. A version with no step here is unreadable.
const MIGRATIONS: Record<number, (state: unknown) => unknown> = {};

export const localDay = (now: Date) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => isStr(v) && (list as readonly string[]).includes(v);

function toIdea(v: unknown): Idea | null {
  if (!isObj(v)) return null;
  const { id, kind, title, meta, projectId, section } = v;
  if (!isStr(id) || !oneOf(IDEA_KINDS, kind) || !isStr(title) || !isStr(meta)) return null;
  if (projectId !== null && !isStr(projectId)) return null;
  if (section !== undefined && !isStr(section)) return null;
  return section === undefined ? { id, kind, title, meta, projectId } : { id, kind, title, meta, projectId, section };
}

function toProject(v: unknown): Project | null {
  if (!isObj(v)) return null;
  const { id, name, daw, bpm, key, status, sections } = v;
  if (!isStr(id) || !isStr(name) || !isStr(daw) || !isCount(bpm) || !isStr(key) || !oneOf(PROJECT_STATUSES, status)) return null;
  if (!Array.isArray(sections) || !sections.every((s) => isObj(s) && isStr(s.name) && typeof s.sketched === 'boolean')) return null;
  return { id, name, daw, bpm, key, status, sections: sections.map((s) => ({ name: s.name as string, sketched: s.sketched as boolean })) };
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
  return {
    state: {
      daw: pick(v.daw, (x): x is DawId => oneOf(DAW_IDS, x), defaults.daw),
      level: pick(v.level, (x): x is Level => oneOf(LEVELS, x), defaults.level),
      topics,
      dailyMinutes: pick(v.dailyMinutes, isCount, defaults.dailyMinutes),
      streak: pick(v.streak, isCount, defaults.streak),
      xp: pick(v.xp, isCount, defaults.xp),
      minutesToday: pick(v.minutesToday, isCount, defaults.minutesToday),
      ideas: toList(v.ideas, toIdea, defaults.ideas, drop),
      projects: toList(v.projects, toProject, defaults.projects, drop),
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

export function loadState(storage: KeyValueStorage | undefined, defaults: State, now: Date): { state: State; status: PersistStatus } {
  if (storage === undefined) return { state: defaults, status: { kind: 'readOnly' } };
  let raw: string | null;
  try {
    raw = storage.getItem(STORE_KEY);
  } catch {
    return { state: defaults, status: { kind: 'readOnly' } };
  }
  if (raw === null) return { state: defaults, status: { kind: 'ok' } };

  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    envelope = undefined;
  }
  let version = isObj(envelope) ? envelope.v : undefined;
  if (typeof version === 'number' && Number.isInteger(version) && version > SAVE_VERSION) {
    return { state: defaults, status: { kind: 'newer', version } };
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

  if (readable && restored.dropped === 0) return { state, status: { kind: 'ok' } };
  // Nothing is written until the original is safely kept. If keeping it fails, never write at all.
  const keptKey = keepCopy(storage, raw);
  if (keptKey === null) return { state, status: { kind: 'readOnly' } };
  // Replace the main save only if it still holds the text just copied: another web tab may have saved meanwhile.
  // shortcut: this check and the write are not atomic across tabs (browsers have no cross-tab lock).
  // If the write fails, the next launch finds the same text and reuses the same verified copy.
  let unchanged = false;
  try {
    unchanged = storage.getItem(STORE_KEY) === raw;
  } catch {
    unchanged = false;
  }
  if (unchanged) saveState(storage, state, now);
  return { state, status: readable ? { kind: 'partial', keptKey, dropped: restored.dropped } : { kind: 'recovered', keptKey } };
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

// New ids continue above every saved "i<n>" idea id and "<slug>-<n>" project id, so a reload never reuses one.
export function nextIdAfter(state: State, floor = 100): number {
  let max = floor - 1;
  for (const { id } of state.ideas) {
    const m = /^i(\d+)$/.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  for (const { id } of state.projects) {
    const m = /-(\d+)$/.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max + 1;
}
