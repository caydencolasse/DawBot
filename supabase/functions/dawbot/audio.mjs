import { MPEGDecoder } from 'mpg123-decoder';

// mp3 or wav from the first bytes, whatever the file claims to be.
export function audioType(b) {
  const tag = String.fromCharCode(...b.subarray(0, 4));
  if (tag === 'RIFF') return 'wav';
  if (tag.startsWith('ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0)) return 'mp3';
  return null;
}

// An MP3 as a 16-bit stereo WAV of exactly `seconds`, so loops line up with the bar.
export async function mp3ToWav(mp3, seconds) {
  const decoder = new MPEGDecoder();
  try {
    await decoder.ready;
    const { channelData, sampleRate, samplesDecoded } = decoder.decode(mp3);
    if (!samplesDecoded) throw new Error('empty audio');
    const frames = Math.round(seconds * sampleRate);
    const out = new DataView(new ArrayBuffer(44 + frames * 4));
    const ascii = (at, s) => { for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)); };
    ascii(0, 'RIFF'); out.setUint32(4, 36 + frames * 4, true); ascii(8, 'WAVEfmt ');
    out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true);
    out.setUint32(24, sampleRate, true); out.setUint32(28, sampleRate * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true);
    ascii(36, 'data'); out.setUint32(40, frames * 4, true);
    const pcm = new Int16Array(out.buffer, 44);
    const [left, right = left] = channelData;
    for (let i = 0, n = Math.min(frames, samplesDecoded); i < n; i++) {
      pcm[i * 2] = Math.max(-1, Math.min(1, left[i])) * 32767;
      pcm[i * 2 + 1] = Math.max(-1, Math.min(1, right[i])) * 32767;
    }
    return new Uint8Array(out.buffer);
  } finally {
    decoder.free();
  }
}
