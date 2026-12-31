// Turns a saved recording into notes, with the key and tempo they suggest.
import { readFile } from '../files';
import { estimateKey, estimateTempo } from '../music/theory';
import { samplesOf } from '../audio/pcm';
import { RATE, humToNotes } from '../music/hum';
import type { HumData } from './persist';

// Never throws: without any notes, the recording is still worth keeping.
export async function humData(file: string, seconds: number, clickBpm: number | null): Promise<{ data: HumData; problem: string | null }> {
  const empty: HumData = { type: 'hum', file, seconds, notes: [], bpm: clickBpm ?? 100, root: 0, mode: 'major', grid: 0.25, snap: true };
  try {
    const audio = await readFile(file);
    if (!audio) throw new Error("This recording isn't on your phone yet. Sync to get it.");
    const samples = await samplesOf(file, audio, RATE).catch((e: Error) => {
      throw e.message.startsWith('This') ? e : new Error("This recording couldn't be read. Record it again.");
    });
    const heard = { notes: await humToNotes(samples), seconds: samples.length / RATE };
    if (!heard.notes.length) return { data: { ...empty, seconds: heard.seconds }, problem: 'No clear notes in this one. Try humming a little louder, one note at a time.' };
    const key = estimateKey(heard.notes);
    const tempo = clickBpm ?? estimateTempo(heard.notes.map((n) => n.start)) ?? 100;
    return { data: { ...empty, ...key, seconds: heard.seconds, notes: heard.notes, bpm: Math.max(40, Math.min(240, Math.round(tempo))) }, problem: null };
  } catch (e) {
    return { data: empty, problem: e instanceof Error ? e.message : 'Something went wrong. Try again.' };
  }
}
