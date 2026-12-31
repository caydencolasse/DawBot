import { router, useLocalSearchParams } from 'expo-router';
import { AudioLines, FileMusic, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, TextInput, View } from 'react-native';
import { playFile, playSong, useStopOnLeave } from '../audio/player';
import { ideaLine } from '../components/ideas';
import { KeyPicker, NeedsServer, NumberChip, PlayButton, Problem, Segments } from '../components/sound';
import { Button, Chip, ListRow, NavHeader, Row, Screen, SectionLabel, T, Toggle } from '../components/ui';
import { errorText, make, useConnection } from '../data/api';
import type { IdeaData, Mode, Sound } from '../data/persist';
import { deleteFile, saveFile } from '../files';
import { ideaSong } from '../music/song';
import { keyName, parseKey } from '../music/theory';
import { useScheme } from '../scheme';
import { newId, useStore } from '../store';
import { colors, fonts } from '../theme';

const KINDS = [
  { value: 'music', label: 'Loop' },
  { value: 'sound', label: 'Sound' },
  { value: 'midi', label: 'MIDI' },
] as const;
type Kind = (typeof KINDS)[number]['value'];
const PARTS = [
  { id: 'chords', label: 'Chords', sound: 'piano' },
  { id: 'bass', label: 'Bass', sound: 'bass' },
  { id: 'melody', label: 'Melody', sound: 'pluck' },
  { id: 'drums', label: 'Drums', sound: 'club' },
] as const satisfies readonly { id: string; label: string; sound: Sound }[];
const HINTS: Record<Kind, { ask: string; ideas: string[]; what: string }> = {
  music: { ask: 'Dusty lo-fi drums with a warm Rhodes and vinyl crackle', ideas: ['Warm lo-fi keys and dusty drums', 'Driving techno with a rolling bass', 'Dreamy synthwave arpeggio', 'Sparse acoustic guitar'], what: 'Making audio loops' },
  sound: { ask: 'Deep riser that ends in a vinyl stop', ideas: ['Vinyl crackle', 'Long riser with white noise', 'Deep sub drop', 'Rain on a window'], what: 'Making sounds' },
  midi: { ask: 'Moody and slow, with one surprising chord', ideas: ['Moody neo-soul', 'Uplifting house', 'Dark and minimal', 'Bouncy and playful'], what: 'Writing MIDI' },
};
const short = (s: string) => {
  const t = s.trim().replace(/\s+/g, ' ');
  return (t.length <= 40 ? t : `${t.slice(0, 40).replace(/\s\S*$/, '')}…`).replace(/^./, (c) => c.toUpperCase());
};

export default function Create() {
  useScheme();
  useStopOnLeave();
  const { projectId, section } = useLocalSearchParams<{ projectId?: string; section?: string }>();
  const { ideas, projects, addIdea } = useStore();
  const { has } = useConnection();
  const project = projects.find((p) => p.id === projectId);
  const [kind, setKind] = useState<Kind>('music');
  const [prompt, setPrompt] = useState('');
  const [key, setKey] = useState<{ root: number; mode: Mode }>(() => parseKey(project?.key ?? '') ?? { root: 9, mode: 'minor' });
  const [bpm, setBpm] = useState(Math.round(Math.max(60, Math.min(200, project?.bpm ?? 100))));
  const [bars, setBars] = useState(8);
  const [midiBars, setMidiBars] = useState(4);
  const [part, setPart] = useState<(typeof PARTS)[number]>(PARTS[0]);
  const [vocals, setVocals] = useState(false);
  const [seconds, setSeconds] = useState(4);
  const [loop, setLoop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [made, setMade] = useState<string[]>([]);
  const ready = has(kind);

  const go = async () => {
    const words = prompt.trim();
    if (!words || busy) return;
    setBusy(true);
    setProblem(null);
    const id = newId();
    const tempo = { bpm, key: keyName(key.root, key.mode) };
    let file = '';
    try {
      let title = short(words);
      let data: IdeaData;
      if (kind === 'midi') {
        const { info } = await make('midi', { prompt: words, part: part.id, bars: midiBars, ...tempo });
        title = info.title || title;
        data = { type: 'midi', prompt: words, bpm: info.bpm, beats: info.beats, sound: part.sound, notes: info.notes };
      } else {
        const { info, audio } = kind === 'music' ? await make('music', { prompt: words, bars, vocals, ...tempo }) : await make('sound', { prompt: words, seconds, loop });
        if (!audio) throw new Error('Nothing came back. Try again.');
        file = `${id}.wav`;
        await saveFile(file, audio);
        data = { type: 'clip', source: kind, file, seconds: info.seconds, prompt: words, ...(kind === 'music' ? { bpm } : {}) };
      }
      if (!addIdea({ id, title, data, projectId: project?.id ?? null, section })) throw new Error("DAWbot can't save right now, so this wasn't kept.");
      setMade((m) => [id, ...m]);
    } catch (e) {
      if (file) await deleteFile(file).catch(() => {});
      setProblem(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll footer={<Button label={busy ? 'Making it…' : 'Make it'} icon={busy ? undefined : Sparkles} onPress={() => void go()} disabled={!prompt.trim() || busy || !ready} />}>
      <NavHeader title="Create with AI" close />
      <View style={{ paddingHorizontal: 20, gap: 16 }}>
        <Segments options={KINDS} value={kind} onChange={(k) => !busy && setKind(k)} />
        <TextInput
          accessibilityLabel="Describe what you want"
          multiline
          placeholder={HINTS[kind].ask}
          placeholderTextColor={colors.text3}
          value={prompt}
          onChangeText={setPrompt}
          maxLength={400}
          textAlignVertical="top"
          style={{ minHeight: 112, padding: 16, borderRadius: 14, backgroundColor: colors.card, fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, color: colors.text }}
        />
      </View>
      {prompt ? null : (
        <View style={{ paddingHorizontal: 20, paddingTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {HINTS[kind].ideas.map((i) => (
            <Chip key={i} small label={i} onPress={() => setPrompt(i)} />
          ))}
        </View>
      )}

      {kind === 'midi' ? (
        <View style={{ paddingHorizontal: 20, paddingTop: 20 }}>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {PARTS.map((p) => (
              <Chip key={p.id} label={p.label} on={part.id === p.id} onPress={() => setPart(p)} />
            ))}
          </Row>
        </View>
      ) : null}
      {kind === 'sound' ? (
        <>
          <Row gap={8} style={{ paddingHorizontal: 20, paddingTop: 20 }}>
            <NumberChip title="Length in seconds" value={seconds} onChange={setSeconds} min={1} max={30} show={(v) => `${v} ${v === 1 ? 'second' : 'seconds'}`} on />
          </Row>
          <Row style={{ paddingHorizontal: 20, paddingTop: 12, justifyContent: 'space-between' }}>
            <T>Loop without a gap</T>
            <Toggle value={loop} onChange={setLoop} label="Loop without a gap" />
          </Row>
        </>
      ) : (
        <>
          <Row gap={8} style={{ paddingHorizontal: 20, paddingTop: 16 }}>
            {kind === 'midi' && part.id === 'drums' ? null : <KeyPicker root={key.root} mode={key.mode} onPick={(root, mode) => setKey({ root, mode })} />}
            <NumberChip title="Tempo" value={bpm} onChange={setBpm} min={60} max={200} show={(v) => `${v} BPM`} tap />
          </Row>
          <Row gap={8} style={{ paddingHorizontal: 20, paddingTop: 8 }}>
            {(kind === 'music' ? [4, 8, 16] : [2, 4, 8]).map((b) => (
              <Chip key={b} label={`${b} bars`} on={(kind === 'music' ? bars : midiBars) === b} onPress={() => (kind === 'music' ? setBars(b) : setMidiBars(b))} />
            ))}
          </Row>
        </>
      )}
      {kind === 'music' ? (
        <Row style={{ paddingHorizontal: 20, paddingTop: 16, justifyContent: 'space-between' }}>
          <T>Allow vocals</T>
          <Toggle value={vocals} onChange={setVocals} label="Allow vocals" />
        </Row>
      ) : null}

      <NeedsServer feature={kind} what={HINTS[kind].what} />
      <Problem text={problem} />
      {busy ? (
        <Row gap={12} style={{ paddingHorizontal: 20, paddingTop: 20 }}>
          <ActivityIndicator color={colors.coral} />
          <T v="small" style={{ flex: 1 }}>This can take a minute or two. You can leave this screen while DAWbot is open, and it will appear in Ideas.</T>
        </Row>
      ) : null}

      {made.length ? <SectionLabel title="Just made" /> : null}
      <View style={{ gap: 10 }}>
        {made.map((id) => {
          const idea = ideas.find((i) => i.id === id);
          const data = idea?.data;
          if (!idea || !data) return null;
          const song = ideaSong(data);
          return (
            <ListRow
              key={id}
              icon={data.type === 'midi' ? FileMusic : AudioLines}
              title={idea.title}
              sub={ideaLine(idea)}
              onPress={() => router.push(`/ideas/${id}` as never)}
              right={<PlayButton id={id} play={() => (song ? playSong(id, song) : data.type === 'clip' ? playFile(id, data.file, data.source === 'music') : Promise.resolve())} label={idea.title} size={44} onError={setProblem} />}
            />
          );
        })}
      </View>
    </Screen>
  );
}
