import { router, useLocalSearchParams } from 'expo-router';
import { Sparkles, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { tapNotes, useProgress, useStopOnLeave } from '../../audio/player';
import { KeyPicker, NumberChip, PickSheet, Problem, SongButton } from '../../components/sound';
import { Button, Chip, NavHeader, Row, Screen, SectionHeader, T } from '../../components/ui';
import type { ChordsData } from '../../data/persist';
import { chordSong } from '../../music/song';
import { keyChords, keyName, parseKey, suggestNext, voiceChords } from '../../music/theory';
import { useScheme } from '../../scheme';
import { useStore } from '../../store';
import { colors, fonts } from '../../theme';

const SOUNDS = [
  { value: 'piano', label: 'Piano' },
  { value: 'pad', label: 'Soft pad' },
  { value: 'pluck', label: 'Pluck' },
] as const;
const MAX = 16;
const cell = { width: '23.3%', borderRadius: 14, alignItems: 'center', justifyContent: 'center' } as const;

export default function ChordSketch() {
  useScheme();
  useStopOnLeave();
  const { id, projectId, section } = useLocalSearchParams<{ id?: string; projectId?: string; section?: string }>();
  const { ideas, projects, addIdea, updateIdea } = useStore();
  const editing = ideas.find((i) => i.id === id);
  const [data, setData] = useState<ChordsData>(() => {
    if (editing?.data?.type === 'chords') return editing.data;
    const project = projects.find((p) => p.id === projectId);
    const key = parseKey(project?.key ?? '') ?? { root: 9, mode: 'minor' as const };
    return { type: 'chords', ...key, bpm: Math.round(Math.max(40, Math.min(240, project?.bpm ?? 92))), sound: 'piano', slots: [] };
  });
  const [picking, setPicking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const change = (c: Partial<ChordsData>) => setData((d) => ({ ...d, ...c }));
  const chords = keyChords(data.root, data.mode);
  const song = useMemo(() => (data.slots.length ? chordSong(data) : null), [data]);
  const at = useProgress('chords');
  const playing = at === null ? -1 : Math.floor(at * data.slots.length);

  const hear = (degree: number) => void tapNotes(voiceChords([chords[degree].pitches])[0]).catch(() => {});
  const add = (degree: number) => {
    if (data.slots.length >= MAX) return setProblem(`A chord loop holds up to ${MAX} bars.`);
    setProblem(null);
    change({ slots: [...data.slots, degree] });
    if (at === null) hear(degree);
  };
  const remove = (i: number) => {
    setProblem(null);
    change({ slots: data.slots.filter((_, j) => j !== i) });
  };

  const save = () => {
    // Refused while DAWbot is read-only; stay here so nothing looks saved when it isn't.
    if (editing) {
      if (updateIdea(editing.id, { data })) router.back();
      return;
    }
    const made = addIdea({ title: `${keyName(data.root, data.mode)} chords`, data, projectId: projectId ?? null, section });
    if (made) router.replace(`/ideas/${made}` as never);
  };

  return (
    <Screen
      scroll
      footer={
        <Row gap={10}>
          <SongButton id="chords" song={song} label="progression" onError={setProblem} />
          <Button label={editing ? 'Save changes' : 'Save idea'} onPress={save} disabled={!data.slots.length} style={{ flex: 1 }} />
        </Row>
      }
    >
      <NavHeader title={editing?.title ?? 'Chord sketch'} close />
      <Row gap={8} style={{ paddingHorizontal: 20 }}>
        <KeyPicker root={data.root} mode={data.mode} onPick={(root, mode) => change({ root, mode })} />
        <NumberChip title="Tempo" value={data.bpm} onChange={(bpm) => change({ bpm })} min={40} max={240} show={(v) => `${v} BPM`} tap />
        <Chip label={SOUNDS.find((s) => s.value === data.sound)?.label ?? 'Piano'} onPress={() => setPicking(true)} />
      </Row>
      <PickSheet open={picking} onClose={() => setPicking(false)} title="Sound" options={SOUNDS} value={data.sound} onPick={(sound) => change({ sound })} />

      <SectionHeader title="Progression" right={data.slots.length ? `${data.slots.length} ${data.slots.length === 1 ? 'bar' : 'bars'}` : undefined} style={{ paddingHorizontal: 20, paddingTop: 24 }} />
      <View style={{ paddingHorizontal: 20, paddingTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {data.slots.map((degree, i) => {
          const on = i === playing;
          const c = chords[degree];
          return (
            <View key={i} style={{ ...cell, height: 76, gap: 2, backgroundColor: on ? colors.coral : colors.card, borderWidth: 1, borderColor: on ? colors.coral : colors.line }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Bar ${i + 1}, ${c.name}. Hear it`} onPress={() => hear(degree)} style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontFamily: fonts.semibold, fontSize: c.name.length > 4 ? 16 : 20, color: on ? colors.onCoral : colors.text }}>{c.name}</Text>
                <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: on ? colors.onCoral : colors.text3 }}>{c.roman}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove bar ${i + 1}, ${c.name}`} hitSlop={6} onPress={() => remove(i)} style={{ position: 'absolute', top: 0, right: 0, width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}>
                <X size={14} color={on ? colors.onCoral : colors.text3} />
              </Pressable>
            </View>
          );
        })}
        {data.slots.length === 0 ? <T v="small" style={{ paddingVertical: 20 }}>Tap chords below to build a loop. Each one lasts a bar.</T> : null}
      </View>

      <SectionHeader title={`Chords in ${keyName(data.root, data.mode)}`} right="Tap to add" style={{ paddingHorizontal: 20, paddingTop: 24 }} />
      <View style={{ paddingHorizontal: 20, paddingTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {chords.map((c, degree) => (
          <Pressable key={c.roman} accessibilityRole="button" accessibilityLabel={`Add ${c.name}`} onPress={() => add(degree)} style={({ pressed }) => ({ ...cell, height: 64, gap: 2, backgroundColor: pressed ? colors.coralBg : colors.raised, borderWidth: 1, borderColor: colors.line })}>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 16, color: colors.text }}>{c.name}</Text>
            <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.text3 }}>{c.roman}</Text>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" accessibilityLabel="Suggest the next chord" onPress={() => add(suggestNext(data.slots, data.mode))} style={{ ...cell, height: 64, gap: 4, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.off }}>
          <Sparkles size={18} color={colors.coralText} strokeWidth={1.75} />
          <Text style={{ fontFamily: fonts.semibold, fontSize: 13, color: colors.coralText }}>Suggest</Text>
        </Pressable>
      </View>
      <Problem text={problem} />
    </Screen>
  );
}
