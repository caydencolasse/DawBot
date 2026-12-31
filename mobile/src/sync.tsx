// Backs up everything and keeps the person's phones and computers the same. Off until they sign in or link a computer.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { API_URL } from './config';
import * as api from './data/api';
import { SAVE_VERSION, canSave, localDay, restoreState, settleStreak, type State } from './data/persist';
import { ideaFile, mergeStates, sameState } from './data/sync';
import { deleteFile, hasFile, readFile, saveFile } from './files';
import { initialState, useStore } from './store';

type Sync = {
  on: boolean;
  email: string | null;
  status: 'idle' | 'syncing' | 'problem';
  problem: string | null;
  lastSync: number | null;
  syncNow: () => Promise<void>;
  verify: (email: string, code: string) => Promise<void>;
  // After a computer was linked or unlinked.
  computersChanged: (linked: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  // Before everything on this phone is erased: leaves the account, so the erasing isn't undone by the next sync.
  startOver: () => Promise<void>;
};
const SyncContext = createContext<Sync | null>(null);

// Remembered so the app knows it is signed in before it reaches the server.
const KEY = 'dawbot.account';
// No email: only a linked computer.
type Kept = { email: string | null; lastSync: number | null };
function readKept(): Kept | null {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null') as Kept | null;
    return v && (typeof v.email === 'string' || v.email === null) ? { email: v.email, lastSync: typeof v.lastSync === 'number' ? v.lastSync : null } : null;
  } catch {
    return null;
  }
}
// Which account it is, to notice when it changes during a sync.
const nameOf = (k: Kept | null) => (k ? (k.email ?? 'linked') : null);
function writeKept(k: Kept | null) {
  try {
    if (k) globalThis.localStorage?.setItem(KEY, JSON.stringify(k));
    else globalThis.localStorage?.removeItem(KEY);
  } catch {
    // The server is asked again on the next launch.
  }
}

const settle = (s: State): State => {
  const now = new Date();
  const t = settleStreak(s, now);
  return t.lastActiveDay === localDay(now) ? t : { ...t, minutesToday: 0 };
};
const TYPE_OK = (v: unknown): v is { v: number; state: Record<string, unknown> } =>
  typeof v === 'object' && v !== null && typeof (v as { v: unknown }).v === 'number' && typeof (v as { state: unknown }).state === 'object' && (v as { state: unknown }).state !== null;

export function SyncProvider({ children }: { children: ReactNode }) {
  const store = useStore();
  const { latest, replaceState, storage, ideas, projects, xp, name, daw, level, topics, dailyMinutes, completed } = store;
  const writable = canSave(storage);
  const [kept, setKeptState] = useState<Kept | null>(readKept);
  const [status, setStatus] = useState<Sync['status']>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  const who = useRef(kept);
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);

  const setKept = useCallback((k: Kept | null) => {
    who.current = k;
    writeKept(k);
    setKeptState(k);
  }, []);

  const once = useCallback(async () => {
    const mine = nameOf(who.current);
    const check = () => {
      if (!mine || nameOf(who.current) !== mine) throw new Error('signed out');
    };
    check();
    for (let attempt = 0; ; attempt++) {
      const remote = await api.pullState();
      check();
      let theirs: State | null = null;
      if (TYPE_OK(remote.state)) {
        if (remote.state.v > SAVE_VERSION) throw new Error('Your backup was made by a newer DAWbot. Update the app to sync.');
        if (remote.state.v === SAVE_VERSION) theirs = restoreState(remote.state.state, initialState).state;
      }
      // Nothing waits between reading this phone's data and replacing it, so no change can slip in and be lost.
      const before = latest();
      const merged = settle(theirs ? mergeStates(before, theirs) : before);
      if (!sameState(before, merged) && !replaceState(merged)) return;
      const files = new Set(merged.ideas.map(ideaFile).filter((f) => f !== null));
      for (const f of before.ideas.map(ideaFile)) if (f && !files.has(f)) await deleteFile(f).catch(() => {});

      // Sounds go up before the list that names them, so another phone never sees an idea without its sound.
      const there = new Set(await api.listFiles());
      for (const f of files) {
        if (there.has(f)) continue;
        const data = await readFile(f);
        check();
        if (data) await api.pushFile(f, data);
      }
      if (!theirs || !sameState(theirs, merged)) {
        try {
          check();
          await api.pushState(remote.rev, { v: SAVE_VERSION, state: merged });
        } catch (e) {
          if (e instanceof api.ApiError && e.status === 409 && attempt < 3) continue; // another phone got there first
          throw e;
        }
      }
      for (const f of there) if (!files.has(f) && f.split('.')[0] in merged.deleted) await api.dropFile(f).catch(() => {});
      for (const f of files) {
        if (!there.has(f) || (await hasFile(f))) continue;
        const data = await api.pullFile(f);
        check();
        await saveFile(f, data);
      }
      return;
    }
  }, [latest, replaceState]);

  const syncNow = useCallback((): Promise<void> => {
    if (!API_URL || !who.current || !writable) return Promise.resolve();
    if (running.current) {
      again.current = true;
      return running.current;
    }
    setStatus('syncing');
    setProblem(null);
    running.current = (async () => {
      const mine = nameOf(who.current);
      try {
        do {
          again.current = false;
          await once();
        } while (again.current);
        if (who.current && nameOf(who.current) === mine) setKept({ ...who.current, lastSync: Date.now() });
        setStatus('idle');
      } catch (e) {
        if (nameOf(who.current) !== mine) return setStatus('idle');
        setProblem(api.errorText(e));
        setStatus('problem');
      } finally {
        running.current = null;
      }
    })();
    return running.current;
  }, [once, setKept, writable]);

  // On launch: ask who this phone is signed in as (it may have been signed out elsewhere), then sync.
  useEffect(() => {
    if (!API_URL || !writable) return;
    let open = true;
    void (async () => {
      try {
        if (!(await api.hasToken())) return who.current && setKept(null);
        const { email, computers } = await api.getAccount();
        if (!open) return;
        if (!email && !computers.length) return who.current && setKept(null);
        if (!who.current || who.current.email !== email) setKept({ email, lastSync: null });
      } catch {
        // Offline: go by what this phone remembers.
      }
      if (open) void syncNow();
    })();
    return () => {
      open = false;
    };
  }, [writable, setKept, syncNow]);

  // A little after any change, and when the app comes back to the front.
  const on = kept !== null;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!on) return;
    const t = setTimeout(() => void syncNow(), 4000);
    return () => clearTimeout(t);
  }, [ideas, projects, xp, name, daw, level, topics, dailyMinutes, completed, on, syncNow]);
  useEffect(() => {
    if (!on) return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void syncNow();
    });
    return () => sub.remove();
  }, [on, syncNow]);

  const leave = useCallback(
    async (how: () => Promise<void>) => {
      const was = who.current;
      who.current = null; // stops a sync that is under way
      try {
        await running.current;
        await how();
        setKept(null);
        setStatus('idle');
        setProblem(null);
      } catch (e) {
        who.current = was;
        throw e;
      }
    },
    [setKept],
  );

  const value = useMemo<Sync>(
    () => ({
      on,
      email: kept?.email ?? null,
      status,
      problem,
      lastSync: kept?.lastSync ?? null,
      syncNow,
      verify: async (email, code) => {
        setKept({ email: await api.verifyCode(email, code), lastSync: null });
        await syncNow();
      },
      computersChanged: async (linked) => {
        // Unlinking the last computer without an email ends the backup, so its copy goes too.
        if (!linked && who.current && !who.current.email) return leave(api.deleteAccount);
        if (linked && !who.current) setKept({ email: null, lastSync: null });
        await syncNow();
      },
      signOut: () => leave(api.signOut),
      deleteAccount: () => leave(api.deleteAccount),
      startOver: async () => {
        // Without an email nobody could get back to that copy, so it is deleted. Offline: this phone forgets it.
        if (who.current) await leave(() => (kept?.email ? api.signOut() : api.deleteAccount().catch(api.signOut)));
      },
    }),
    [kept, on, status, problem, syncNow, setKept, leave],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): Sync {
  const s = useContext(SyncContext);
  if (!s) throw new Error('useSync outside SyncProvider');
  return s;
}
