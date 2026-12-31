// Talks to the DAWbot server (supabase/functions/dawbot).
import { fetch } from 'expo/fetch';
import { useEffect, useSyncExternalStore } from 'react';
import { API_URL } from '../config';
import { readToken, writeToken } from '../token';
import type { Note } from './persist';

export type Feature = 'music' | 'sound' | 'speech' | 'midi' | 'coach' | 'library' | 'youtube' | 'email';
type Features = Partial<Record<Feature, boolean>>;
export type Connection = { state: 'none' | 'checking' | 'offline' | 'on'; features: Features };

const OFFLINE = "Can't reach DAWbot. Check your connection and try again.";
export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}
export const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Try again.');

// ---- what the server can do right now

let connection: Connection = { state: API_URL ? 'checking' : 'none', features: {} };
const listeners = new Set<() => void>();
const setConnection = (c: Connection) => {
  connection = c;
  listeners.forEach((l) => l());
};
let checking: Promise<void> | null = null;
export function checkServer(): Promise<void> {
  if (!API_URL) return Promise.resolve();
  return (checking ??= (async () => {
    try {
      const res = await request('/v1/status', {}, await savedToken(), 10_000);
      setConnection({ state: 'on', features: ((await res.json()) as { features: Features }).features });
    } catch {
      setConnection({ state: 'offline', features: {} });
    } finally {
      checking = null;
    }
  })());
}
export function useConnection(): Connection & { has: (f: Feature) => boolean } {
  const c = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => connection,
    () => connection,
  );
  useEffect(() => {
    if (connection.state !== 'on') void checkServer();
  }, []);
  return { ...c, has: (f) => !!c.features[f] };
}

// ---- requests

type Options = { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; json?: unknown; bytes?: Uint8Array; signal?: AbortSignal };

async function request(path: string, o: Options, token: string | null, timeout = 60_000) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeout);
  const cancel = () => stop.abort();
  o.signal?.addEventListener('abort', cancel);
  try {
    const headers: Record<string, string> = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (o.json !== undefined) headers['content-type'] = 'application/json';
    if (o.bytes) headers['content-type'] = 'application/octet-stream';
    let res;
    try {
      res = await fetch(`${API_URL}${path}`, {
        method: o.method ?? 'GET',
        headers,
        body: o.bytes ? (o.bytes as Uint8Array<ArrayBuffer>) : o.json === undefined ? undefined : JSON.stringify(o.json),
        signal: stop.signal,
      });
    } catch {
      throw new ApiError(OFFLINE);
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      throw new ApiError(body?.error?.message ?? 'Something went wrong. Try again.', res.status);
    }
    return res;
  } finally {
    clearTimeout(timer);
    o.signal?.removeEventListener('abort', cancel);
  }
}

// Each phone gets its own anonymous key the first time it needs the server. No sign-up.
let token: string | null | undefined;
let creating: Promise<string> | null = null;
async function getToken(): Promise<string> {
  const saved = await savedToken();
  if (saved) return saved;
  return (creating ??= (async () => {
    try {
      const made = (await (await request('/v1/account', { method: 'POST' }, null)).json()) as { token: string };
      token = made.token;
      await writeToken(token);
      return token;
    } finally {
      creating = null;
    }
  })());
}
async function savedToken(): Promise<string | null> {
  if (token === undefined) token = await readToken().catch(() => null);
  return token ?? null;
}
// Whether this phone has a key yet, without asking for one.
export const hasToken = async () => !!(await savedToken());
export async function forgetToken() {
  token = null;
  await writeToken(null);
}

async function call(path: string, o: Options = {}, timeout?: number) {
  if (!API_URL) throw new ApiError("This build of DAWbot isn't connected to a server yet.");
  const used = await getToken();
  try {
    return await request(path, o, used, timeout);
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401) throw e;
    // The server no longer knows this key, so start a new one.
    if (token === used) await forgetToken();
    return request(path, o, await getToken(), timeout);
  }
}
const json = async <T,>(path: string, o?: Options, timeout?: number) => (await (await call(path, o, timeout)).json()) as T;
const bytes = async (path: string, o?: Options) => new Uint8Array(await (await call(path, o, 120_000)).arrayBuffer());

// ---- things that take a while to make

type JobInfo = {
  music: { seconds: number };
  sound: { seconds: number };
  speech: Record<string, never>;
  midi: { title: string; notes: Note[]; bpm: number; beats: number; drums: boolean };
  coach: { answer: string; steps?: { instruction?: string }[] };
  youtube: { seconds: number; title: string; credit: string };
  library: { title: string; seconds: number | null; credit: string };
};
type Job = { status: 'working' | 'done' | 'failed'; error?: string; info?: unknown; type?: string | null };

export async function make<K extends keyof JobInfo>(kind: K, input: object, signal?: AbortSignal): Promise<{ info: JobInfo[K]; audio: Uint8Array | null; type: string | null }> {
  const { id } = await json<{ id: string }>('/v1/jobs', { method: 'POST', json: { kind, input }, signal });
  const giveUp = Date.now() + 6 * 60_000;
  let misses = 0;
  for (let wait = 600; ; wait = Math.min(3000, wait * 1.3)) {
    await new Promise((r) => setTimeout(r, wait));
    if (signal?.aborted) throw new ApiError('Cancelled');
    if (Date.now() > giveUp) throw new ApiError('That took too long. Try again.');
    let job: Job;
    try {
      job = await json<Job>(`/v1/jobs/${id}`, { signal }, 15_000);
      misses = 0;
    } catch (e) {
      // A dropped connection doesn't stop the work on the server, so keep asking for a while.
      if (e instanceof ApiError && e.status === 0 && !signal?.aborted && ++misses < 8) continue;
      throw e;
    }
    if (job.status === 'failed') throw new ApiError(job.error ?? 'Something went wrong. Try again.');
    if (job.status === 'done') return { info: (job.info ?? {}) as JobInfo[K], audio: job.type ? await bytes(`/v1/jobs/${id}/audio`, { signal }) : null, type: job.type ?? null };
  }
}

export type Sample = { id: string; title: string; creator: string; seconds: number | null; license: string; preview: string; credit: string };
export const searchSamples = (words: string, page = 1) => json<{ items: Sample[]; more: boolean }>(`/v1/samples?q=${encodeURIComponent(words)}&page=${page}`);

// ---- account and backup

export type Computer = { id: string; name: string; seen: string; online: boolean };
export const getAccount = () => json<{ email: string | null; computers: Computer[] }>('/v1/account');
export const linkCode = () => json<{ code: string; minutes: number }>('/v1/link', { method: 'POST' });
export const unlink = (id: string) => json(`/v1/computers/${id}`, { method: 'DELETE' });
export const sendCode = (email: string) => json('/v1/account/email', { method: 'POST', json: { email } });
export async function verifyCode(email: string, code: string): Promise<string> {
  const r = await json<{ token: string; email: string }>('/v1/account/verify', { method: 'POST', json: { email, code } });
  token = r.token;
  await writeToken(token);
  return r.email;
}
export async function signOut() {
  await call('/v1/account/signout', { method: 'POST' }).catch(() => {}); // offline: the phone still forgets its key
  await forgetToken();
}
export async function deleteAccount() {
  await call('/v1/account', { method: 'DELETE' });
  await forgetToken();
}
export const pullState = () => json<{ rev: number; state: unknown }>('/v1/state');
export const pushState = (rev: number, state: unknown) => json<{ rev: number }>('/v1/state', { method: 'PUT', json: { rev, state } });
export const listFiles = async () => (await json<{ names: string[] }>('/v1/files')).names;
export const pullFile = (name: string) => bytes(`/v1/files/${name}`);
export const pushFile = (name: string, data: Uint8Array) => call(`/v1/files/${name}`, { method: 'PUT', bytes: data }, 180_000);
export const dropFile = (name: string) => call(`/v1/files/${name}`, { method: 'DELETE' });
