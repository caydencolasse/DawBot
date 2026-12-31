import { RecordingPresets, requestRecordingPermissionsAsync, useAudioRecorder } from 'expo-audio';
import { router, useLocalSearchParams } from 'expo-router';
import { Headphones, Mic, Square } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, Text, View } from 'react-native';
import { playSong, recordingMode, stop as stopSound } from '../../audio/player';
import { Bars, NumberChip, Problem } from '../../components/sound';
import { Button, Card, NavHeader, Row, Screen, T, Toggle } from '../../components/ui';
import { humData } from '../../data/hum';
import { keepRecording, deleteFile } from '../../files';
import type { Song } from '../../music/song';
import { useScheme } from '../../scheme';
import { newId, useStore } from '../../store';
import { colors, fonts } from '../../theme';

const MAX_SECONDS = 60;
const BARS = 48;
const click = (bpm: number): Song => ({ bpm, beats: 4, tracks: [{ name: 'Click', sound: 'club', notes: [0, 1, 2, 3].map((b) => ({ pitch: 37, start: b, length: 0.1, velocity: b === 0 ? 120 : 80 })) }] });

export default function Record() {
  useScheme();
  const { projectId, section } = useLocalSearchParams<{ projectId?: string; section?: string }>();
  const { addIdea, projects } = useStore();
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true, numberOfChannels: 1 });
  const [state, setState] = useState<'ready' | 'starting' | 'recording' | 'working'>('ready');
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const [withClick, setWithClick] = useState(false);
  const [bpm, setBpm] = useState(() => Math.round(Math.max(60, Math.min(200, projects.find((p) => p.id === projectId)?.bpm ?? 100))));
  const [problem, setProblem] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const open = useRef(true);

  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      stopSound('click');
      void recordingMode(false).catch(() => {});
    };
  }, []);

  const start = async () => {
    if (state !== 'ready') return;
    setProblem(null);
    setState('starting');
    try {
      const allowed = await requestRecordingPermissionsAsync();
      if (!open.current) return;
      if (!allowed.granted) {
        setBlocked(!allowed.canAskAgain);
        setProblem('DAWbot needs the microphone to hear you hum. Turn it on for DAWbot and try again.');
        return setState('ready');
      }
      stopSound();
      await recordingMode(true);
      await recorder.prepareToRecordAsync();
      if (!open.current) return;
      setLevels([]);
      setSeconds(0);
      if (withClick) await playSong('click', click(bpm));
      recorder.record();
      setState('recording');
    } catch {
      setProblem("The microphone couldn't start. Close other apps that use it and try again.");
      setState('ready');
    }
  };

  const finish = useCallback(async (length: number) => {
    setState('working');
    stopSound('click');
    const id = newId();
    try {
      await recorder.stop();
      await recordingMode(false).catch(() => {});
      if (!recorder.uri) throw new Error('nothing recorded');
      const file = await keepRecording(recorder.uri, id);
      // Works offline too: the recording is saved, and the notes can be found later.
      const { data, problem: why } = await humData(file, length, withClick ? bpm : null);
      const saved = addIdea({ id, title: data.notes.length ? 'Hummed melody' : 'Recording', data, projectId: projectId ?? null, section });
      if (!saved) {
        await deleteFile(file);
        setProblem("DAWbot can't save right now, so this recording wasn't kept.");
        return setState('ready');
      }
      if (open.current) router.replace(`/ideas/hum?id=${id}&fresh=1${why ? `&why=${encodeURIComponent(why)}` : ''}` as never);
    } catch {
      setProblem("That recording couldn't be saved. Try again.");
      setState('ready');
    }
  }, [recorder, withClick, bpm, addIdea, projectId, section]);

  // Real loudness from the microphone, newest on the right.
  useEffect(() => {
    if (state !== 'recording') return;
    const t = setInterval(() => {
      const s = recorder.getStatus();
      const at = s.durationMillis / 1000;
      setSeconds(at);
      setLevels((l) => [...l, Math.max(0.03, Math.min(1, ((s.metering ?? -60) + 50) / 45))].slice(-BARS));
      if (at >= MAX_SECONDS) {
        clearInterval(t);
        void finish(at);
      }
    }, 100);
    return () => clearInterval(t);
  }, [state, recorder, finish]);

  const shown = useMemo(() => [...Array.from({ length: BARS - levels.length }, () => 0.03), ...levels], [levels]);
  const recording = state === 'recording';

  return (
    <Screen edges={['top', 'bottom']}>
      <NavHeader title="Hum an idea" close />
      <View style={{ alignItems: 'center', gap: 6, paddingTop: 8 }}>
        <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: recording ? colors.coralText : colors.text3 }}>
          {recording ? 'Recording' : state === 'working' ? 'Finding the notes' : 'Ready'}
        </Text>
        <Text style={{ fontFamily: fonts.semibold, fontSize: 48, color: colors.text, fontVariant: ['tabular-nums'], letterSpacing: -1 }}>
          {Math.floor(seconds / 60)}:{String(Math.floor(seconds % 60)).padStart(2, '0')}
        </Text>
      </View>
      <View style={{ paddingHorizontal: 20, marginTop: 32 }}>
        <Bars levels={shown} height={140} />
      </View>
      <Card style={{ marginHorizontal: 20, marginTop: 32, paddingHorizontal: 16, paddingVertical: 14, gap: 12, opacity: state === 'ready' ? 1 : 0.5 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={10} style={{ flex: 1 }}>
            <Headphones size={20} color={colors.text2} strokeWidth={1.75} />
            <View style={{ flex: 1 }}>
              <T>Click track</T>
              <T v="muted">Wear headphones, or the click ends up in the recording</T>
            </View>
          </Row>
          <Toggle value={withClick} onChange={(v) => state === 'ready' && setWithClick(v)} label="Click track" />
        </Row>
        {withClick && state === 'ready' ? (
          <Row>
            <NumberChip title="Tempo" value={bpm} onChange={setBpm} min={60} max={200} show={(v) => `${v} BPM`} tap />
          </Row>
        ) : null}
      </Card>
      <T v="sub" style={{ textAlign: 'center', paddingHorizontal: 32, paddingTop: 20 }}>Hum, sing or whistle one note at a time. DAWbot turns it into MIDI</T>
      <Problem text={problem} />
      {blocked && Platform.OS !== 'web' ? <Button label="Open phone settings" variant="secondary" compact onPress={() => void Linking.openSettings()} style={{ marginHorizontal: 20, marginTop: 10 }} /> : null}
      <View style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 32 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}
          accessibilityState={{ busy: state === 'starting' || state === 'working' }}
          disabled={state === 'starting' || state === 'working'}
          onPress={() => void (recording ? finish(seconds) : start())}
          style={{ width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: colors.coralBg, alignItems: 'center', justifyContent: 'center' }}
        >
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.coral, alignItems: 'center', justifyContent: 'center' }}>
            {recording ? <Square size={26} color={colors.onCoral} fill={colors.onCoral} /> : state === 'ready' ? <Mic size={28} color={colors.onCoral} strokeWidth={2} /> : <ActivityIndicator color={colors.onCoral} />}
          </View>
        </Pressable>
      </View>
    </Screen>
  );
}
