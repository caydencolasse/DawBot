import { router, useLocalSearchParams } from 'expo-router';
import { Copy, Eraser } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useProgress, useStopOnLeave } from '../../audio/player';
import { NumberChip, PickSheet, Problem, SongButton } from '../../components/sound';
import { Button, Chip, NavHeader, Row, Screen, T } from '../../components/ui';
import type { BeatData, DrumRow, Pattern } from '../../data/persist';
import { DRUM_ROWS, ideaSong } from '../../music/song';
import { useScheme } from '../../scheme';
import { useStore } from '../../store';
import { colors, fonts } from '../../theme';

const empty = (): Pattern => ({ kick: [], snare: [], clap: [], hat: [], open: [], perc: [] });
// Common starting points. A new beat starts empty; these fill the pattern being edited.
const STARTERS: { name: string; bpm: number; kit: BeatData['kit']; pattern: Partial<Pattern> }[] = [
  { name: 'House', bpm: 124, kit: 'club', pattern: { kick: [0, 4, 8, 12], clap: [4, 12], open: [2, 6, 10, 14], hat: [0, 1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15] } },
  { name: 'Boom bap', bpm: 90, kit: 'club', pattern: { kick: [0, 7, 10], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14] } },
  { name: 'Trap', bpm: 140, kit: '808', pattern: { kick: [0, 6, 10], clap: [8], hat: [0, 2, 4, 6, 7, 8, 10, 12, 13, 14, 15] } },
  { name: 'Drum and bass', bpm: 174, kit: 'club', pattern: { kick: [0, 10], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14] } },
];
const KITS = [
  { value: 'club', label: 'Club kit' },
  { value: '808', label: '808 kit' },
] as const;

export default function BeatSketch() {
  useScheme();
  useStopOnLeave();
  const { id, projectId, section } = useLocalSearchParams<{ id?: string; projectId?: string; section?: string }>();
  const { ideas, projects, addIdea, updateIdea } = useStore();
  const editing = ideas.find((i) => i.id === id);
  const [data, setData] = useState<BeatData>(() => {
    if (editing?.data?.type === 'beat') return editing.data;
    const bpm = projects.find((p) => p.id === projectId)?.bpm ?? 120;
    return { type: 'beat', bpm: Math.round(Math.max(40, Math.min(240, bpm))), swing: 0, kit: 'club', a: empty(), b: empty() };
  });
  const [side, setSide] = useState<'a' | 'b'>('a');
  const [picking, setPicking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const change = (c: Partial<BeatData>) => setData((d) => ({ ...d, ...c }));
  const pattern = data[side];
  const song = useMemo(() => ideaSong(data), [data]);
  const at = useProgress('beat');
  const step = at === null || !song ? -1 : Math.floor(at * song.beats * 4);
  const here = step < 0 ? -1 : side === 'a' ? (step < 16 ? step : -1) : step - 16;

  const toggle = (row: DrumRow, i: number) =>
    setData((d) => {
      const steps = d[side][row];
      return { ...d, [side]: { ...d[side], [row]: steps.includes(i) ? steps.filter((s) => s !== i) : [...steps, i].sort((x, y) => x - y) } };
    });

  const save = () => {
    // Refused while DAWbot is read-only; stay here so nothing looks saved when it isn't.
    if (editing) {
      if (updateIdea(editing.id, { data })) router.back();
      return;
    }
    const made = addIdea({ title: `${data.bpm} BPM beat`, data, projectId: projectId ?? null, section });
    if (made) router.replace(`/ideas/${made}` as never);
  };

  return (
    <Screen
      scroll
      footer={
        <Row gap={10}>
          <SongButton id="beat" song={song} label="beat" onError={setProblem} />
          <Button label={editing ? 'Save changes' : 'Save idea'} onPress={save} disabled={!song} style={{ flex: 1 }} />
        </Row>
      }
    >
      <NavHeader title={editing?.title ?? 'Beat sketch'} close />
      <Row gap={8} style={{ paddingHorizontal: 20 }}>
        <NumberChip title="Tempo" value={data.bpm} onChange={(bpm) => change({ bpm })} min={40} max={240} show={(v) => `${v} BPM`} tap on />
        <NumberChip title="Swing" value={data.swing} onChange={(swing) => change({ swing })} min={0} max={75} step={5} show={(v) => `Swing ${v}%`} />
        <Chip label={KITS.find((k) => k.value === data.kit)?.label ?? 'Club kit'} onPress={() => setPicking(true)} />
      </Row>
      <PickSheet open={picking} onClose={() => setPicking(false)} title="Drum kit" options={KITS} value={data.kit} onPick={(kit) => change({ kit })} />

      <Row gap={3} style={{ paddingHorizontal: 20, paddingTop: 24 }}>
        <View style={{ width: 48 }} />
        {[1, 2, 3, 4].map((b) => (
          <Text key={b} style={{ flex: 1, textAlign: 'center', fontFamily: fonts.regular, fontSize: 11, color: colors.text3, marginLeft: b > 1 ? 4 : 0 }}>{b}</Text>
        ))}
      </Row>
      <View style={{ paddingHorizontal: 20, paddingTop: 8, gap: 8 }}>
        {DRUM_ROWS.map((row) => (
          <Row key={row.id} gap={3}>
            <Text style={{ width: 48, fontFamily: fonts.regular, fontSize: 13, color: colors.text2 }}>{row.label}</Text>
            {Array.from({ length: 16 }, (_, i) => {
              const on = pattern[row.id].includes(i);
              return (
                <Pressable
                  key={i}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`${row.label}, step ${i + 1}`}
                  onPress={() => toggle(row.id, i)}
                  style={{ flex: 1, height: 34, borderRadius: 5, marginLeft: i > 0 && i % 4 === 0 ? 4 : 0, borderWidth: here === i ? 2 : 0, borderColor: colors.text, backgroundColor: on ? colors.coral : Math.floor(i / 4) % 2 === 0 ? colors.raised : colors.card }}
                />
              );
            })}
          </Row>
        ))}
      </View>

      <View style={{ paddingHorizontal: 20, paddingTop: 20, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Bar A" on={side === 'a'} onPress={() => setSide('a')} />
        <Chip label="Bar B" on={side === 'b'} onPress={() => setSide('b')} />
        <Chip label={side === 'a' ? 'Copy to B' : 'Copy to A'} icon={Copy} onPress={() => change({ [side === 'a' ? 'b' : 'a']: pattern })} />
        <Chip label="Clear" icon={Eraser} onPress={() => change({ [side]: empty() })} />
      </View>
      <T v="muted" style={{ paddingHorizontal: 20, paddingTop: 10 }}>Bar B plays after bar A once it has a hit in it.</T>

      <T v="section" style={{ paddingHorizontal: 20, paddingTop: 24 }}>Start from</T>
      <View style={{ paddingHorizontal: 20, paddingTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {STARTERS.map((s) => (
          <Chip key={s.name} label={s.name} onPress={() => change({ bpm: s.bpm, kit: s.kit, [side]: { ...empty(), ...s.pattern } })} />
        ))}
      </View>
      <Problem text={problem} />
    </Screen>
  );
}
