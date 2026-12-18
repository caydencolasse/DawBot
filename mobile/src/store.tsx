import 'expo-sqlite/localStorage/install'; // SQLite-backed globalThis.localStorage on device; no-op on web
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  canSave,
  loadState,
  nextIdAfter,
  saveState,
  type DawId,
  type Idea,
  type Level,
  type PersistStatus,
  type Project,
  type State,
  type Topic,
} from './data/persist';

export type { Idea, IdeaKind, Level, Project, Topic } from './data/persist';

type Actions = {
  storage: PersistStatus;
  retrySave: () => void;
  dismissStorageNotice: () => void;
  setDaw: (d: DawId) => void;
  setLevel: (l: Level) => void;
  toggleTopic: (t: Topic) => void;
  setDailyMinutes: (m: number) => void;
  completeLesson: (xp: number, minutes: number) => void;
  addIdea: (idea: Omit<Idea, 'id'>) => void;
  addProject: (p: Omit<Project, 'id' | 'status'>) => string;
  sendToStudio: (projectId: string) => void;
};

const StoreContext = createContext<(State & Actions) | null>(null);

const SONG_SECTIONS = ['Intro', 'Verse', 'Hook', 'Verse 2', 'Bridge', 'Outro'];

const initialState: State = {
  daw: 'ableton',
  level: 'tracks',
  topics: ['beats', 'chords', 'sound', 'daw'],
  dailyMinutes: 10,
  streak: 13,
  xp: 340,
  minutesToday: 6,
  ideas: [
    { id: 'i1', kind: 'hum', title: 'Hummed hook', meta: 'Today · 0:14 · MIDI ready, F minor', projectId: 'night-drive', section: 'Hook' },
    { id: 'i2', kind: 'chords', title: 'Chord loop', meta: 'Today · Fm D♭ A♭ E♭ · 92 BPM', projectId: 'night-drive', section: 'Verse' },
    { id: 'i3', kind: 'beat', title: 'Beat sketch', meta: 'Yesterday · 124 BPM · 2 bars', projectId: 'summer-flip', section: 'Intro' },
    { id: 'i4', kind: 'note', title: 'Lyric note', meta: 'Mon · headlights in the rain', projectId: null },
  ],
  projects: [
    { id: 'night-drive', name: 'Night Drive', daw: 'Ableton Live 12', bpm: 92, key: 'F minor', status: 'synced', sections: SONG_SECTIONS.map((n, i) => ({ name: n, sketched: i < 3 })) },
    { id: 'summer-flip', name: 'Summer flip', daw: 'Ableton Live 12', bpm: 124, key: 'A minor', status: 'phone', sections: ['Intro', 'Build', 'Drop', 'Break', 'Outro'].map((n, i) => ({ name: n, sketched: i < 1 })) },
    { id: 'sunday-samples', name: 'Sunday Samples', daw: 'Logic Pro', bpm: 88, key: 'D minor', status: 'studio', sections: ['Intro', 'Verse', 'Hook', 'Verse 2', 'Outro'].map((n, i) => ({ name: n, sketched: i < 4 })) },
  ],
};

let nextId = 100;
const device = globalThis.localStorage as Storage | undefined;

export function StoreProvider({ children }: { children: ReactNode }) {
  // Loaded synchronously so the first screen never flashes the sample data over saved data.
  const [loaded] = useState(() => {
    const result = loadState(device, initialState, new Date());
    nextId = nextIdAfter(result.state);
    if (result.status.kind !== 'ok') console.warn(`[store] storage: ${result.status.kind}`);
    return result;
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
    if (!canSave(current.current.storage)) return; // newer-version or unreadable storage: never written over
    const ok = saveState(device, next, new Date());
    if (!ok) console.warn('[store] storage: save failed');
    const kind = current.current.storage.kind;
    if (!ok && kind !== 'saveFailed') setStatus({ kind: 'saveFailed' });
    if (ok && kind === 'saveFailed') setStatus({ kind: 'ok' });
  };
  const update = (change: (s: State) => State) => {
    const next = change(current.current.state);
    current.current.state = next;
    setState(next);
    save(next);
  };

  const value = useMemo<State & Actions>(
    () => ({
      ...state,
      storage,
      retrySave: () => save(current.current.state),
      // Only notices about something already handled can be dismissed; ongoing problems stay visible.
      dismissStorageNotice: () => {
        const kind = current.current.storage.kind;
        if (kind === 'recovered' || kind === 'partial') setStatus({ kind: 'ok' });
      },
      setDaw: (daw) => update((s) => ({ ...s, daw })),
      setLevel: (level) => update((s) => ({ ...s, level })),
      toggleTopic: (t) => update((s) => ({ ...s, topics: s.topics.includes(t) ? s.topics.filter((x) => x !== t) : [...s.topics, t] })),
      setDailyMinutes: (dailyMinutes) => update((s) => ({ ...s, dailyMinutes })),
      completeLesson: (xp, minutes) =>
        update((s) => ({ ...s, xp: s.xp + xp, minutesToday: s.minutesToday + minutes, streak: s.minutesToday === 0 ? s.streak + 1 : s.streak })),
      addIdea: (idea) => {
        const id = `i${nextId++}`;
        update((s) => ({ ...s, ideas: [{ ...idea, id }, ...s.ideas] }));
      },
      addProject: (p) => {
        const id = `${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${nextId++}`;
        update((s) => ({ ...s, projects: [{ ...p, id, status: 'phone' }, ...s.projects] }));
        return id;
      },
      sendToStudio: (projectId) =>
        update((s) => ({ ...s, projects: s.projects.map((p) => (p.id === projectId ? { ...p, status: 'synced' } : p)) })),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handlers read the latest values from `current`
    [state, storage],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>');
  return ctx;
}

export { SONG_SECTIONS };
