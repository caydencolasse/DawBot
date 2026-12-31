import { router, useLocalSearchParams } from 'expo-router';
import { Check, MicOff } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { playFile, useProgress, useStopOnLeave } from '../../audio/player';
import { KeyPicker, NumberChip, PianoRoll, PlayButton, Problem, Segments, SongButton, SoundShape } from '../../components/sound';
import { Button, EmptyState, NavHeader, Pill, Row, Screen, SectionHeader, T, Toggle } from '../../components/ui';
import { humData } from '../../data/hum';
import type { HumData } from '../../data/persist';
import { humNotes, ideaSong } from '../../music/song';
import { useScheme } from '../../scheme';
import { useStore } from '../../store';

const GRIDS = [
  { value: 0, label: 'Off' },
  { value: 0.5, label: '1/8' },
  { value: 0.25, label: '1/16' },
  { value: 0.125, label: '1/32' },
] as const;

// The notes found in a recording, and how they line up. The recording is already saved.
export default function HumResult() {
  useScheme();
  useStopOnLeave();
  const { id, fresh, why } = useLocalSearchParams<{ id: string; fresh?: string; why?: string }>();
  const { ideas, updateIdea } = useStore();
  const idea = ideas.find((i) => i.id === id);
  const [data, setData] = useState<HumData | null>(idea?.data?.type === 'hum' ? idea.data : null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(why ?? null);
  const song = useMemo(() => data && ideaSong(data), [data]);
  const notes = useMemo(() => (data ? humNotes(data) : []), [data]);
  const heard = useProgress('recording');
  const at = useProgress('hum');

  if (!idea || !data)
    return (
      <Screen>
        <NavHeader />
        <EmptyState icon={MicOff} title="Recording not found" body="It may have been deleted." style={{ marginTop: 24 }} />
      </Screen>
    );
  const change = (c: Partial<HumData>) => setData((d) => d && { ...d, ...c });

  const find = async () => {
    setBusy(true);
    setProblem(null);
    const r = await humData(data.file, data.seconds, null);
    setBusy(false);
    setProblem(r.problem);
    if (r.data.notes.length) {
      setData(r.data);
      updateIdea(idea.id, { data: r.data, title: idea.title === 'Recording' ? 'Hummed melody' : idea.title });
    }
  };
  const save = () => {
    // Refused while DAWbot is read-only; stay here so nothing looks saved when it isn't.
    if (!updateIdea(idea.id, { data })) return;
    if (fresh) router.replace(`/ideas/${idea.id}` as never);
    else router.back();
  };

  return (
    <Screen
      scroll
      footer={
        <Row gap={10}>
          <SongButton id="hum" song={song} label="notes" onError={setProblem} />
          <Button label="Save" onPress={save} style={{ flex: 1 }} />
        </Row>
      }
    >
      <NavHeader title={idea.title} close={!!fresh} />
      <Row style={{ paddingHorizontal: 20 }}>
        <PlayButton id="recording" play={() => playFile('recording', data.file)} label="recording" size={44} round onError={setProblem} />
        <View style={{ flex: 1 }}>
          <SoundShape file={data.file} at={heard} height={32} />
        </View>
        <T v="muted">{Math.round(data.seconds)} s</T>
      </Row>
      <Problem text={problem} />

      {notes.length ? (
        <>
          <Row style={{ paddingHorizontal: 20, paddingTop: 24, justifyContent: 'space-between' }}>
            <T v="section">MIDI</T>
            <Pill label={`${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`} tone="green" icon={Check} />
          </Row>
          <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
            <PianoRoll notes={notes} beats={song?.beats ?? 4} at={at} />
          </View>
          <Row gap={8} style={{ paddingHorizontal: 20, paddingTop: 16 }}>
            <KeyPicker root={data.root} mode={data.mode} onPick={(root, mode) => change({ root, mode })} />
            <NumberChip title="Tempo" value={data.bpm} onChange={(bpm) => change({ bpm })} min={40} max={240} show={(v) => `${v} BPM`} tap on />
          </Row>
          <T v="muted" style={{ paddingHorizontal: 20, paddingTop: 8 }}>Key and tempo are DAWbot&apos;s best guess. Change them if they feel off.</T>
          <SectionHeader title="Line up to the beat" style={{ paddingHorizontal: 20, paddingTop: 24 }} />
          <View style={{ paddingHorizontal: 20, paddingTop: 10 }}>
            <Segments options={GRIDS} value={(GRIDS.find((g) => g.value === data.grid) ?? GRIDS[2]).value} onChange={(grid) => change({ grid })} />
          </View>
          <Row style={{ paddingHorizontal: 20, height: 60, justifyContent: 'space-between' }}>
            <T>Snap to the key</T>
            <Toggle value={data.snap} onChange={(snap) => change({ snap })} label="Snap to the key" />
          </Row>
        </>
      ) : (
        <View style={{ paddingHorizontal: 20, paddingTop: 24, gap: 12 }}>
          <T v="small">Your recording is saved. DAWbot can look for the notes whenever you are online.</T>
          {busy ? <ActivityIndicator /> : <Button label="Find the notes" variant="secondary" onPress={() => void find()} />}
        </View>
      )}
    </Screen>
  );
}
