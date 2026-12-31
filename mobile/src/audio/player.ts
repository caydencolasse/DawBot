// One player for the whole app, so starting one sound stops the last.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { playable, tempFile } from '../files';
import type { Song } from '../music/song';
import { renderSong, toWav } from '../music/synth';

type Now = { id: string; state: 'loading' | 'playing'; loopSeconds: number } | null;

let now: Now = null;
let player: AudioPlayer | null = null;
let release: (() => void) | null = null;
let turn = 0; // goes up with each start or stop, so a slow load can tell it was overtaken
const listeners = new Set<() => void>();
const set = (n: Now) => {
  now = n;
  listeners.forEach((l) => l());
};

function drop() {
  const old = player;
  const free = release;
  player = null;
  release = null;
  if (old) {
    try {
      old.pause();
      old.remove();
    } catch {
      // Already gone.
    }
  }
  free?.();
}

export function stop(id?: string) {
  if (id !== undefined && now?.id !== id) return;
  turn++;
  drop();
  if (now) set(null);
}

let ready = false;
async function prepare() {
  if (ready) return;
  ready = true;
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
}
// While recording, the phone's audio stays in recording mode, so a click track can play along.
export async function recordingMode(on: boolean) {
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: on });
  ready = true;
}

async function start(id: string, load: () => Promise<{ uri: string; release?: () => void; loopSeconds?: number } | null>, loop: boolean, from = 0) {
  const mine = ++turn;
  const switching = now?.id === id && player !== null; // editing while it plays: keep the old sound until the new one is ready
  if (!switching) {
    drop();
    set({ id, state: 'loading', loopSeconds: 0 });
  }
  try {
    await prepare();
    const made = await load();
    if (!made) throw new Error("This sound isn't on your phone yet. Connect to the internet and sync to get it.");
    if (mine !== turn) return made.release?.();
    const at = switching && player && now?.loopSeconds ? (player.currentTime % now.loopSeconds) / now.loopSeconds : from;
    drop();
    release = made.release ?? null;
    const p = createAudioPlayer(made.uri, { updateInterval: 200 });
    player = p;
    p.loop = loop;
    p.addListener('playbackStatusUpdate', (s) => {
      if (p === player && !loop && s.didJustFinish) stop(id);
    });
    if (at > 0 && made.loopSeconds) await p.seekTo(at * made.loopSeconds).catch(() => {});
    if (mine !== turn) return;
    p.play();
    set({ id, state: 'playing', loopSeconds: made.loopSeconds ?? 0 });
  } catch (e) {
    if (mine === turn) stop();
    throw e;
  }
}

// Renders and plays a song. Loops are written out several times over, so the player's own restart is rarely heard.
export const playSong = (id: string, song: Song, loop = true) =>
  start(
    id,
    async () => {
      const samples = await renderSong(song);
      const seconds = (song.beats * 60) / song.bpm;
      return { ...(await tempFile(toWav(samples, loop ? Math.max(1, Math.ceil(40 / seconds)) : 1), 'wav')), loopSeconds: seconds };
    },
    loop,
  );
export const playFile = (id: string, name: string, loop = false) =>
  start(id, async () => playable(name).then((uri) => (uri ? { uri } : null)), loop);
export const playUrl = (id: string, uri: string) => start(id, async () => ({ uri }), false);
export const playBytes = (id: string, bytes: Uint8Array, ext: string) => start(id, () => tempFile(bytes, ext), false);

export function useNowPlaying(): Now {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => now,
    () => now,
  );
}

// How far through the loop (or file) `id` is, 0 to 1, while it plays.
export function useProgress(id: string): number | null {
  const playing = useNowPlaying();
  const active = playing?.id === id && playing.state === 'playing';
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => {
      if (!player) return;
      const length = now?.loopSeconds || player.duration;
      setAt(length > 0 ? (player.currentTime % length) / length : 0);
    }, 50);
    return () => {
      clearInterval(t);
      setAt(0);
    };
  }, [active]);
  return active ? at : null;
}

// Silences whatever a screen started when the person leaves it.
export function useStopOnLeave() {
  useFocusEffect(useCallback(() => () => stop(), []));
}

// Short notes for tapping keys and chords. These may overlap each other and stop any loop.
let tapped: { player: AudioPlayer; release: () => void }[] = [];
const notes = new Map<string, Uint8Array>();
export async function tapNotes(pitches: number[]) {
  stop();
  await prepare();
  const key = pitches.join();
  let wav = notes.get(key);
  if (!wav) {
    const song: Song = { bpm: 60, beats: 2, tracks: [{ name: 'Tap', sound: 'piano', notes: pitches.map((pitch) => ({ pitch, start: 0, length: 1.2, velocity: 92 })) }] };
    wav = toWav(await renderSong(song));
    notes.set(key, wav);
  }
  const f = await tempFile(wav, 'wav');
  const p = createAudioPlayer(f.uri);
  p.play();
  tapped.push({ player: p, release: f.release });
  while (tapped.length > 4) {
    const old = tapped.shift()!;
    old.player.remove();
    old.release();
  }
}
