// A small synthesizer in plain JavaScript, so everything made in the app can be heard without a connection.
// Each different note is rendered once and then mixed in wherever it is played.
import type { Note, Sound } from '../data/persist';
import type { Song } from './song';

export const RATE = 44100;
const TABLE = 2048;

// One cycle of a waveform, using only overtones that fit below hearing range for that pitch.
const tables = new Map<string, Float32Array>();
function table(id: string, freq: number, level: (harmonic: number) => number): Float32Array {
  const top = Math.max(1, Math.min(40, Math.floor(16000 / freq)));
  const key = `${id}:${top}`;
  let t = tables.get(key);
  if (!t) {
    t = new Float32Array(TABLE + 1);
    for (let h = 1; h <= top; h++) {
      const a = level(h);
      if (a) for (let i = 0; i <= TABLE; i++) t[i] += a * Math.sin((2 * Math.PI * h * i) / TABLE);
    }
    tables.set(key, t);
  }
  return t;
}

const VOICES = {
  // soft: what's left as the note rings. bright: the attack, gone sooner. Times are in seconds.
  piano: { soft: (h: number) => (h > 8 ? 0 : 1 / h ** 2.1), bright: (h: number) => (h > 14 ? 0 : 0.55 / h ** 1.1), attack: 0.003, ring: 1.6, fade: 0.35, release: 0.18, wide: 0.0008, gain: 0.42 },
  pad: { soft: (h: number) => (h > 10 ? 0 : 1 / h ** 1.5), bright: null, attack: 0.18, ring: 0, fade: 0, release: 0.4, wide: 0.004, gain: 0.2 },
  bass: { soft: (h: number) => (h > 6 ? 0 : 1 / h ** 1.8), bright: (h: number) => (h > 20 ? 0 : 0.5 / h), attack: 0.004, ring: 2.2, fade: 0.12, release: 0.05, wide: 0, gain: 0.62 },
  pluck: { soft: (h: number) => (h % 2 ? 1 / h ** 1.7 : 0.25 / h), bright: (h: number) => (h > 18 ? 0 : 0.5 / h), attack: 0.003, ring: 0.9, fade: 0.12, release: 0.1, wide: 0.002, gain: 0.42 },
} as const;

function renderTone(sound: keyof typeof VOICES, pitch: number, seconds: number): Float32Array {
  const v = VOICES[sound];
  const freq = 440 * 2 ** ((pitch - 69) / 12);
  const hold = Math.round(seconds * RATE);
  const release = Math.round(v.release * RATE);
  const out = new Float32Array(hold + release);
  const soft = table(`${sound}:s`, freq, v.soft);
  const bright = v.bright ? table(`${sound}:b`, freq, v.bright) : null;
  const attack = v.attack * RATE;
  // Low strings ring longer than high ones.
  const ring = v.ring ? Math.exp(-1 / (v.ring * RATE * 2 ** ((60 - pitch) / 24))) : 1;
  const fade = v.fade ? Math.exp(-1 / (v.fade * RATE)) : 1;
  const step1 = (freq * (1 - v.wide) * TABLE) / RATE;
  const step2 = (freq * (1 + v.wide) * TABLE) / RATE;
  let p1 = 0, p2 = 0, a = v.gain, b = v.gain;
  for (let i = 0; i < out.length; i++) {
    const i1 = p1 | 0;
    const i2 = p2 | 0;
    let s = (soft[i1] + soft[i2]) * a * 0.5;
    if (bright) {
      s += bright[i1] * b;
      b *= fade;
    }
    a *= ring;
    if (i < attack) s *= i / attack;
    if (i >= hold) s *= 1 - (i - hold) / release;
    out[i] = s;
    p1 += step1;
    if (p1 >= TABLE) p1 -= TABLE;
    p2 += step2;
    if (p2 >= TABLE) p2 -= TABLE;
  }
  return out;
}

// Repeatable noise, so the same beat always renders the same.
function noise(seed = 1) {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return s / 0x3fffffff - 1;
  };
}
function burst(seconds: number, decay: number, colour: number, gain: number, tone = 0, toneDecay = 0.05): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  const n = noise(7);
  const k = Math.exp(-1 / (decay * RATE));
  const kt = Math.exp(-1 / (toneDecay * RATE));
  // Take the lows out of the noise first, then bring what's left (the hiss) up to full level.
  let low = 0, low2 = 0, peak = 0;
  for (let i = 0; i < out.length; i++) {
    const x = n();
    low += colour * (x - low);
    low2 += colour * (x - low - low2);
    out[i] = x - low - low2;
    peak = Math.max(peak, Math.abs(out[i]));
  }
  let env = gain / peak, te = tone ? 0.5 : 0;
  for (let i = 0; i < out.length; i++) {
    out[i] = out[i] * env + (tone ? Math.sin((2 * Math.PI * tone * i) / RATE) * te : 0);
    env *= k;
    te *= kt;
  }
  return out;
}
function drop(from: number, to: number, bend: number, decay: number, gain: number, click = 0): Float32Array {
  const out = new Float32Array(Math.round(Math.min(1.4, decay * 5) * RATE));
  const kb = Math.exp(-1 / (bend * RATE));
  const kd = Math.exp(-1 / (decay * RATE));
  let extra = from - to, env = gain, phase = 0;
  const n = noise(3);
  for (let i = 0; i < out.length; i++) {
    phase += (2 * Math.PI * (to + extra)) / RATE;
    out[i] = Math.tanh(Math.sin(phase) * 1.5) * env + (i < 120 ? n() * click * (1 - i / 120) : 0);
    extra *= kb;
    env *= kd;
  }
  return out;
}
function clap(): Float32Array {
  const body = burst(0.3, 0.07, 0.25, 0.7);
  const tick = burst(0.012, 0.004, 0.25, 0.7);
  const out = new Float32Array(body.length + 1400);
  for (const at of [0, 480, 920]) for (let i = 0; i < tick.length; i++) out[at + i] += tick[i];
  for (let i = 0; i < body.length; i++) out[1400 + i] += body[i];
  return out;
}

// Every General MIDI drum lands on the closest sound here.
function renderDrum(kit: 'club' | '808', pitch: number): Float32Array {
  const low = kit === '808';
  if (pitch === 35 || pitch === 36) return low ? drop(130, 46, 0.03, 0.28, 0.85) : drop(210, 52, 0.022, 0.13, 0.9, 0.25);
  if (pitch === 38 || pitch === 40) return low ? burst(0.25, 0.05, 0.3, 0.32, 185, 0.06) : burst(0.3, 0.075, 0.2, 0.42, 200, 0.045);
  if (pitch === 39) return clap();
  if (pitch === 37) return burst(0.06, 0.012, 0.5, 0.35, 1700, 0.01);
  if (pitch === 42 || pitch === 44) return burst(0.1, low ? 0.018 : 0.026, 0.75, 0.55);
  if (pitch === 46) return burst(0.5, 0.13, 0.75, 0.45);
  if (pitch === 49 || pitch >= 51) return burst(1.4, 0.4, 0.6, 0.3);
  return drop(low ? 260 : 320, 90 + Math.max(0, pitch - 41) * 14, 0.03, 0.09, 0.6);
}

function renderNote(sound: Sound, n: Note, seconds: number): Float32Array {
  return sound === 'club' || sound === '808' ? renderDrum(sound, n.pitch) : renderTone(sound, n.pitch, Math.max(0.05, seconds));
}

const rest = () => new Promise<void>((r) => setTimeout(r, 0));

// Renders one pass of a song, exactly bars long. Notes still ringing at the end carry over to the start,
// so it repeats without a gap. `wait` lets the screen keep moving between notes.
export async function renderSong(song: Song, wait = rest): Promise<Float32Array> {
  const perBeat = (60 / song.bpm) * RATE;
  const total = Math.round(song.beats * perBeat);
  const mix = new Float32Array(total);
  const kicks = song.tracks.flatMap((t) => (t.sound === 'club' || t.sound === '808' ? t.notes.filter((n) => n.pitch === 35 || n.pitch === 36) : [])).map((n) => Math.round(n.start * perBeat));
  let made = 0;
  for (const track of song.tracks) {
    const out = track.duck ? new Float32Array(total) : mix;
    const cache = new Map<string, Float32Array>();
    for (const n of track.notes) {
      const seconds = (n.length * 60) / song.bpm;
      const key = `${n.pitch}:${seconds.toFixed(3)}`;
      let voice = cache.get(key);
      if (!voice) {
        voice = renderNote(track.sound, n, seconds);
        cache.set(key, voice);
        if (++made % 3 === 0) await wait();
      }
      const gain = (n.velocity / 127) ** 1.4;
      let at = Math.round(n.start * perBeat) % total;
      const len = Math.min(voice.length, total);
      for (let i = 0; i < len; i++) {
        out[at] += voice[i] * gain;
        if (++at === total) at = 0;
      }
    }
    if (track.duck) {
      const dip = new Float32Array(total).fill(1);
      const len = Math.round(0.3 * RATE);
      for (const k of kicks) for (let i = 0; i < len; i++) dip[(k + i) % total] = Math.min(dip[(k + i) % total], 0.08 + 0.92 * (i / len) ** 1.5);
      for (let i = 0; i < total; i++) mix[i] += out[i] * dip[i];
    }
  }
  let peak = 0;
  for (let i = 0; i < total; i++) peak = Math.max(peak, Math.abs(mix[i]));
  if (peak > 0.9) for (let i = 0; i < total; i++) mix[i] *= 0.9 / peak;
  return mix;
}

export function toWav(samples: Float32Array, repeats = 1): Uint8Array {
  const bytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + bytes * repeats);
  const head = new DataView(buffer);
  const tag = (at: number, s: string) => [...s].forEach((c, i) => head.setUint8(at + i, c.charCodeAt(0)));
  tag(0, 'RIFF');
  head.setUint32(4, 36 + bytes * repeats, true);
  tag(8, 'WAVEfmt ');
  head.setUint32(16, 16, true);
  head.setUint16(20, 1, true);
  head.setUint16(22, 1, true);
  head.setUint32(24, RATE, true);
  head.setUint32(28, RATE * 2, true);
  head.setUint16(32, 2, true);
  head.setUint16(34, 16, true);
  tag(36, 'data');
  head.setUint32(40, bytes * repeats, true);
  // Every phone and computer this runs on stores numbers little-endian, as WAV does.
  const pcm = new Int16Array(buffer, 44);
  for (let i = 0; i < samples.length; i++) pcm[i] = Math.max(-1, Math.min(1, samples[i])) * 32767;
  for (let r = 1; r < repeats; r++) pcm.copyWithin(r * samples.length, 0, samples.length);
  return new Uint8Array(buffer);
}

// How loud each slice of a 16-bit WAV is, 0 to 1, for drawing it. Null for other formats.
export function wavPeaks(wav: Uint8Array, bars: number): number[] | null {
  const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  if (wav.length < 44 || v.getUint32(0) !== 0x52494646 || v.getUint32(8) !== 0x57415645) return null;
  let at = 12;
  let align = 0;
  while (at + 8 <= wav.length) {
    const id = v.getUint32(at);
    const size = v.getUint32(at + 4, true);
    if (id === 0x666d7420) {
      if (v.getUint16(at + 22, true) !== 16) return null;
      align = v.getUint16(at + 20, true);
    }
    if (id === 0x64617461 && align) {
      const frames = Math.floor(Math.min(size, wav.length - at - 8) / align);
      if (!frames) return null;
      const out: number[] = [];
      for (let b = 0; b < bars; b++) {
        const from = Math.floor((b * frames) / bars);
        const to = Math.max(from + 1, Math.floor(((b + 1) * frames) / bars));
        let peak = 0;
        for (let f = from, s = Math.max(1, Math.floor((to - from) / 400)); f < to; f += s) peak = Math.max(peak, Math.abs(v.getInt16(at + 8 + f * align, true)));
        out.push(peak / 32768);
      }
      const top = Math.max(...out, 0.02);
      return out.map((p) => p / top);
    }
    at += 8 + size + (size & 1);
  }
  return null;
}
