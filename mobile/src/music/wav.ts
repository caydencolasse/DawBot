// Reads WAV files back into samples.
export function readWav(b: Uint8Array): { samples: Float32Array; rate: number } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (at: number) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);
  if (b.length < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a WAV file');
  let format = 0;
  let channels = 0;
  let rate = 0;
  let bits = 0;
  for (let at = 12; at + 8 <= b.length; ) {
    const size = v.getUint32(at + 4, true);
    const from = at + 8;
    if (tag(at) === 'fmt ') {
      format = v.getUint16(from, true);
      channels = v.getUint16(from + 2, true);
      rate = v.getUint32(from + 4, true);
      bits = v.getUint16(from + 14, true);
      if (format === 0xfffe) format = v.getUint16(from + 24, true);
    } else if (tag(at) === 'data') {
      const int = format === 1 && bits === 16;
      if (!(int || (format === 3 && bits === 32)) || !channels || !rate) break;
      const width = bits / 8;
      // A recording that was cut off can have no size written yet: read to the end.
      const bytes = size && from + size <= b.length ? size : b.length - from;
      const samples = new Float32Array(Math.floor(bytes / (width * channels)));
      for (let i = 0; i < samples.length; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) {
          const p = from + (i * channels + c) * width;
          sum += int ? v.getInt16(p, true) / 32768 : v.getFloat32(p, true);
        }
        samples[i] = sum / channels;
      }
      return { samples, rate };
    }
    at = from + size + (size % 2);
  }
  throw new Error('Unsupported WAV file');
}

// Good enough for finding pitch: averages when going down, joins the dots when going up.
export function resample(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x;
  const step = from / to;
  const out = new Float32Array(Math.floor(x.length / step));
  for (let i = 0; i < out.length; i++) {
    const at = i * step;
    if (step <= 1) {
      const k = Math.floor(at);
      out[i] = x[k] + (at - k) * ((x[k + 1] ?? x[k]) - x[k]);
      continue;
    }
    const end = Math.min(x.length, Math.ceil(at + step));
    let sum = 0;
    for (let k = Math.floor(at); k < end; k++) sum += x[k];
    out[i] = sum / (end - Math.floor(at));
  }
  return out;
}
