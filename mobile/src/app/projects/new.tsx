import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { dawById } from '../../assets';
import { Button, DawIcon, NavHeader, Row, Screen, SelectCard, T } from '../../components/ui';
import { KeyPicker, NumberChip } from '../../components/sound';
import type { Mode } from '../../data/persist';
import { keyName } from '../../music/theory';
import { SONG_SECTIONS, useStore } from '../../store';
import { colors, fonts, radius } from '../../theme';
import { useScheme } from '../../scheme';

const TEMPLATES = [
  { id: 'blank', title: 'Blank', body: 'Start from nothing', sections: ['Idea'] },
  { id: 'song', title: 'Song', body: 'Intro, verses, hooks, bridge', sections: SONG_SECTIONS },
  { id: 'beat', title: 'Beat', body: 'Loop-based, 8 sections', sections: ['A1', 'A2', 'B1', 'B2', 'A3', 'C', 'A4', 'Outro'] },
  { id: 'club', title: 'Club track', body: 'Build, drop, breakdown', sections: ['Intro', 'Build', 'Drop', 'Break', 'Drop 2', 'Outro'] },
];

function Field({ label, value, onChangeText, id, placeholder }: { label: string; value: string; onChangeText: (v: string) => void; id: string; placeholder?: string }) {
  return (
    <View style={{ gap: 8, flex: 1 }}>
      <T v="small" style={{ fontSize: 13 }}>{label}</T>
      <TextInput
        nativeID={id}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        maxLength={60}
        placeholderTextColor={colors.text3}
        style={{ height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.card, color: colors.text, paddingHorizontal: 14, fontFamily: fonts.regular, fontSize: 15 }}
      />
    </View>
  );
}

export default function NewProject() {
  useScheme();
  const { addProject, daw } = useStore();
  const [name, setName] = useState('');
  const [bpm, setBpm] = useState(120);
  const [key, setKey] = useState<{ root: number; mode: Mode }>({ root: 9, mode: 'minor' });
  const [template, setTemplate] = useState('song');
  const dawLabel = daw === 'unsure' ? 'Not chosen yet' : dawById(daw).name;

  const create = () => {
    const t = TEMPLATES.find((x) => x.id === template) ?? TEMPLATES[1];
    const id = addProject({
      name: name.trim() || 'Untitled',
      daw: daw === 'unsure' ? '' : dawById(daw).name,
      bpm,
      key: keyName(key.root, key.mode),
      sections: t.sections.map((s) => ({ name: s, sketched: false })),
    });
    if (id) router.replace(`/projects/${id}` as never); // '' when read-only: stay on the form, the notice explains why
  };

  return (
    <Screen scroll edges={['top', 'bottom']} footer={<Button label="Create project" onPress={create} disabled={!name.trim()} />}>
      <NavHeader title="New project" close />
      <View style={{ paddingHorizontal: 20, gap: 16 }}>
        <Field id="name" label="Project name" value={name} onChangeText={setName} placeholder="e.g. Late night idea" />
        <View style={{ gap: 8 }}>
          <T v="small" style={{ fontSize: 13 }}>DAW</T>
          <Pressable accessibilityRole="button" accessibilityLabel={`DAW, ${dawLabel}. Change it in Settings`} onPress={() => router.push('/settings' as never)} style={{ height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.card, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Row gap={10}>
              <DawIcon id={daw} size={24} />
              <Text style={{ fontFamily: fonts.regular, fontSize: 15, color: daw === 'unsure' ? colors.text3 : colors.text }}>{dawLabel}</Text>
            </Row>
            <ChevronRight size={16} color={colors.text3} />
          </Pressable>
        </View>
        <View style={{ gap: 8 }}>
          <T v="small" style={{ fontSize: 13 }}>Key and tempo</T>
          <Row gap={8}>
            <KeyPicker root={key.root} mode={key.mode} onPick={(root, mode) => setKey({ root, mode })} />
            <NumberChip title="Tempo" value={bpm} onChange={setBpm} min={40} max={240} show={(v) => `${v} BPM`} tap />
          </Row>
        </View>
        <View style={{ gap: 8 }}>
          <T v="small" style={{ fontSize: 13 }}>Song map</T>
          <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {TEMPLATES.map((t) => (
              <SelectCard key={t.id} selected={template === t.id} onPress={() => setTemplate(t.id)} style={{ width: '48.5%', padding: 14, gap: 4 }}>
                <T v="bodyStrong">{t.title}</T>
                <T v="muted">{t.body}</T>
              </SelectCard>
            ))}
          </View>
        </View>
      </View>
    </Screen>
  );
}
