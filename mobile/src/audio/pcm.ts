// A saved recording as samples at the given rate. Recordings made on a phone are WAV (web: pcm.web.ts).
import { readWav, resample } from '../music/wav';

export async function samplesOf(file: string, bytes: Uint8Array, rate: number): Promise<Float32Array> {
  if (!file.endsWith('.wav')) throw new Error('This recording was made in a browser. Open DAWbot there to find its notes.');
  const { samples, rate: from } = readWav(bytes);
  return resample(samples, from, rate);
}
