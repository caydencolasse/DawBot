// The browser's own recorder. pcm.web.ts reads what it makes.
import { RecordingPresets, useAudioRecorder } from 'expo-audio';
import { useMemo } from 'react';
import type { Recorder } from './recorder';

export function useRecorder(): Recorder {
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true, numberOfChannels: 1 });
  return useMemo(
    () => ({
      async start() {
        await recorder.prepareToRecordAsync();
        recorder.record();
      },
      async stop() {
        await recorder.stop();
        if (!recorder.uri) throw new Error('nothing recorded');
        return recorder.uri;
      },
      status() {
        const s = recorder.getStatus();
        return { seconds: s.durationMillis / 1000, level: s.metering ?? -60 };
      },
    }),
    [recorder],
  );
}
