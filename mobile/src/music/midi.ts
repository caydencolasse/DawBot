// Writes a standard MIDI file (type 1) that any DAW opens.
import type { Song } from './song';

const TICKS = 480;

function vlq(n: number): number[] {
  const out = [n & 0x7f];
  while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80);
  return out;
}
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ascii = (s: string) => [...s].map((c) => (c.charCodeAt(0) < 128 ? c.charCodeAt(0) : 63));
const chunk = (id: string, body: number[]) => [...ascii(id), ...u32(body.length), ...body];
const nameEvent = (name: string) => [0, 0xff, 0x03, ...vlq(name.length), ...ascii(name)];

export function songToMidi(song: Song, title = 'DAWbot'): Uint8Array {
  const end = Math.round(song.beats * TICKS);
  const tempo = Math.round(60_000_000 / song.bpm);
  const tracks = song.tracks.map((t, i) => {
    const drums = t.sound === 'club' || t.sound === '808';
    const channel = drums ? 9 : i % 9;
    const events: [tick: number, order: number, bytes: number[]][] = [];
    for (const n of t.notes) {
      const on = Math.round(n.start * TICKS);
      const off = Math.max(on + 1, Math.min(end, Math.round((n.start + n.length) * TICKS)));
      events.push([on, 1, [0x90 | channel, n.pitch, n.velocity]], [off, 0, [0x80 | channel, n.pitch, 0]]);
    }
    events.sort((a, b) => a[0] - b[0] || a[1] - b[1]); // at one moment, notes end before others start
    const body = nameEvent(t.name);
    let at = 0;
    for (const [tick, , bytes] of events) {
      body.push(...vlq(tick - at), ...bytes);
      at = tick;
    }
    body.push(...vlq(Math.max(0, end - at)), 0xff, 0x2f, 0);
    return chunk('MTrk', body);
  });
  const meta = chunk('MTrk', [...nameEvent(title), 0, 0xff, 0x51, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255, 0, 0xff, 0x58, 4, 4, 2, 24, 8, 0, 0xff, 0x2f, 0]);
  return Uint8Array.from([...chunk('MThd', [0, 1, 0, tracks.length + 1, TICKS >> 8, TICKS & 255]), ...meta, ...tracks.flat()]);
}
