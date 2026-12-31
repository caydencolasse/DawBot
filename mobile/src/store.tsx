import 'expo-sqlite/localStorage/install'; // SQLite-backed globalThis.localStorage on device; no-op on web
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { describe } from './music/song';
import { clearFiles, deleteFile } from './files';
import { ideaFile } from './data/sync';
import {
  canSave,
  commitRecovery,
  dayBefore,
  localDay,
  readState,
  requestTabOwnership,
  saveState,
  statusAfterOwnership,
  watchOwnership,
  type TabLocks,
  type TabOwnership,
  type DawId,
  type Idea,
  type IdeaData,
  type ListableStorage,
  type Level,
  type PersistStatus,
  type Project,
  type State,
  type Topic,
} from './data/persist';

export type { Idea, IdeaKind, Level, Project, Topic } from './data/persist';
export type Appearance = 'system' | 'light' | 'dark';

// The theme choice is stored on its own key, apart from the app's saved data.
const APPEARANCE_KEY = 'dawbot.appearance';
function readAppearance(): Appearance {
  try {
    const v = globalThis.localStorage?.getItem(APPEARANCE_KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

type Actions = {
  appearance: Appearance;
  setAppearance: (a: Appearance) => void;
  storage: PersistStatus;
  retrySave: () => void;
  dismissStorageNotice: () => void;
  setName: (name: string) => void;
  finishOnboarding: () => void;
  startOver: () => void;
  setDaw: (d: DawId) => void;
  setLevel: (l: Level) => void;
  toggleTopic: (t: Topic) => void;
  setDailyMinutes: (m: number) => void;
  completeLesson: (lessonId: string, xp: number, minutes: number) => void;
  // Each of these is refused while DAWbot is read-only: '' or false.
  addIdea: (idea: { id?: string; title: string; data: IdeaData; projectId?: string | null; section?: string }) => string;
  updateIdea: (id: string, change: { title?: string; data?: IdeaData; projectId?: string | null; section?: string }) => boolean;
  deleteIdea: (id: string) => boolean;
  addProject: (p: Omit<Project, 'id' | 'status'>) => string;
  updateProject: (id: string, change: Partial<Pick<Project, 'name' | 'bpm' | 'key' | 'sections'>>) => boolean;
  deleteProject: (id: string) => boolean;
  // For syncing: the newest state, outside React's render cycle, and replacing it with a merged one.
  latest: () => State;
  replaceState: (next: State) => boolean;
};

const StoreContext = createContext<(State & Actions) | null>(null);

const SONG_SECTIONS = ['Intro', 'Verse', 'Hook', 'Verse 2', 'Bridge', 'Outro'];

// A brand-new user starts with nothing: onboarding fills in the choices, and progress,
// ideas and projects come only from what they do in the app.
export const initialState: State = {
  name: '',
  onboarded: false,
  daw: 'unsure',
  level: 'new',
  topics: [],
  dailyMinutes: 10,
  streak: 0,
  bestStreak: 0,
  lastActiveDay: null,
  xp: 0,
  minutesToday: 0,
  completed: [],
  ideas: [],
  projects: [],
  changedAt: 0,
  deleted: {},
};

// Random, so things made on two phones never share an id. Files are named after it.
export function newId(): string {
  let id = '';
  while (id.length < 16) id += Math.floor(Math.random() * 36 ** 8).toString(36).padStart(8, '0');
  return `i-${id}`;
}

const device = globalThis.localStorage as Storage | undefined;
// For read-only views such as kept copies. Writes go only through the store.
export const deviceStorage: ListableStorage | undefined = device;
// iOS and Android run one app instance, so it writes directly. Web tabs share storage: only the tab holding
// the browser lock writes, including recovery. Asked once per page and kept on globalThis, so remounts and fast
// refresh reuse the same answer. Tabs running code that doesn't take this lock (an older build, devtools) are not coordinated.
const web = Platform.OS === 'web';
const tab = globalThis as { __dawbotTabOwnership?: TabOwnership; navigator?: { locks?: TabLocks } };
const ownership = web ? (tab.__dawbotTabOwnership ??= requestTabOwnership(tab.navigator?.locks)) : null;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearanceState] = useState<Appearance>(readAppearance);
  // Read synchronously so the first screen never flashes the sample data over saved data.
  const [loaded] = useState(() => {
    const read = readState(device, initialState, new Date());
    let status = read.status;
    if (web && canSave(status)) status = { kind: 'waiting' };
    else if (read.recover && device) status = commitRecovery(device, read.recover, read.state, new Date());
    if (status.kind !== 'ok' && status.kind !== 'waiting') console.warn(`[store] storage: ${status.kind}`);
    return { read, state: read.state, status };
  });
  const [state, setState] = useState<State>(loaded.state);
  const [storage, setStorage] = useState<PersistStatus>(loaded.status);
  // Handlers read and write these so each change is saved right away, outside render and effects.
  const current = useRef({ state: loaded.state, storage: loaded.status });

  const setStatus = (next: PersistStatus) => {
    current.current.storage = next;
    setStorage(next);
  };
  const save = (next: State) => {
    if (!canSave(current.current.storage)) return; // read-only: never written
    const ok = saveState(device, next, new Date());
    if (!ok) console.warn('[store] storage: save failed');
    const kind = current.current.storage.kind;
    if (!ok && kind !== 'saveFailed') setStatus({ kind: 'saveFailed' });
    if (ok && kind === 'saveFailed') setStatus({ kind: 'ok' });
  };
  // Read-only states refuse changes, so nothing a user does is kept on screen and then lost.
  const update = (change: (s: State) => State) => {
    if (!canSave(current.current.storage)) return false;
    const next = change(current.current.state);
    current.current.state = next;
    setState(next);
    save(next);
    return true;
  };

  // Web: once the browser answers, only the lock owner may write, and recovery runs here, under that lock.
  useEffect(() => {
    if (!ownership) return;
    return watchOwnership(
      ownership,
      (result) => {
        if (current.current.storage.kind !== 'waiting') return; // already answered by an earlier mount
        const status = statusAfterOwnership(device, result, loaded.read, current.current.state, new Date());
        if (status.kind !== 'ok') console.warn(`[store] storage: ${status.kind}`);
        setStatus(status);
      },
      () => {
        console.warn('[store] storage: lost tab ownership');
        setStatus({ kind: 'otherTab' });
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per mount; reads the latest values from `current`
  }, []);

  const value = useMemo<State & Actions>(
    () => ({
      ...state,
      appearance,
      setAppearance: (a) => {
        setAppearanceState(a);
        try {
          globalThis.localStorage?.setItem(APPEARANCE_KEY, a);
        } catch {
          // Not saved; the choice still applies until the app closes.
        }
      },
      storage,
      retrySave: () => save(current.current.state),
      // Only notices about something already handled can be dismissed; ongoing problems stay visible.
      dismissStorageNotice: () => {
        const kind = current.current.storage.kind;
        if (kind === 'recovered' || kind === 'partial') setStatus({ kind: 'ok' });
      },
      setName: (name) => update((s) => ({ ...s, name, changedAt: Date.now() })),
      finishOnboarding: () => update((s) => ({ ...s, onboarded: true })),
      startOver: () => {
        if (update(() => initialState)) void clearFiles();
      },
      setDaw: (daw) => update((s) => ({ ...s, daw, changedAt: Date.now() })),
      setLevel: (level) => update((s) => ({ ...s, level, changedAt: Date.now() })),
      toggleTopic: (t) => update((s) => ({ ...s, topics: s.topics.includes(t) ? s.topics.filter((x) => x !== t) : [...s.topics, t], changedAt: Date.now() })),
      setDailyMinutes: (dailyMinutes) => update((s) => ({ ...s, dailyMinutes, changedAt: Date.now() })),
      completeLesson: (lessonId, xp, minutes) =>
        update((s) => {
          const now = new Date();
          const today = localDay(now);
          // First lesson of the day extends a streak that ran through yesterday, or starts a new one.
          const streak = s.lastActiveDay === today ? s.streak : s.lastActiveDay === dayBefore(now) ? s.streak + 1 : 1;
          return {
            ...s,
            xp: s.xp + xp,
            minutesToday: (s.lastActiveDay === today ? s.minutesToday : 0) + minutes,
            streak,
            bestStreak: Math.max(s.bestStreak, streak),
            lastActiveDay: today,
            completed: s.completed.includes(lessonId) ? s.completed : [...s.completed, lessonId],
          };
        }),
      addIdea: ({ id = newId(), title, data, projectId = null, section }) => {
        const now = Date.now();
        const idea: Idea = { id, kind: data.type, title, meta: describe(data), projectId, ...(section ? { section } : {}), data, createdAt: now, updatedAt: now };
        return update((s) => ({ ...s, ideas: [idea, ...s.ideas] })) ? id : '';
      },
      updateIdea: (id, change) =>
        update((s) => ({
          ...s,
          ideas: s.ideas.map((i) => {
            if (i.id !== id) return i;
            const next: Idea = { ...i, ...change, updatedAt: Date.now() };
            if (change.data) next.meta = describe(change.data);
            // A section belongs to one project, so moving the idea clears it unless a new one is given.
            if ((change.projectId !== undefined && change.projectId !== i.projectId && !change.section) || next.section === undefined) delete next.section;
            return next;
          }),
        })),
      deleteIdea: (id) => {
        const idea = current.current.state.ideas.find((i) => i.id === id);
        const ok = update((s) => ({ ...s, ideas: s.ideas.filter((i) => i.id !== id), deleted: { ...s.deleted, [id]: Date.now() } }));
        const file = idea && ideaFile(idea);
        if (ok && file) void deleteFile(file);
        return ok;
      },
      addProject: (p) => {
        const id = newId();
        const now = Date.now();
        return update((s) => ({ ...s, projects: [{ ...p, id, status: 'phone', createdAt: now, updatedAt: now }, ...s.projects] })) ? id : '';
      },
      updateProject: (id, change) =>
        update((s) => ({ ...s, projects: s.projects.map((p) => (p.id === id ? { ...p, ...change, updatedAt: Date.now() } : p)) })),
      // The ideas in it are kept, unsorted.
      deleteProject: (id) =>
        update((s) => ({
          ...s,
          projects: s.projects.filter((p) => p.id !== id),
          ideas: s.ideas.map((i) => {
            if (i.projectId !== id) return i;
            const { section: _section, ...rest } = i;
            return { ...rest, projectId: null, updatedAt: Date.now() };
          }),
          deleted: { ...s.deleted, [id]: Date.now() },
        })),
      latest: () => current.current.state,
      replaceState: (next) => update(() => next),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handlers read the latest values from `current`
    [state, storage, appearance],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>');
  return ctx;
}

export { SONG_SECTIONS };
