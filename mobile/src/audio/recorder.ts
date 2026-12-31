// Records the microphone to a WAV file, so the phone can find the notes in it itself (web: recorder.web.ts).
import { useAudioStream } from 'expo-audio';
import { useMemo, useRef } from 'react';

export type Recorder = {
  start: () => Promise<void>;
  // Ends the recording and returns where it was saved.
  stop: () => Promise<string>;
  // Seconds so far, and loudness in dB.
  status: () => { seconds: number; level: number };
};

export function useRecorder(): Recorder {
  const heard = useRef({ seconds: 0, level: -60 });
  const { stream } = useAudioStream({
    sampleRate: 44100,
    channels: 1,
    encoding: 'int16',
    onBuffer: (b) => {
      const x = new Int16Array(b.data);
      let sum = 0;
      for (let i = 0; i < x.length; i += 4) sum += x[i] * x[i];
      const rms = Math.sqrt(sum / Math.max(1, x.length / 4)) / 32768;
      heard.current = { seconds: heard.current.seconds + x.length / b.channels / b.sampleRate, level: 20 * Math.log10(rms + 1e-6) };
    },
  });
  return useMemo(
    () => ({
      async start() {
        await stream.start();
        try {
          await stream.startFileRecordingAsync({ format: 'wav' });
        } catch (e) {
          stream.stop();
          throw e;
        }
        heard.current = { seconds: 0, level: -60 };
      },
      async stop() {
        try {
          return (await stream.stopFileRecordingAsync()).uri;
        } finally {
          stream.stop();
        }
      },
      status: () => heard.current,
    }),
    [stream],
  );
}
