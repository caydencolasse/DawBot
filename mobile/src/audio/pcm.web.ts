// The browser can decode whatever it recorded, and phone recordings too.
export async function samplesOf(_file: string, bytes: Uint8Array, rate: number): Promise<Float32Array> {
  const audio = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes.slice().buffer);
  return audio.getChannelData(0);
}
